// Keeps public/media/ in the GitHub Release "media" instead of git.
//
//   npm run media:push   upload new media the content uses; delete release files nothing uses
//   npm run media:pull   download the media the content uses into public/media/ (the Vercel build does this)
//
// Uses the GitHub CLI (`gh`), logged in locally. Where `gh` is not installed (the Vercel build),
// media:pull downloads straight from the public release instead; push always needs `gh`.
import { execFile } from "node:child_process";
import { createWriteStream } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { assetNameFor, planPull, planPush, referencedMedia } from "./lib/mediaAssets.js";

const run = promisify(execFile);
const ROOT = path.resolve(import.meta.dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const TAG = process.env.MEDIA_RELEASE_TAG || "media";
const BATCH = 20;

async function gh(args, { allowFailure = false } = {}) {
  try {
    const { stdout } = await run("gh", args, { cwd: ROOT, maxBuffer: 32 * 1024 * 1024 });
    return stdout;
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error("The GitHub CLI (gh) is not installed. Get it from https://cli.github.com and run `gh auth login`.");
    }
    if (allowFailure) return null;
    throw new Error(`gh ${args.slice(0, 2).join(" ")} failed: ${(error.stderr || error.message).trim()}`);
  }
}

async function hasGh() {
  try {
    await run("gh", ["--version"]);
    return true;
  } catch {
    return false;
  }
}

