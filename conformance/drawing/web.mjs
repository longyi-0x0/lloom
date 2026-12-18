import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { build } from "esbuild";

const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

export async function verifyEditor(browser) {
  const root = process.cwd();
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      const file = resolve(root, "." + (path.endsWith("/") ? path + "index.html" : path));
      if (!file.startsWith(root + sep)) throw Error("Invalid test path");
      const data = await readFile(file);
      res.writeHead(200, { "content-type": mime[extname(file)] ?? "text/plain" });
      res.end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const page = await browser.newPage();
  try {
    const url = `http://127.0.0.1:${server.address().port}/apps/design-web/`;
    await page.goto(url);
    await page.getByRole("button", { name: /预览 发现路线 · 桌面/ }).click();
    const preview = page.locator(".project-device-frame[data-renderer=canvas]");
    await preview.waitFor();
    const canvasImage = await preview.screenshot({ animations: "disabled" });
    await page.getByRole("button", { name: "图层", exact: true }).click();
    await page.getByRole("button", { name: /Discover/ }).click();
    await page.getByRole("button", { name: "编辑所选图层", exact: true }).click();
    const artboard = page.locator(".rw-design-artboard[data-renderer=canvas]");
    await artboard.waitFor();
    const box = await artboard.boundingBox();
    const x = box.x + box.width * .45;
    const y = box.y + box.height * .32;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 17, y + 9, { steps: 4 });
    await page.mouse.up();
    const undo = page.getByRole("button", { name: "撤销", exact: true });
    await undo.click();
    const redo = page.getByRole("button", { name: "重做", exact: true });
    await redo.click();
    assert.ok(await undo.isEnabled());
    await page.goto(url + "?renderer=svg");
    await page.getByRole("button", { name: /预览 发现路线 · 桌面/ }).click();
    const legacy = page.locator(".project-device-frame[data-renderer=svg]");
    await legacy.locator("img").first().waitFor();
    const svgImage = await legacy.screenshot({ animations: "disabled" });
    if (process.env.LLOOM_PREVIEW_ARTIFACTS) {
      await writeFile(resolve(process.env.LLOOM_PREVIEW_ARTIFACTS, "preview-canvas.png"), canvasImage);
      await writeFile(resolve(process.env.LLOOM_PREVIEW_ARTIFACTS, "preview-svg.png"), svgImage);
    }
    const difference = await page.evaluate(async ([a, b]) => {
      async function read(data) {
        const image = new Image();
        image.src = "data:image/png;base64," + data;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
      }
      const [left, right] = await Promise.all([read(a), read(b)]);
      if (left.width !== right.width || left.height !== right.height) return 1;
      // Permit one pixel of edge movement from fractional scaling and text rasterization.
      function unmatched(from, to) {
        const { width, height } = from;
        let different = 0;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            const matches = j => Math.abs(from.data[i] - to.data[j]) <= 32
              && Math.abs(from.data[i + 1] - to.data[j + 1]) <= 32
              && Math.abs(from.data[i + 2] - to.data[j + 2]) <= 32;
            if (matches(i)) continue;
            let found = false;
            for (let sy = Math.max(0, y - 1); sy <= Math.min(height - 1, y + 1) && !found; sy++) {
              for (let sx = Math.max(0, x - 1); sx <= Math.min(width - 1, x + 1); sx++) {
                if (matches((sy * width + sx) * 4)) { found = true; break; }
              }
            }
            if (!found) different++;
          }
        }
        return different / (width * height);
      }
      return Math.max(unmatched(left, right), unmatched(right, left));
    }, [canvasImage.toString("base64"), svgImage.toString("base64")]);
    assert.ok(difference <= .01, "Main preview pixel difference: " + difference.toFixed(4));
    console.log("Design preview perceptual difference: " + (difference * 100).toFixed(2) + "%");
    await verifyVSCodeWebview(page);
    console.log("Design preview, pointer editing, undo/redo, SVG fallback and VS Code Webview passed");
  } finally {
    await page.close();
    await new Promise(resolve => server.close(resolve));
  }
}

async function verifyVSCodeWebview(page) {
  const bundle = await build({ entryPoints: ["apps/design-web/src/project-vscode.ts"], outdir: "out",
    bundle: true, format: "iife", write: false });
  await page.goto("about:blank");
  await page.setContent('<main></main><div class="project-message"><span id="project-status"></span><button id="open-config"></button></div><div class="project-config-host"></div>');
  await page.evaluate(() => {
    window.vscodeMessages = [];
    window.acquireVsCodeApi = () => ({ postMessage: message => window.vscodeMessages.push(message) });
  });
  await page.addStyleTag({ content: bundle.outputFiles.find(f => f.path.endsWith(".css")).text });
  await page.addScriptTag({ content: bundle.outputFiles.find(f => f.path.endsWith(".js")).text });
  const [config, source] = await Promise.all(["lloom.design.json", "trails.lloom"].map(file =>
    readFile("examples/design-project/" + file, "utf8")));
  await page.evaluate(({ config, source }) => window.postMessage({
    type: "project", config, sources: [["trails.lloom", source]], overlays: [],
  }), { config, source });
  await page.getByRole("button", { name: /预览 发现路线 · 桌面/ }).click();
  await page.locator(".project-device-frame[data-renderer=canvas]").waitFor();
  await page.getByRole("button", { name: "图层", exact: true }).click();
  await page.getByRole("button", { name: "打开源码", exact: true }).click();
  const messages = await page.evaluate(() => window.vscodeMessages);
  assert.ok(messages.some(message => message.type === "openSource" && message.path === "trails.lloom"));
}
