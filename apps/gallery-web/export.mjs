import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { isRegionFile, scanProject } from "@lonyi/lloom-ui/gallery-catalog";
import { ignoredDirectory } from "./src/project.js";

async function scanDirectory(root) {
  const files = [];
  const diagnostics = [];
  async function visit(parts) {
    const directory = join(root, ...parts);
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
      if (!parts.length) throw error;
      diagnostics.push({ path: parts.join("/"), message: error.message });
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const next = [...parts, entry.name];
      if (entry.isDirectory() && !ignoredDirectory(entry.name)) {
        await visit(next);
      } else if (entry.isFile() && isRegionFile(entry.name)) {
        const path = next.join("/");
        try {
          files.push({ path, source: await readFile(join(directory, entry.name), "utf8") });
        } catch (error) {
          diagnostics.push({ path, message: error.message });
        }
      }
    }
  }
  await visit([]);
  return scanProject(files, diagnostics);
}

async function exportGallery(project, output) {
  const [catalog, bundle] = await Promise.all([
    scanDirectory(project),
    build({
      entryPoints: [fileURLToPath(new URL("./src/static.js", import.meta.url))],
      outdir: "dist", bundle: true, write: false, format: "iife", target: "es2024",
    }),
  ]);
  const css = bundle.outputFiles.find(file => file.path.endsWith(".css")).text;
  const script = bundle.outputFiles.find(file => file.path.endsWith(".js")).text;
  const data = JSON.stringify(catalog).replaceAll("<", "\\u003c");
  const title = basename(project).replaceAll("&", "&amp;").replaceAll("<", "&lt;");
  await writeFile(output, `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · lloom 组件画廊</title>
<link rel="icon" href="data:,">
<style>${css}</style>
</head>
<body>
<main id="gallery"></main>
<script type="application/json" id="gallery-data">${data}</script>
<script>${script}</script>
</body>
</html>
`, "utf8");
  console.log(`已导出 ${catalog.components.length} 个组件，${catalog.diagnostics.length} 条诊断到 ${output}`);
}

const [project, output, ...extra] = process.argv.slice(2);
if (!project || !output || extra.length || !/\.html?$/i.test(output)) {
  console.error("用法：node apps/gallery-web/export.mjs <项目目录> <输出.html>");
  process.exitCode = 1;
} else {
  try {
    await exportGallery(resolve(project), resolve(output));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
