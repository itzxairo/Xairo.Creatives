// Pure helpers for keeping public/media/ in a GitHub Release instead of git.
// A site path like "media/projects/<id>.mp4" is stored as the release asset "projects--<id>.mp4"
// (release assets have no folders).

const MEDIA_PATH = /^media\/(projects|posters|socials)\/([a-zA-Z0-9._-]+)$/;
const ASSET_NAME = /^(projects|posters|socials)--([a-zA-Z0-9._-]+)$/;

export function assetNameFor(mediaPath) {
  const match = MEDIA_PATH.exec(mediaPath);
  if (!match) throw new Error(`Not a media path: ${mediaPath}`);
  return `${match[1]}--${match[2]}`;
}

export function mediaPathFor(assetName) {
  const match = ASSET_NAME.exec(assetName);
  return match ? `media/${match[1]}/${match[2]}` : null;
}

/** Every media file the site needs, according to content/portfolio.json. */
export function referencedMedia(content) {
  const paths = [
    ...(content.projects || []).flatMap((project) => [project.media, project.poster]),
    ...(content.socials || []).map((social) => social.logo),
  ].filter((path) => typeof path === "string" && MEDIA_PATH.test(path));
  return [...new Set(paths)].sort();
}

/**
 * What `media:push` should do.
 * @param referenced  site paths the content uses
 * @param local       Map(sitePath -> size) of files in public/media
 * @param remote      Map(assetName -> size) of assets already in the release
 */
export function planPush(referenced, local, remote) {
  const upload = [];
  const missing = [];
  for (const path of referenced) {
    const name = assetNameFor(path);
    if (!local.has(path)) {
      if (!remote.has(name)) missing.push(path);
      continue; // keep whatever the release already has
    }
    if (remote.get(name) !== local.get(path)) upload.push(path);
  }
  const wanted = new Set(referenced.map(assetNameFor));
  const remove = [...remote.keys()].filter((name) => !wanted.has(name)).sort();
  return { upload, remove, missing };
}

/** What `media:pull` should download. */
export function planPull(referenced, local, remote) {
  const download = [];
  const missing = [];
  for (const path of referenced) {
    const name = assetNameFor(path);
    if (!remote.has(name)) {
      if (!local.has(path)) missing.push(path);
      continue;
    }
    if (local.get(path) !== remote.get(name)) download.push(path);
  }
  return { download, missing };
}
