// Pure content operations for the local Studio. Everything the site shows lives in
// content/portfolio.json; uploaded files live in public/media/ and are referenced by
// site-relative paths such as "media/projects/<id>.mp4".
import { parseProjectUrl } from "../shared/projectLinks.js";
import { ALL_WORK } from "../shared/portfolio.js";
import { DEFAULT_SOCIALS, SOCIAL_PRESETS } from "../shared/socials.js";

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
export const MAX_LOGO_BYTES = 5 * 1024 * 1024;
export const FILE_EXTENSIONS = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["image/avif", "avif"],
  ["video/mp4", "mp4"],
]);
export const MEDIA_PATH = /^media\/(projects|posters|socials)\/[a-zA-Z0-9._-]+$/;
const PRESET_IDS = new Set(SOCIAL_PRESETS.map((preset) => preset.id));

function requireText(value, label, maxLength) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new HttpError(400, `${label} is required and must be no longer than ${maxLength} characters.`);
  }
  return value.trim();
}

function requireMediaPath(value, folder, label) {
  if (typeof value !== "string" || !MEDIA_PATH.test(value) || !value.startsWith(`media/${folder}/`)) {
    throw new HttpError(400, `${label} is not a valid uploaded file.`);
  }
  return value;
}

export function normalizeContent(raw) {
  return {
    groups: Array.isArray(raw?.groups) ? raw.groups : [],
    projects: Array.isArray(raw?.projects) ? raw.projects : [],
    socials: Array.isArray(raw?.socials) ? raw.socials : [],
  };
}

const toUrl = (path) => (path ? `/${path}` : "");

/** Shape the Studio UI expects (it was written against the old API). */
export function toStudioProject(project) {
  return {
    ...project,
    mediaPath: project.media || "",
    mediaUrl: toUrl(project.media),
    posterPath: project.poster || "",
    posterUrl: toUrl(project.poster),
  };
}

export function toStudioSocial(social) {
  return { ...social, logoPath: social.logo || "", logoUrl: toUrl(social.logo) };
}

