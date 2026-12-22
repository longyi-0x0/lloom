const { createServer } = require("node:http");
const { randomUUID } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const { join, resolve } = require("node:path");
const { indexPreviews } = require("@lonyi/lloom-preview");
const { discoverWeb } = require("./web-index.ts");
const { compile, captureBox } = require("./capture.cjs");
const { galleryHtml, frameId } = require("@lonyi/lloom-preview-runner/presentation");
const { renderPlan } = require("@lonyi/lloom-renderer-svg");

const escapeScript = text => text.replace(/<\/script/gi, "<\\/script");
async function renderFrame(row, component) {
  const { candidate, state } = row;
  const { document, size } = component;
  const box = captureBox(renderPlan(document, { ...size, state: state ?? undefined, viewport: "visible" }));
  const input = {
    export: candidate.name, address: candidate.design, stateKeys: candidate.states,
    state, size, props: document.props, constraints: row.constraints.map(item => item.id),
  };
  const [bundle, bridge] = await Promise.all([
    compile(candidate), readFile(join(__dirname, "live-frame.js"), "utf8"),
  ]);
  const style = `position:absolute;left:${-box.x}px;top:${-box.y}px;width:${size.width}px;height:${size.height}px`;
  return `<!doctype html><meta charset="utf-8"><style>body{margin:0}</style>
<style>${(bundle.css ?? "").replace(/<\/style/gi, "<\\/style")}</style>
<div id="lloom-preview-root" style="${style}"></div>
<script>window.__lloomInput=${JSON.stringify(input).replaceAll("<", "\\u003c")}</script>
<script>${escapeScript(bridge)}</script><script>${escapeScript(bundle.js)}</script>`;
}

// Serve one explicitly started, trusted implementation. Only selected frames are bundled.
async function startGallery({
  root = ".", implementation = ".", address, state, conditions, width, height, candidate, port = 0, sdk, props,
} = {}) {
  for (const n of [width, height]) if (n !== undefined && (!Number.isFinite(n) || n <= 0))
    throw new Error("Width and height must be positive.");
  const targets = [{ name: "local", roots: [resolve(implementation)] }];
  const scan = async () => {
    const index = await indexPreviews({ root: resolve(root), targets, address, state, conditions, width, height, candidate },
      implementationRoot => {
        const { declarations, diagnostics } = discoverWeb(implementationRoot);
        return { declarations: sdk ? declarations.filter(entry => entry.sdk === sdk) : declarations, diagnostics };
      });
    if (props) for (const { document } of index.components) {
      if (document) document.props = { ...document.props, ...props };
    }
    const adapters = new Set(index.implementations.map(entry => entry.sdk));
    if (adapters.size > 1) throw new Error("Start dev from one implementation directory at a time.");
    return index;
  };
  let index = await scan();
  const base = "/" + randomUUID() + "/";
  const server = createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (request.headers.host !== "127.0.0.1:" + server.address().port || request.method !== "GET" ||
        !request.url.startsWith(base)) return response.writeHead(404).end();
    try {
      const path = request.url.slice(base.length);
      if (!path) {
        index = await scan();
        const html = await galleryHtml(index, index.cases);
        response.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
        return response.writeHead(200, { "Content-Type": "text/html;charset=utf-8" }).end(html);
      }
      const id = /^frame\/([a-f0-9]{64})$/.exec(path)?.[1];
      const row = id && index.cases.find(item => frameId(item) === id);
      if (row?.mapping !== "present") return response.writeHead(404).end();
      const component = index.components.find(item => item.design === row.design);
      const html = await renderFrame(row, component);
      response.setHeader("Content-Security-Policy", "sandbox allow-scripts; frame-ancestors 'self'; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:");
      response.writeHead(200, { "Content-Type": "text/html;charset=utf-8" }).end(html);
    } catch (error) {
      response.writeHead(500, { "Content-Type": "text/plain;charset=utf-8" }).end(error.message);
    }
  });
  await new Promise((ready, reject) => server.once("error", reject).listen(port, "127.0.0.1", ready));
  const first = index.components[0];
  const hash = first ? "#" + new URLSearchParams({
    file: first.path, region: first.region, ...(state !== undefined && { state }),
  }) : "";
  return {
    url: "http://127.0.0.1:" + server.address().port + base + hash,
    close: () => new Promise(done => server.close(done)),
  };
}
module.exports = { startGallery };
