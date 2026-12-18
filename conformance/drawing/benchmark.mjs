import { build } from "esbuild";
import { chromium } from "playwright";

const benchmark = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    export { createSceneCompiler } from "@lonyi/lloom-scene";
    export { createDrawingCompiler } from "@lonyi/lloom-drawing";
    export { createCanvasRenderer } from "@lonyi/lloom-renderer-canvas";
  ` },
  bundle: true, write: false, format: "iife", globalName: "lloomBench",
});
const browser = await chromium.launch({ executablePath: process.env.LLOOM_CHROMIUM_EXECUTABLE });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: benchmark.outputFiles[0].text });
  const metrics = await page.evaluate(async () => {
    const rows = [];
    const percentile = values => [...values].sort((a, b) => a - b)[Math.ceil(values.length * .95) - 1].toFixed(2);
    for (const count of [100, 1_000, 10_000]) {
      const compileScene = window.lloomBench.createSceneCompiler();
      const compileDrawing = window.lloomBench.createDrawingCompiler();
      const canvas = document.body.appendChild(document.createElement("canvas"));
      const renderer = window.lloomBench.createCanvasRenderer(canvas);
      const elements = Array.from({ length: count }, (_, i) => ({
        id: "rect" + i, type: "rect", coords: [(i * 13) % 960, (i * 17) % 720, 14, 14],
        attrs: { fill: i % 3 ? "#0058a0" : "#406040" },
      }));
      const doc = { id: "Board", width: 1000, height: 740, regions: [], props: {}, states: [],
        layers: [{ id: "Main", name: "Main", elements }] };
      const first = performance.now();
      renderer.render(compileDrawing(compileScene(doc)));
      const firstPaint = performance.now() - first;
      const samples = [];
      for (let i = 0; i < 32; i++) {
        await new Promise(requestAnimationFrame);
        const start = performance.now();
        elements[0] = { ...elements[0], coords: [i, i, 14, 14] };
        const scene = compileScene(doc);
        const compileMs = performance.now() - start;
        const drawing = compileDrawing(scene);
        const drawingMs = performance.now() - start - compileMs;
        renderer.render(drawing);
        samples.push([compileMs, drawingMs, performance.now() - start]);
      }
      rows.push({ nodes: count, firstMs: firstPaint.toFixed(2), sceneP95Ms: percentile(samples.map(m => m[0])),
        drawingP95Ms: percentile(samples.map(m => m[1])), updateP95Ms: percentile(samples.map(m => m[2])) });
      renderer.dispose();
      canvas.remove();
    }
    return rows;
  });
  console.table(metrics);
} finally {
  await browser.close();
}
