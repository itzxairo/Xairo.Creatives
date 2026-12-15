// Vite dev-server plugin: the local Studio API. It only runs during `npm run dev` / `npm run studio`
// and is never part of the GitHub Pages build. It reads and writes content/portfolio.json and stores
// uploads in public/media/. Publishing = committing those files and pushing to GitHub.
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import {
  FILE_EXTENSIONS,
  HttpError,
  MAX_LOGO_BYTES,
  MAX_UPLOAD_BYTES,
  MEDIA_PATH,
  addGroup,
  normalizeContent,
  removeGroup,
  removeProject,
  removeSocial,
  resetSocials,
  sortSocials,
  toStudioProject,
  toStudioSocial,
  upsertProject,
  upsertSocial,
} from "./contentStore.js";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const MAX_JSON_BYTES = 256 * 1024;

function hostnameOf(hostHeader = "") {
  return hostHeader.replace(/:\d+$/, "").toLowerCase();
}

/** Only this machine's own Studio page may call the API (blocks other sites and DNS rebinding). */
function requireLocalRequest(request) {
  if (!LOCAL_HOSTS.has(hostnameOf(request.headers.host))) {
    throw new HttpError(403, "The Studio API only answers on localhost.");
  }
  if (request.method === "GET" || request.method === "HEAD") return;
  const origin = request.headers.origin;
  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {
    // fall through
  }
  if (originHost !== request.headers.host) throw new HttpError(403, "Cross-site Studio requests are not allowed.");
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_JSON_BYTES) throw new HttpError(413, "The request is too large.");
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "The request body is not valid JSON.");
  }
}

function sendJson(response, status, payload) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(payload));
}

