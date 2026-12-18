import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = process.cwd();
const workspace = await mkdtemp(join(tmpdir(), "lloom-install-"));
const install = join(workspace, "install");
const run = (command, args, cwd = root) => execFileSync(command, args, { cwd, stdio: ["ignore", "pipe", "inherit"] });

try {
  for (const dir of [
    "packages/extension-api", "packages/core", "packages/scene", "packages/drawing",
    "packages/renderer-svg", "packages/renderer-canvas", "apps/cli",
  ]) run("pnpm", ["--dir", dir, "pack", "--pack-destination", workspace]);
  const archives = (await readdir(workspace)).filter(file => file.endsWith(".tgz")).map(file => join(workspace, file));
  await mkdir(install);
  await writeFile(join(install, "package.json"), '{"private":true}');
  run("npm", ["install", "--no-audit", "--no-fund", ...archives], install);
  const tool = join(install, "node_modules/@lonyi/lloom-cli/dist/cli.cjs");
  const drawing = run(process.execPath, [tool, "render", resolve(root, "conformance/drawing/geometry.lloom"),
    "--state", "Open", "--format", "drawing"], install);
  await writeFile(join(install, "drawing.json"), drawing);
  run(process.execPath, [tool, "check-drawing", "drawing.json"], install);
  run(process.execPath, ["--input-type=module", "-e",
    'import { createCanvasRenderer } from "@lonyi/lloom-renderer-canvas"; if(typeof createCanvasRenderer!=="function")process.exit(1)'], install);
  run(process.execPath, ["-e",
    'if(typeof require("@lonyi/lloom-renderer-canvas").createCanvasRenderer!=="function")process.exit(1)'], install);
  console.log("Packed lloom CLI, CommonJS and ESM modules installed and ran in an empty project");
} finally {
  await rm(workspace, { recursive: true, force: true });
}
