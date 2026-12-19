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
  assert.throws(() => readDocument(source.replace("@device", "@!device"), undefined, options), /需要 @page 和 @viewport/);
  assert.throws(() => readDocument('region NotAPage { layer Main {} }', undefined, options), /需要 @page 和 @viewport/);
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
  const parse = Side => readDesignProject(JSON.stringify({ name: "Codex", windows: { Side } }));
  const { windows } = parse(host);
  const source = `@page("Files")
@viewport("Side")
region Files { layer Main { rect background (0, 0, 100%, 100%) } }`;
  const options = { resolveRegionSize: projectSizeResolver(windows) };
  const page = readDocument(source, "Files", options);
  assert.deepEqual([page.width, page.height], [666, 626]);
  assert.deepEqual(page.layers[0].elements[0].coords, [0, 0, 666, 626]);
  assert.match(writeDocument(page), /region Files \{/);
  assert.throws(() => readDocument(source.replace("@viewport", "@!variant"), "Files", options), /需要 @page 和 @viewport/);
  assert.throws(() => readDesignProject('{"name":"Codex","windows":{},"devices":{}}'), /只能使用 windows 或旧版 devices/);
  const explicit = readDocument(source.replace("region Files", "region Files (800, 600)"), "Files", options);
  assert.deepEqual([explicit.width, explicit.height], [800, 600]);
  assert.throws(() => parse({ ...host, viewport: { ...host.viewport, y: 57 } }), /viewport 超出视窗外框/);
  assert.throws(() => parse({ ...host, viewport: { ...host.viewport, x: -1 } }), /viewport.x/);
  assert.throws(() => parse({ ...host, viewport: { ...host.viewport, width: 0 } }), /viewport.width/);
  assert.throws(() => parse({ ...host, viewport: null }), /viewport 需要非空对象/);
  assert.throws(() => parse({ ...host, background: "https://example.com/codex.svg" }), /background 需要相对 SVG 路径/);
});


test("resolves a named viewport and keeps conditional annotations independent", () => {
  const { windows } = readDesignProject(JSON.stringify({
    name: "Message",
    windows: { Chat: { width: 600, height: 400, viewport: {
      default: { x: 200, y: 0, width: 400, height: 400 },
      actions: { x: 20, y: 300, width: 160, height: 60 },
    } } },
  }));
  const options = { resolveRegionSize: projectSizeResolver(windows) };
  const source = `@page("Message") @viewport("Chat/actions")
region Actions { layer Main { rect button (0, 0, 100%, 100%) } }`;
  const panel = readDocument(source, "Actions", options);
  assert.deepEqual(panel.layers[0].elements[0].coords, [0, 0, 160, 60]);
  assert.match(writeDocument(panel), /@viewport\("Chat\/actions"\)/);
  const main = readDocument(source.replace("Chat/actions", "Chat"), "Actions", options);
  assert.deepEqual([main.width, main.height], [400, 400]);
  assert.throws(() => readDocument(source.replace("actions", "missing"), "Actions", options), /未声明内容区「missing」/);
  assert.throws(() => readDocument(source.replace("Chat/actions", "Chat/a/b"), "Actions", options), /@viewport 需要/);
  assert.throws(() => readDocument(source.replace("@viewport", "@!viewport"), "Actions", options), /需要 @page 和 @viewport/);
});