export function localStudioPlugin() {
  return {
    name: "xairo-local-studio",
    apply: "serve",
    configureServer(server) {
      const root = server.config.root;
      const contentFile = path.join(root, "content", "portfolio.json");
      const publicRoot = path.join(root, "public");
      let writeQueue = Promise.resolve();

      async function loadContent() {
        try {
          return normalizeContent(JSON.parse(await readFile(contentFile, "utf8")));
        } catch (error) {
          if (error.code === "ENOENT") return normalizeContent({});
          throw new HttpError(500, `content/portfolio.json could not be read: ${error.message}`);
        }
      }

      async function saveContent(content) {
        await mkdir(path.dirname(contentFile), { recursive: true });
        const temporary = `${contentFile}.${process.pid}.tmp`;
        await writeFile(temporary, `${JSON.stringify(content, null, 2)}\n`);
        await rename(temporary, contentFile);
      }

      async function deleteMedia(paths) {
        let failed = 0;
        for (const mediaPath of paths) {
          if (!MEDIA_PATH.test(mediaPath)) continue;
          try {
            await rm(path.join(publicRoot, mediaPath), { force: true });
          } catch {
            failed += 1;
          }
        }
        return failed;
      }

      /** Serialises read-modify-write so parallel saves (e.g. reordering links) never clobber each other. */
      function mutate(operation) {
        const run = writeQueue.then(async () => {
          const result = await operation(await loadContent());
          if (result.content) await saveContent(result.content);
          const failed = result.removedFiles?.length ? await deleteMedia(result.removedFiles) : 0;
          return { ...result, warning: failed ? "Saved, but some old media files could not be deleted from public/media." : "" };
        });
        writeQueue = run.catch(() => {});
        return run;
      }

      async function handleUpload(request, response, url) {
        const kind = url.searchParams.get("kind");
        const fileType = (request.headers["content-type"] || "").split(";")[0].trim();
        const extension = FILE_EXTENSIONS.get(fileType);
        const isImage = fileType.startsWith("image/");
        if (!["project", "poster", "social-logo"].includes(kind) || !extension || (!isImage && kind !== "project")) {
          throw new HttpError(400, "Choose a supported image or video file.");
        }
        const maxBytes = kind === "social-logo" ? MAX_LOGO_BYTES : MAX_UPLOAD_BYTES;
        const declared = Number(request.headers["content-length"]);
        if (Number.isFinite(declared) && declared > maxBytes) {
          throw new HttpError(413, `The selected file must be ${Math.floor(maxBytes / (1024 * 1024))} MB or smaller.`);
        }

        const folder = kind === "project" ? "projects" : kind === "poster" ? "posters" : "socials";
        const mediaPath = `media/${folder}/${randomUUID()}.${extension}`;
        const destination = path.join(publicRoot, mediaPath);
        await mkdir(path.dirname(destination), { recursive: true });

        let size = 0;
        const limiter = new Transform({
          transform(chunk, _encoding, callback) {
            size += chunk.length;
            if (size > maxBytes) {
              callback(new HttpError(413, `The selected file must be ${Math.floor(maxBytes / (1024 * 1024))} MB or smaller.`));
              return;
            }
            callback(null, chunk);
          },
        });
        try {
          await pipeline(request, limiter, createWriteStream(destination));
        } catch (error) {
          await rm(destination, { force: true });
          throw error;
        }
        if (size === 0) {
          await rm(destination, { force: true });
          throw new HttpError(400, "The uploaded file is empty.");
        }
        return sendJson(response, 200, { path: mediaPath });
      }

      async function route(request, response) {
        requireLocalRequest(request);
        const url = new URL(request.url, "http://localhost");
        const route = url.pathname.replace(/^\/api\/studio\/?/, "");
        const method = request.method;

        if (route === "uploads" && method === "POST") return handleUpload(request, response, url);
        if (route === "uploads" && method === "DELETE") {
          const { paths } = await readJson(request);
          if (!Array.isArray(paths) || paths.length === 0 || paths.length > 3 || !paths.every((item) => typeof item === "string" && MEDIA_PATH.test(item))) {
            throw new HttpError(400, "Provide one to three uploaded file paths to remove.");
          }
          // Only remove files nothing references any more.
          const content = await loadContent();
          const inUse = new Set([
            ...content.projects.flatMap((project) => [project.media, project.poster]),
            ...content.socials.map((social) => social.logo),
          ]);
          await deleteMedia(paths.filter((item) => !inUse.has(item)));
          return sendJson(response, 200, { deleted: paths.length });
        }

        if (route === "projects") {
          if (method === "GET") return sendJson(response, 200, (await loadContent()).projects.map(toStudioProject));
          const body = await readJson(request);
          if (method === "POST") {
            const result = await mutate((content) => upsertProject(content, body));
            return sendJson(response, 200, toStudioProject(result.saved));
          }
          if (method === "DELETE") {
            const result = await mutate((content) => removeProject(content, body.id));
            return sendJson(response, 200, { deleted: true, warning: result.warning });
          }
        }

        if (route === "groups") {
          if (method === "GET") return sendJson(response, 200, (await loadContent()).groups);
          const body = await readJson(request);
          if (method === "POST") {
            const result = await mutate((content) => addGroup(content, body.name));
            return sendJson(response, 201, { name: result.name });
          }
          if (method === "DELETE") {
            await mutate((content) => removeGroup(content, body.name, body.reassignTo));
            return sendJson(response, 200, { deleted: body.name });
          }
        }

        if (route === "socials") {
          if (method === "GET") return sendJson(response, 200, sortSocials((await loadContent()).socials).map(toStudioSocial));
          const body = await readJson(request);
          if (method === "POST") {
            const result = await mutate((content) => upsertSocial(content, body));
            return sendJson(response, 200, { ...toStudioSocial(result.saved), warning: result.warning });
          }
          if (method === "DELETE") {
            const result = await mutate((content) => removeSocial(content, body.id));
            return sendJson(response, 200, { deleted: true, warning: result.warning });
          }
          if (method === "PUT") {
            const result = await mutate((content) => resetSocials(content));
            return sendJson(response, 200, { socials: result.content.socials.map(toStudioSocial), warning: result.warning });
          }
        }

        throw new HttpError(404, "This Studio API route does not exist.");
      }

      server.middlewares.use(async (request, response, next) => {
        if (!request.url?.startsWith("/api/studio/")) {
          next();
          return;
        }
        try {
          await route(request, response);
        } catch (error) {
          const status = error instanceof HttpError ? error.status : 500;
          if (status >= 500) server.config.logger.error(`[studio] ${error.stack || error.message}`);
          sendJson(response, status, { error: error.message || "The Studio request failed." });
        }
      });

      server.httpServer?.once("listening", () => {
        setTimeout(() => {
          server.config.logger.info("\n  XAIRO Studio (local only): /studio.html — edits save to content/portfolio.json + public/media/\n");
        }, 50);
      });
    },
  };
}
