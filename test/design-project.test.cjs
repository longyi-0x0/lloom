const assert = require("node:assert/strict");
const { test } = require("node:test");
const { proposePatch, readDocument, readDocuments, revision, writeDocument } = require("@lonyi/lloom-core");
const { projectSizeResolver, readDesignProject } = require("../apps/design-project.cjs");

test("inherits project sizes without materializing dimensions during edits", async () => {
  const { devices } = readDesignProject(JSON.stringify({
    name: "Routes",
    devices: { Phone: { preset: "mobile", height: 900, safeArea: { bottom: 22 } } },
  }));
  assert.deepEqual(devices.Phone.safeArea, { top: 47, right: 0, bottom: 22, left: 0 });
  assert.throws(() => readDesignProject('{"name":"Routes","devices":{"Phone":{"width":0,"height":20}}}'), /Phone 的 width/);

  const source = `@page("Route")
@device("Phone")
region PhonePage { layer Main { rect shape (0, 0, 30, 40) } }
region Manual (20, 10) { layer Main {} }`;
  const options = { resolveRegionSize: projectSizeResolver(devices) };
  const missing = { resolveRegionSize: projectSizeResolver() };
  assert.throws(() => readDocument(source, undefined, missing), /PhonePage.*Phone.*lloom.design.json/);
  assert.throws(() => readDocument(source.replace("@device", "@!device"), undefined, options), /需要 @page 和 @device/);
  assert.throws(() => readDocument('region NotAPage { layer Main {} }', undefined, options), /需要 @page 和 @device/);
  const diagnostics = [];
  assert.deepEqual(readDocuments(source, { ...missing, onRegionSizeError: error => diagnostics.push(error) }).map(doc => doc.id), ["Manual"]);
  assert.equal(diagnostics.length, 1);

  const page = readDocument(source, "PhonePage", options);
  assert.deepEqual([page.width, page.height], [390, 900]);
  assert.match(writeDocument(page), /region PhonePage \{/);
  const result = await proposePatch({
    source, baseRevision: await revision(source),
    operations: [{ op: "update", target: "PhonePage.Main.shape", dx: 2 }],
  }, undefined, options);
  assert.match(result.after, /region PhonePage \{/);
  assert.equal(readDocument(result.after, "PhonePage", options).layers[0].elements[0].coords[0], 2);
});

test("uses device content dimensions in local coordinates and validates the host bounds", () => {
  const host = {
    width: 1180, height: 682, background: "./devices/codex.svg",
    viewport: { x: 300, y: 56, width: 666, height: 626 },
  };
  const parse = Side => readDesignProject(JSON.stringify({ name: "Codex", devices: { Side } }));
  const { devices } = parse(host);
  const source = `@page("Files")
@device("Side")
region Files { layer Main { rect background (0, 0, 100%, 100%) } }`;
  const options = { resolveRegionSize: projectSizeResolver(devices) };
  const page = readDocument(source, "Files", options);
  assert.deepEqual([page.width, page.height], [666, 626]);
  assert.deepEqual(page.layers[0].elements[0].coords, [0, 0, 666, 626]);
  assert.match(writeDocument(page), /region Files \{/);
  const explicit = readDocument(source.replace("region Files", "region Files (800, 600)"), "Files", options);
  assert.deepEqual([explicit.width, explicit.height], [800, 600]);
  assert.throws(() => parse({ ...host, viewport: { ...host.viewport, y: 57 } }), /viewport 超出设备外框/);
  assert.throws(() => parse({ ...host, viewport: { ...host.viewport, x: -1 } }), /viewport.x/);
  assert.throws(() => parse({ ...host, viewport: { ...host.viewport, width: 0 } }), /viewport.width/);
  assert.throws(() => parse({ ...host, viewport: null }), /viewport 需要对象/);
  assert.throws(() => parse({ ...host, background: "https://example.com/codex.svg" }), /background 需要相对 SVG 路径/);
});