export function sortSocials(socials) {
  return [...socials].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/** Files that were referenced before an edit and are no longer referenced by anything. */
export function orphanedFiles(content, candidates) {
  const inUse = new Set([
    ...content.projects.flatMap((project) => [project.media, project.poster]),
    ...content.socials.map((social) => social.logo),
  ].filter(Boolean));
  return [...new Set(candidates.filter(Boolean))].filter((path) => !inUse.has(path));
}

/* ---------- Projects ---------- */

export function upsertProject(content, body) {
  const id = requireText(body.id, "Project ID", 100);
  const fileType = requireText(body.fileType, "Media type", 80);
  let media = "";
  let poster = "";
  let externalUrl = "";
  if (fileType === "external") {
    const link = parseProjectUrl(body.externalUrl);
    if (!link) throw new HttpError(400, "Enter a valid HTTPS social or project URL.");
    if (body.mediaPath || body.posterPath) {
      throw new HttpError(400, "External projects cannot include uploaded media paths.");
    }
    externalUrl = link.url;
  } else {
    if (!FILE_EXTENSIONS.has(fileType)) throw new HttpError(400, "Choose a supported image or video file.");
    media = requireMediaPath(body.mediaPath, "projects", "Project media");
    if (fileType === "video/mp4" && !media.toLowerCase().endsWith(".mp4")) {
      throw new HttpError(400, "Uploaded videos must be encoded as MP4.");
    }
    poster = body.posterPath ? requireMediaPath(body.posterPath, "posters", "Poster") : "";
  }

  const category = requireText(body.category, "Portfolio group", 40);
  if (!content.groups.includes(category)) throw new HttpError(400, "Choose an existing portfolio group.");
  const createdAt = Number.isFinite(Number(body.createdAt)) && Number(body.createdAt) > 0
    ? Number(body.createdAt)
    : Date.now();

  const record = {
    id,
    title: requireText(body.title, "Project name", 80),
    category,
    description: typeof body.description === "string" ? body.description.trim().slice(0, 240) : "",
    client: typeof body.client === "string" ? body.client.trim().slice(0, 60) : "",
    year: typeof body.year === "string" && body.year ? body.year.slice(0, 4) : String(new Date().getFullYear()),
    fileType,
    media,
    poster,
    externalUrl,
    archived: body.archived === true,
    createdAt,
  };

  const previous = content.projects.find((project) => project.id === id);
  const projects = [record, ...content.projects.filter((project) => project.id !== id)]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const next = { ...content, projects };
  return {
    content: next,
    saved: record,
    removedFiles: previous ? orphanedFiles(next, [previous.media, previous.poster]) : [],
  };
}

export function removeProject(content, id) {
  const existing = content.projects.find((project) => project.id === id);
  if (!existing) throw new HttpError(404, "That project no longer exists.");
  const next = { ...content, projects: content.projects.filter((project) => project.id !== id) };
  return { content: next, removedFiles: orphanedFiles(next, [existing.media, existing.poster]) };
}

/* ---------- Groups ---------- */

export function addGroup(content, rawName) {
  const name = requireText(rawName, "Group name", 40);
  if (name.toLocaleLowerCase() === ALL_WORK.toLocaleLowerCase()) {
    throw new HttpError(400, `“${ALL_WORK}” is reserved for the public filter.`);
  }
  if (content.groups.some((group) => group.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    throw new HttpError(409, "A group with that name already exists.");
  }
  return { content: { ...content, groups: [...content.groups, name] }, name };
}

export function removeGroup(content, rawName, rawReassignTo) {
  const name = requireText(rawName, "Group name", 40);
  const reassignTo = rawReassignTo ? requireText(rawReassignTo, "Destination group", 40) : null;
  if (content.groups.length <= 1) throw new HttpError(400, "At least one portfolio group must remain.");
  if (!content.groups.includes(name)) throw new HttpError(400, "The portfolio group no longer exists.");
  if (reassignTo && (reassignTo === name || !content.groups.includes(reassignTo))) {
    throw new HttpError(400, "Choose another existing group for these projects.");
  }
  const assigned = content.projects.filter((project) => project.category === name).length;
  if (assigned > 0 && !reassignTo) throw new HttpError(400, "Choose a destination group for the assigned projects.");
  return {
    content: {
      ...content,
      groups: content.groups.filter((group) => group !== name),
      projects: content.projects.map((project) => project.category === name ? { ...project, category: reassignTo } : project),
    },
  };
}

/* ---------- Socials ---------- */

function socialRecord(value) {
  const url = requireText(value.url, "Link URL", 240);
  if (!/^(https?:\/\/|mailto:|\/|#)/i.test(url)) {
    throw new HttpError(400, "Enter a valid http, https, mailto, relative, or anchor link.");
  }
  return {
    id: requireText(value.id, "Social link ID", 100),
    name: requireText(value.name, "Platform name", 40),
    handle: typeof value.handle === "string" ? value.handle.trim().slice(0, 80) : "",
    url,
    logoPreset: PRESET_IDS.has(value.logoPreset) ? value.logoPreset : "website",
    logo: value.logoPath ? requireMediaPath(value.logoPath, "socials", "Logo") : "",
    order: Number.isInteger(value.order) && value.order >= 0 ? value.order : 0,
  };
}

export function upsertSocial(content, body) {
  const record = socialRecord(body);
  const previous = content.socials.find((social) => social.id === record.id);
  const exists = Boolean(previous);
  const socials = sortSocials(exists
    ? content.socials.map((social) => social.id === record.id ? record : social)
    : [...content.socials, record]);
  const next = { ...content, socials };
  return { content: next, saved: record, removedFiles: previous ? orphanedFiles(next, [previous.logo]) : [] };
}

export function removeSocial(content, id) {
  const existing = content.socials.find((social) => social.id === id);
  if (!existing) throw new HttpError(404, "That social link no longer exists.");
  const next = { ...content, socials: content.socials.filter((social) => social.id !== id) };
  return { content: next, removedFiles: orphanedFiles(next, [existing.logo]) };
}

export function resetSocials(content) {
  const next = { ...content, socials: DEFAULT_SOCIALS.map((social) => ({ ...social })) };
  return { content: next, removedFiles: orphanedFiles(next, content.socials.map((social) => social.logo)) };
}