/** owner/name of the repo holding the release: env (CI/Vercel), then `gh`, then package.json. */
async function repoName({ useGh = true } = {}) {
  const { MEDIA_REPO, GITHUB_REPOSITORY, VERCEL_GIT_REPO_OWNER, VERCEL_GIT_REPO_SLUG } = process.env;
  if (MEDIA_REPO) return MEDIA_REPO;
  if (GITHUB_REPOSITORY) return GITHUB_REPOSITORY;
  if (VERCEL_GIT_REPO_OWNER && VERCEL_GIT_REPO_SLUG) return `${VERCEL_GIT_REPO_OWNER}/${VERCEL_GIT_REPO_SLUG}`;
  // Resolves renamed/transferred repos to their current owner/name.
  if (useGh) return (await gh(["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"])).trim();
  const pkg = JSON.parse(await readFile(path.join(ROOT, "package.json"), "utf8"));
  const match = /github(?:\.com[:/]|:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(pkg.repository?.url || pkg.repository || "");
  if (match) return match[1];
  throw new Error("Cannot tell which GitHub repo holds the media. Set MEDIA_REPO=owner/name.");
}

/**
 * Downloads release files over plain HTTPS (public repos; GitHub redirects renamed repos), a few at
 * a time. Each file is written to a temp name first, so a failed download never leaves half a video.
 */
async function pullOverHttp(repo, download) {
  const missing = [];
  const queue = [...download];
  async function worker() {
    for (let mediaPath = queue.shift(); mediaPath; mediaPath = queue.shift()) {
      const url = `https://github.com/${repo}/releases/download/${encodeURIComponent(TAG)}/${encodeURIComponent(assetNameFor(mediaPath))}`;
      const response = await fetch(url, { redirect: "follow" });
      if (response.status === 404) {
        missing.push(mediaPath);
        continue;
      }
      if (!response.ok || !response.body) throw new Error(`Downloading ${mediaPath} failed: HTTP ${response.status} from ${url}`);
      const destination = path.join(PUBLIC, mediaPath);
      await mkdir(path.dirname(destination), { recursive: true });
      const partial = `${destination}.part`;
      await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
      await rename(partial, destination);
      console.log(`  ↓ ${mediaPath}`);
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  if (missing.length) {
    throw new Error(`These files are used by content/portfolio.json but are missing from the "${TAG}" release of ${repo} (or the repo is private). Run \`npm run media:push\`:\n  ${missing.join("\n  ")}`);
  }
}

async function remoteAssets(repo) {
  const out = await gh(["release", "view", TAG, "--repo", repo, "--json", "assets"], { allowFailure: true });
  if (out === null) return null; // release does not exist yet
  return new Map(JSON.parse(out).assets.map((asset) => [asset.name, asset.size]));
}

async function localMedia() {
  const files = new Map();
  for (const folder of ["projects", "posters", "socials"]) {
    let names = [];
    try {
      names = await readdir(path.join(PUBLIC, "media", folder));
    } catch {
      continue;
    }
    for (const name of names) {
      const info = await stat(path.join(PUBLIC, "media", folder, name));
      if (info.isFile()) files.set(`media/${folder}/${name}`, info.size);
    }
  }
  return files;
}

async function loadReferenced() {
  const content = JSON.parse(await readFile(path.join(ROOT, "content", "portfolio.json"), "utf8"));
  return referencedMedia(content);
}

function chunks(list, size) {
  const out = [];
  for (let index = 0; index < list.length; index += size) out.push(list.slice(index, index + size));
  return out;
}

const megabytes = (bytes) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

async function push() {
  const repo = await repoName();
  const referenced = await loadReferenced();
  const local = await localMedia();
  let remote = await remoteAssets(repo);

  if (remote === null) {
    if (referenced.length === 0) {
      console.log("No media is used by content/portfolio.json, so there is nothing to upload.");
      return;
    }
    console.log(`Creating the "${TAG}" release on ${repo} to hold the portfolio media…`);
    await gh([
      "release", "create", TAG, "--repo", repo, "--latest=false",
      "--title", "Portfolio media",
      "--notes", "Videos, images and logos for the portfolio site. Managed by `npm run media:push`; do not edit by hand.",
    ]);
    remote = new Map();
  }

  const { upload, remove, missing } = planPush(referenced, local, remote);
  if (missing.length) {
    throw new Error(`These files are used by content/portfolio.json but are not in public/media or the release:\n  ${missing.join("\n  ")}`);
  }

  if (upload.length) {
    const staging = await mkdtemp(path.join(tmpdir(), "xairo-media-"));
    try {
      for (const batch of chunks(upload, BATCH)) {
        const files = [];
        for (const mediaPath of batch) {
          const staged = path.join(staging, assetNameFor(mediaPath));
          await copyFile(path.join(PUBLIC, mediaPath), staged);
          files.push(staged);
          console.log(`  ↑ ${mediaPath} (${megabytes(local.get(mediaPath))})`);
        }
        await gh(["release", "upload", TAG, ...files, "--repo", repo, "--clobber"]);
      }
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

  for (const name of remove) {
    console.log(`  ✕ ${name} (no longer used)`);
    await gh(["release", "delete-asset", TAG, name, "--repo", repo, "--yes"]);
  }

  const total = referenced.reduce((sum, mediaPath) => sum + (local.get(mediaPath) ?? remote.get(assetNameFor(mediaPath)) ?? 0), 0);
  console.log(`Media is up to date: ${upload.length} uploaded, ${remove.length} removed, ${referenced.length} files in use (${megabytes(total)}).`);
}

async function pull() {
  const referenced = await loadReferenced();
  if (referenced.length === 0) {
    console.log("No media is used by content/portfolio.json.");
    return;
  }
  const local = await localMedia();
  if (!(await hasGh())) {
    const repo = await repoName({ useGh: false });
    const download = referenced.filter((mediaPath) => !local.has(mediaPath));
    console.log(`Downloading ${download.length} media files from the "${TAG}" release of ${repo}…`);
    await pullOverHttp(repo, download);
    console.log(`Media ready: ${download.length} downloaded, ${referenced.length} files in use.`);
    return;
  }
  const repo = await repoName();
  const remote = await remoteAssets(repo);
  if (remote === null) {
    const absent = referenced.filter((mediaPath) => !local.has(mediaPath));
    if (absent.length) throw new Error(`The "${TAG}" release does not exist yet. Run \`npm run media:push\` on the computer that has the media.`);
    console.log("All media is already in public/media.");
    return;
  }

  const { download, missing } = planPull(referenced, local, remote);
  if (missing.length) {
    throw new Error(`These files are used by content/portfolio.json but are missing from the "${TAG}" release. Run \`npm run media:push\`:\n  ${missing.join("\n  ")}`);
  }
  if (download.length) {
    const staging = await mkdtemp(path.join(tmpdir(), "xairo-media-"));
    try {
      for (const batch of chunks(download, BATCH)) {
        const patterns = batch.flatMap((mediaPath) => ["--pattern", assetNameFor(mediaPath)]);
        await gh(["release", "download", TAG, "--repo", repo, "--dir", staging, "--clobber", ...patterns]);
        for (const mediaPath of batch) {
          const destination = path.join(PUBLIC, mediaPath);
          await mkdir(path.dirname(destination), { recursive: true });
          await copyFile(path.join(staging, assetNameFor(mediaPath)), destination);
          console.log(`  ↓ ${mediaPath}`);
        }
      }
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }
  console.log(`Media ready: ${download.length} downloaded, ${referenced.length} files in use.`);
}

const command = process.argv[2];
const commands = { push, pull };
if (!commands[command]) {
  console.error("Usage: node scripts/media.mjs <push|pull>");
  process.exit(1);
}
commands[command]().catch((error) => {
  console.error(`\n${error.message}`);
  process.exit(1);
});
