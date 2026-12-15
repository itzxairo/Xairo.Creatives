// Studio client for the local content API (server/localStudio.js).
export { DEFAULT_GROUPS } from "../../shared/portfolio.js";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      ...options,
      headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "The local Studio server is not running. Start it with npm run studio.");
  }
  let payload = {};
  try {
    payload = await response.json();
  } catch {
    if (response.ok) throw new Error("The Studio server returned an unreadable response.");
  }
  if (!response.ok) {
    if (response.status === 404 && !payload.error) {
      throw new ApiError(404, "The Studio API is only available on the local dev server (npm run studio).");
    }
    throw new ApiError(response.status, payload.error || `The request failed (${response.status}).`);
  }
  return payload;
}

export const getProjects = () => request("/api/studio/projects");
export const getGroups = () => request("/api/studio/groups");
export const getSocials = () => request("/api/studio/socials");

/** Optimises videos in the browser (H.264 MP4, ≤1080p), then saves the file into public/media/. */
export async function uploadMediaFile(file, kind, onProgress) {
  let uploadFile = file;
  const isVideo = file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(file.name);
  if (kind === "project" && isVideo) {
    const { transcodeVideoToMp4 } = await import("./videoTranscoder.js");
    onProgress?.({ phase: "compressing", progress: 0 });
    uploadFile = await transcodeVideoToMp4(file, (progress) => onProgress?.({ phase: "compressing", progress }));
  }

  onProgress?.({ phase: "uploading" });
  let response;
  try {
    response = await fetch(`/api/studio/uploads?kind=${encodeURIComponent(kind)}`, {
      method: "POST",
      headers: { "Content-Type": uploadFile.type },
      body: uploadFile,
    });
  } catch {
    throw new ApiError(0, "The local Studio server is not running. Start it with npm run studio.");
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(response.status, `Could not save ${file.name || "the selected file"}: ${payload.error || response.status}`);
  }
  return { path: payload.path, file: uploadFile };
}

export function deleteUploadedFiles(paths) {
  if (paths.length === 0) return Promise.resolve();
  return request("/api/studio/uploads", { method: "DELETE", body: { paths } });
}

export function saveProject(project) {
  return request("/api/studio/projects", {
    method: "POST",
    body: {
      id: project.id,
      title: project.title,
      category: project.category,
      description: project.description,
      client: project.client,
      year: project.year,
      fileType: project.fileType,
      mediaPath: project.mediaPath,
      externalUrl: project.externalUrl || "",
      posterPath: project.posterPath,
      archived: project.archived,
      createdAt: project.createdAt,
    },
  });
}

export const deleteProject = (id) => request("/api/studio/projects", { method: "DELETE", body: { id } });

export async function saveGroup(name) {
  const result = await request("/api/studio/groups", { method: "POST", body: { name } });
  return result.name;
}

export const deleteGroup = (name, reassignTo) =>
  request("/api/studio/groups", { method: "DELETE", body: { name, reassignTo } });

export function saveSocial(social) {
  return request("/api/studio/socials", {
    method: "POST",
    body: {
      id: social.id,
      name: social.name,
      handle: social.handle,
      url: social.url,
      logoPreset: social.logoPreset,
      logoPath: social.logoPath,
      order: social.order,
    },
  });
}

export const deleteSocial = (id) => request("/api/studio/socials", { method: "DELETE", body: { id } });

export const resetSocialsToDefault = () => request("/api/studio/socials", { method: "PUT", body: {} });
