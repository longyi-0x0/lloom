const { mkdir, mkdtemp, rename, rm, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { compileScene, createSceneIndex, unionBounds } = require("@lonyi/lloom-scene");
const { renderPlan } = require("@lonyi/lloom-renderer-svg");
const { compile, capture, startBrowser, withinTimeout } = require("./capture.cjs");
const message = error => error instanceof Error ? error.message : String(error);

function focusInstance(document, opts, id, selector) {
  const scene = compileScene(document, opts);
  const index = createSceneIndex(scene);
  const instance = index.findById(id);
  const frame = index.getWorldBounds(id);
  const visible = index.getVisibleBounds(id);
  if (instance?.type !== "instance" || !frame || !visible || !visible[2] || !visible[3])
    throw new Error("No visible design instance at " + id + " in the selected state.");
  const portals = scene.portals.filter(portal => portal.ownerId === id || portal.ownerId.startsWith(id + "."));
  const crop = portals.reduce((area, portal) => unionBounds(area, portal.frame), visible);
  return { id, selector, frame, crop, region: instance.region, state: instance.state };
}

async function packPreviews(index, settings) {
  const { previewDistribution } = require("./web-index.ts");
  const directory = join(settings.targets[0].roots[0], previewDistribution);
  const destination = join(directory, "index.json");
  const diagnostics = [...index.diagnostics];
  const entries = [];
  const compiled = new Map();
  if (!index.implementations.length)
    diagnostics.push({ file: settings.root, code: "no-previews", message: "No Preview exports in the selected target." });
  for (const candidate of index.implementations) {
    try {
      const key = JSON.stringify([candidate.file, candidate.sdk]);
      if (!compiled.has(key)) compiled.set(key, withinTimeout(compile(candidate), settings.timeout, "Preview build"));
      const bundle = await compiled.get(key);
      const { module, name, line, sdk, design, states } = candidate;
      entries.push({ module, name, line, sdk, design, states, revision: bundle.revision, css: Boolean(bundle.css) });
    } catch (error) {
      diagnostics.push({ file: candidate.file, export: candidate.name, code: "preview-build-error", message: message(error) });
    }
  }
  if (diagnostics.length) return { passed: false, diagnostics, entries };
  await mkdir(directory, { recursive: true });
  const temporary = await mkdtemp(join(directory, ".build-"));
  try {
    const assets = new Map();
    for (const task of compiled.values()) {
      const bundle = await task;
      assets.set(bundle.revision + ".js", bundle.js);
      if (bundle.css) assets.set(bundle.revision + ".css", bundle.css);
    }
    for (const [name, contents] of assets) {
      await writeFile(join(temporary, name), contents);
      await rename(join(temporary, name), join(directory, name));
    }
    const manifest = join(temporary, "index.json");
    await writeFile(manifest, JSON.stringify({ schemaVersion: 1, entries }, null, 2) + "\n");
    await rename(manifest, destination);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
  return { passed: true, diagnostics, entries, index: destination };
}

function createWebSession(settings) {
  const bundles = new Map();
  let browser;
  async function captureWeb(component, row) {
    const { candidate } = row;
    const opts = { ...component.size, state: row.state ?? undefined, viewport: "visible" };
    const svg = renderPlan(component.document, opts);
    const focus = settings.instance && focusInstance(component.document, opts, settings.instance, settings.selector);
    const key = JSON.stringify([candidate.file, candidate.root, candidate.sdk, candidate.bundle?.revision]);
    if (!bundles.has(key)) bundles.set(key, compile(candidate));
    const bundle = await withinTimeout(bundles.get(key), settings.timeout, "Preview build");
    browser ??= await startBrowser();
    const evidence = await capture(browser, bundle, {
      export: candidate.name, address: candidate.design, stateKeys: candidate.states, state: row.state, size: component.size,
      props: component.document.props, focus, constraints: row.constraints.map(item => item.id),
    }, svg, settings);
    return { ...evidence, revision: bundle.revision,
      environment: { ...evidence.environment, browser: browser.version(), platform: process.platform } };
  }
  return { read: captureWeb, close: () => browser?.close() };
}

module.exports = { createWebSession, packPreviews };
