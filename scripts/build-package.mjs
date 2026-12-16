import { execFileSync } from "node:child_process";
import { copyFile, readFile, readdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const tsc = fileURLToPath(import.meta.resolve("typescript/bin/tsc"));
await rm("dist", { recursive: true, force: true });
execFileSync(process.execPath, [tsc, "-p", "tsconfig.json"], { stdio: "inherit" });

const license = new URL("../LICENSE", import.meta.url);
const banner = { js: "/*! lloom\n" + (await readFile(license, "utf8")).trimEnd() + "\n*/" };
const settings = {
  entryPoints: ["src/index.ts"],
  bundle: true,
  packages: "external",
  platform: "neutral",
  target: "es2022",
  banner,
};

const declarations = (await readdir("src")).filter(file => /\.d\.(ts|cts)$/.test(file));
await Promise.all([
  build({ ...settings, format: "cjs", outfile: "dist/index.cjs" }),
  build({ ...settings, format: "esm", outfile: "dist/index.js" }),
  ...declarations.map(file => copyFile("src/" + file, "dist/" + file)),
  copyFile(license, "LICENSE"),
  ...(process.argv.includes("--css")
    ? [build({ entryPoints: ["src/styles.css"], bundle: true, outfile: "dist/ui.css" })]
    : []),
]);
