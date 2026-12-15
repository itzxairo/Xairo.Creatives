// One-time migration: copies the old Supabase portfolio (tables + storage bucket) into
// content/portfolio.json and public/media/. Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
// from .env (never committed). Overwrites content/portfolio.json.
//   npm run import:supabase
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const env = Object.fromEntries(fs.readFileSync(path.join(root, ".env"), "utf8")
  .split(/\r?\n/).filter((l) => /^\s*[A-Z_]+\s*=/.test(l))
  .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")]; }));
const base = env.SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!base || !key) throw new Error("Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to .env first.");
const headers = { apikey: key, Authorization: `Bearer ${key}` };

async function table(name, order) {
  const r = await fetch(`${base}/rest/v1/${name}?select=*&order=${order}`, { headers });
  if (r.status === 526 || r.status === 540) {
    throw new Error("Supabase reports the project as paused. Restore it in the Supabase dashboard, then run this again.");
  }
  if (!r.ok) throw new Error(`Could not read ${name} (HTTP ${r.status}).`);
  return r.json();
}

const mediaDir = path.join(root, "public", "media");
async function download(objectPath) {
  if (!objectPath) return "";
  const r = await fetch(`${base}/storage/v1/object/public/portfolio-media/${objectPath}`);
  if (!r.ok) { console.warn("missing media", objectPath, r.status); return ""; }
  const dest = path.join(mediaDir, objectPath);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
  return `media/${objectPath}`;
}

const [groups, projects, socials] = await Promise.all([
  table("portfolio_groups", "display_order.asc"),
  table("portfolio_projects", "created_at.desc"),
  table("portfolio_socials", "display_order.asc"),
]);

const out = {
  groups: groups.map((g) => g.name),
  projects: [],
  socials: [],
};
for (const p of projects) {
  out.projects.push({
    id: p.id, title: p.title, category: p.category, description: p.description, client: p.client,
    year: p.year, fileType: p.file_type,
    media: await download(p.media_path),
    poster: await download(p.poster_path),
    externalUrl: p.external_url || "",
    archived: p.archived, createdAt: new Date(p.created_at).getTime(),
  });
}
for (const s of socials) {
  out.socials.push({
    id: s.id, name: s.name, handle: s.handle || "", url: s.url, logoPreset: s.logo_preset,
    logo: await download(s.logo_path), order: s.display_order,
  });
}
fs.mkdirSync(path.join(root, "content"), { recursive: true });
fs.writeFileSync(path.join(root, "content", "portfolio.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`Imported ${out.groups.length} groups, ${out.projects.length} projects and ${out.socials.length} social links.`);
console.log("Next: npm run media:push (uploads the media to the GitHub Release), then commit and push content/portfolio.json.");
