import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { htmlIncludesPlugin } from "./server/htmlIncludes.js";
import { localStudioPlugin } from "./server/localStudio.js";

const root = import.meta.dirname;

// The video converter (public/ffmpeg, ~30 MB) is only used by the local Studio; keep it out of the site.
function excludeStudioAssets() {
  let outDir;
  return {
    name: "xairo-exclude-studio-assets",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      await rm(resolve(outDir, "ffmpeg"), { recursive: true, force: true });
    },
  };
}

export default defineConfig({
  // Relative URLs so the site works from https://<user>.github.io/<repo>/ or a custom domain.
  base: "./",
  plugins: [htmlIncludesPlugin(), localStudioPlugin(), excludeStudioAssets()],
  optimizeDeps: {
    exclude: ["@ffmpeg/ffmpeg"],
  },
  server: {
    host: "localhost",
  },
  build: {
    rollupOptions: {
      // Public pages only (index.html is the one-page scroll; the rest are standalone pages).
      // studio.html is served by the dev server and never deployed.
      input: {
        index: resolve(root, "index.html"),
        work: resolve(root, "work.html"),
        about: resolve(root, "about.html"),
        contact: resolve(root, "contact.html"),
      },
    },
  },
});
