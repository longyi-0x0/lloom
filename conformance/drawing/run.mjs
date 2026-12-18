import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifyEditor } from "./web.mjs";
import { build } from "esbuild";
import { chromium, firefox, webkit } from "playwright";
import { readDocument } from "@lonyi/lloom-core";
import { compileScene } from "@lonyi/lloom-scene";
import { compileDrawing, encodeDrawing } from "@lonyi/lloom-drawing";
import { renderDrawingSvg } from "@lonyi/lloom-renderer-svg";

const workspace = await mkdtemp(join(tmpdir(), "lloom-conformance-"));
try {
  const doc = readDocument(await readFile(new URL("./geometry.lloom", import.meta.url), "utf8"));
  const drawing = compileDrawing(compileScene(doc, { state: "Open" }));
  const file = join(workspace, "drawing.json");
  const image = join(workspace, "rust.png");
  await writeFile(file, encodeDrawing(drawing));
  execFileSync("cargo", ["run", "--quiet", "--locked", "--manifest-path", "native/renderer-rust/Cargo.toml", "--",
    file, "--output", image], { stdio: "inherit" });
  const png = (await readFile(image)).toString("base64");
  execFileSync("cargo", ["run", "--quiet", "--locked", "--manifest-path", "native/renderer-rust/Cargo.toml", "--",
    file, "--output", image, "--scale", "2"], { stdio: "inherit" });
  const png2x = (await readFile(image)).toString("base64");
  const textDoc = readDocument(await readFile(new URL("./text.lloom", import.meta.url), "utf8"));
  const textDrawing = compileDrawing(compileScene(textDoc));
  textDrawing.font = (await readFile(new URL("./fonts/LloomTestSans-Regular.otf", import.meta.url))).toString("base64");
  textDrawing.images = { geometry: png };
  textDrawing.commands.unshift(
    { op: "save" },
    { op: "clipPath", segments: [["M", 0, 0], ["L", 11, 0], ["L", 11, 16], ["L", 0, 16], ["Z"]] },
    { op: "drawImage", image: "geometry", rect: [0, 0, 22, 15] },
    { op: "restore" },
  );
  await writeFile(file, encodeDrawing(textDrawing));
  execFileSync("cargo", ["run", "--quiet", "--locked", "--manifest-path", "native/renderer-rust/Cargo.toml", "--",
    file, "--output", image], { stdio: "inherit" });
  const textPng = (await readFile(image)).toString("base64");
  const bundle = await build({
    stdin: { contents: 'export { createCanvasRenderer } from "@lonyi/lloom-renderer-canvas";',
      resolveDir: process.cwd() },
    bundle: true, write: false, format: "iife", globalName: "lloomCanvas",
  });
  const selected = process.argv.slice(2);
  for (const engine of [chromium, firefox, webkit]) {
    if (selected.length && !selected.includes(engine.name())) continue;
    const executablePath = process.env["LLOOM_" + engine.name().toUpperCase() + "_EXECUTABLE"];
    const browser = await engine.launch({ executablePath });
    try {
      for (const ratio of [1, 2]) {
        const page = await browser.newPage({ deviceScaleFactor: ratio });
        try {
          await page.addScriptTag({ content: bundle.outputFiles[0].text });
          const textMetrics = await page.evaluate(async ({ drawing, svg, png }) => {
            const canvas = document.createElement("canvas");
            await window.lloomCanvas.createCanvasRenderer(canvas).renderWithResources(drawing);
            function metrics(canvas) {
              const ctx = canvas.getContext("2d");
              const data = ctx.getImageData(0, 18, 64, 24).data;
              const xs = [], ys = [];
              for (let i = 0; i < data.length / 4; i++) {
                if (data[i * 4 + 3] > 128) {
                  xs.push(i % 64);
                  ys.push(Math.floor(i / 64) + 18);
                }
              }
              return {
                ink: xs.length,
                bounds: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
                asset: Array.from(ctx.getImageData(1, 4, 1, 1).data),
                clipped: ctx.getImageData(14, 4, 1, 1).data[3],
              };
            }
            async function load(src) {
              const img = new Image();
              img.src = src;
              await img.decode();
              const canvas = document.createElement("canvas");
              canvas.width = 64;
              canvas.height = 42;
              canvas.getContext("2d").drawImage(img, 0, 0);
              return metrics(canvas);
            }
            return {
              canvas: metrics(canvas),
              svg: await load("data:image/svg+xml," + encodeURIComponent(svg)),
              rust: await load("data:image/png;base64," + png),
            };
          }, { drawing: textDrawing, svg: renderDrawingSvg(textDrawing), png: textPng });
          for (const [backend, sample] of Object.entries(textMetrics)) {
            assert.ok(sample.ink > 75, engine.name() + " " + backend + " missing CJK text");
            assert.ok(sample.bounds.every((n, i) => Math.abs(n - textMetrics.rust.bounds[i]) <= 2),
              engine.name() + " " + backend + " text bounds differ: " + sample.bounds);
            assert.deepEqual(sample.asset, [32, 128, 64, 255]);
            assert.equal(sample.clipped, 0);
          }
          const colors = await page.evaluate(async ({ drawing, svg, png, ratio }) => {
            const samples = [[4, 16], [22, 18], [64, 20], [2, 4], [30, 48]];
            const canvas = document.createElement("canvas");
            const renderer = window.lloomCanvas.createCanvasRenderer(canvas);
            renderer.render(drawing, { pixelRatio: ratio });
            function colors(canvas, scale) {
              const ctx = canvas.getContext("2d");
              return samples.map(([x, y]) => Array.from(ctx.getImageData(x * scale, y * scale, 1, 1).data));
            }
            async function load(url, scale) {
              const image = new Image();
              image.src = url;
              await image.decode();
              const canvas = document.createElement("canvas");
              canvas.width = 88 * scale;
              canvas.height = 60 * scale;
              canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
              return colors(canvas, scale);
            }
            const baseline = colors(canvas, ratio);
            const edit = structuredClone(drawing);
            // Remove opacity scopes from both frames to exercise the dirty-rectangle route.
            const before = { ...drawing, commands: drawing.commands.filter(c => c.op !== "beginLayer" && c.op !== "endLayer") };
            edit.commands = edit.commands.filter(c => c.op !== "beginLayer" && c.op !== "endLayer");
            const card = edit.commands.find(c => c.source?.endsWith(".card"));
            card.rect[0] += 5;
            renderer.render(before, { pixelRatio: ratio });
            renderer.render(edit, { pixelRatio: ratio });
            const fresh = document.createElement("canvas");
            window.lloomCanvas.createCanvasRenderer(fresh).render(edit, { pixelRatio: ratio });
            const data = surface => surface.getContext("2d").getImageData(0, 0, surface.width, surface.height).data;
            const full = data(fresh);
            if (data(canvas).some((v, i) => v !== full[i])) throw Error("Incremental rendering differs from a full redraw");
            return {
              canvas: baseline,
              svg: await load("data:image/svg+xml," + encodeURIComponent(svg), ratio),
              rust: await load("data:image/png;base64," + png, ratio),
            };
          }, { drawing, svg: renderDrawingSvg(drawing), png: ratio === 2 ? png2x : png, ratio });
          const expected = [[32, 128, 64, 255], [224, 32, 32, 255], [127, 160, 255, 255], [0, 0, 0, 0], [0, 0, 0, 255]];
          for (const [backend, samples] of Object.entries(colors)) {
            samples.forEach((pixel, i) => assert.ok(pixel.every((value, c) => Math.abs(value - expected[i][c]) <= (i === 2 ? 2 : 0)),
              `${engine.name()} DPR ${ratio} ${backend} sample ${i} got ${pixel}`));
          }
        } finally {
          await page.close();
        }
      }
      console.log(engine.name() + " matched SVG, Canvas and Rust samples at 1x and 2x");
      if (engine === chromium) await verifyEditor(browser);
    } finally {
      await browser.close();
    }
  }
} finally {
  await rm(workspace, { recursive: true, force: true });
}
