// Vite plugin: lets a page pull in a section file with
//   <!-- @include sections/work.html -->
// so every section is written once (sections/*.html) and reused by the one-page index
// and the standalone pages. Runs in dev and at build time; the output is plain static HTML.
import { readFileSync } from "node:fs";
import path from "node:path";

const INCLUDE = /([ \t]*)<!--\s*@include\s+([\w./-]+)\s*-->/g;

export function htmlIncludesPlugin() {
  let root = process.cwd();

  function expand(html, depth = 0) {
    if (depth > 5) throw new Error("@include is nested too deeply (is a section including itself?)");
    return html.replace(INCLUDE, (_match, indent, file) => {
      const absolute = path.resolve(root, file);
      if (!absolute.startsWith(path.resolve(root) + path.sep)) throw new Error(`@include must stay inside the project: ${file}`);
      const content = expand(readFileSync(absolute, "utf8"), depth + 1).trimEnd();
      return content.split("\n").map((line) => (line ? indent + line : line)).join("\n");
    });
  }

  return {
    name: "xairo-html-includes",
    configResolved(config) {
      root = config.root;
    },
    transformIndexHtml: {
      order: "pre",
      handler: (html) => expand(html),
    },
    // Editing a section file reloads the open pages during `npm run dev`.
    handleHotUpdate({ file, server }) {
      if (file.endsWith(".html") && path.relative(root, file).startsWith("sections")) {
        server.ws.send({ type: "full-reload" });
        return [];
      }
      return undefined;
    },
  };
}
