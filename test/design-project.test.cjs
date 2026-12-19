const assert = require("node:assert/strict");
const { test } = require("node:test");
const { proposePatch, readDocument, readDocuments, revision, writeDocument } = require("@lonyi/lloom-core");
const { projectSizeResolver, readDesignProject } = require("../apps/design-project.cjs");

test("inherits project sizes without materializing dimensions during edits", async () => {
  const { platforms } = readDesignProject(JSON.stringify({
    name: "Routes",
    platforms: { Mobile: { surfaces: { Phone: { preset: "mobile", height: 900, safeArea: { bottom: 22 } } } } },
  }));
  assert.deepEqual(platforms.Mobile.surfaces.Phone.safeArea, { top: 47, right: 0, bottom: 22, left: 0 });
  assert.throws(() => readDesignProject('{"name":"Routes","platforms":{"Mobile":{"surfaces":{"Phone":{"width":0,"height":20}}}}}'), /Phone 的 width/);

  const source = `@page("Route")
@viewport("Mobile/Phone")
region PhonePage { layer Main { rect shape (0, 0, 30, 40) } }
region Manual (20, 10) { layer Main {} }`;
  const options = { resolveRegionSize: projectSizeResolver(platforms) };
  const missing = { resolveRegionSize: projectSizeResolver() };
  assert.throws(() => readDocument(source, undefined, missing), /PhonePage.*Phone.*lloom.design.json/);
  assert.throws(() => readDocument(source.replace("@viewport", "@!viewport"), undefined, options), /需要 @page 和 @viewport/);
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
  const parse = Side => readDesignProject(JSON.stringify({ name: "Codex", platforms: { Codex: { surfaces: { Side } } } }));
  const { platforms } = parse(host);
  const source = `@page("Files")
@viewport("Codex/Side")
region Files { layer Main { rect background (0, 0, 100%, 100%) } }`;
  const options = { resolveRegionSize: projectSizeResolver(platforms) };
  const page = readDocument(source, "Files", options);
  assert.deepEqual([page.width, page.height], [666, 626]);
  assert.deepEqual(page.layers[0].elements[0].coords, [0, 0, 666, 626]);
  assert.match(writeDocument(page), /region Files \{/);
  assert.throws(() => readDocument(source.replace("@viewport", "@!variant"), "Files", options), /需要 @page 和 @viewport/);
  assert.throws(() => readDesignProject('{"name":"Codex","surfaces":{},"devices":{}}'), /迁移到 platforms/);
  const explicit = readDocument(source.replace("region Files", "region Files (800, 600)"), "Files", options);
  assert.deepEqual([explicit.width, explicit.height], [800, 600]);
  assert.throws(() => parse({ ...host, viewport: { ...host.viewport, y: 57 } }), /viewport 超出视窗外框/);
  assert.throws(() => parse({ ...host, viewport: { ...host.viewport, x: -1 } }), /viewport.x/);
  assert.throws(() => parse({ ...host, viewport: { ...host.viewport, width: 0 } }), /viewport.width/);
  assert.throws(() => parse({ ...host, viewport: null }), /viewport 需要非空对象/);
  assert.throws(() => parse({ ...host, background: "https://example.com/codex.svg" }), /background 需要相对 SVG 路径/);
});


test("resolves a named viewport and keeps conditional annotations independent", () => {
  const { platforms } = readDesignProject(JSON.stringify({
    name: "Message",
    platforms: { Codex: { surfaces: { Chat: { width: 600, height: 400, viewports: {
      default: { x: 200, y: 0, width: 400, height: 400 },
      actions: { x: 20, y: 300, width: 160, height: 60 },
    } } } } },
  }));
  const options = { resolveRegionSize: projectSizeResolver(platforms) };
  const source = `@page("Message") @viewport("Codex/Chat/actions")
region Actions { layer Main { rect button (0, 0, 100%, 100%) } }`;
  const panel = readDocument(source, "Actions", options);
  assert.deepEqual(panel.layers[0].elements[0].coords, [0, 0, 160, 60]);
  assert.match(writeDocument(panel), /@viewport\("Codex\/Chat\/actions"\)/);
  assert.throws(() => readDocument(source.replace("Chat/actions", "Chat"), "Actions", options), /明确指定视口/);
  const main = readDocument(source.replace("Chat/actions", "Chat/default"), "Actions", options);
  assert.deepEqual([main.width, main.height], [400, 400]);
  assert.throws(() => readDocument(source.replace("actions", "missing"), "Actions", options), /未声明视口「missing」/);
  assert.throws(() => readDocument(source.replace("Chat/actions", "Chat/a/b"), "Actions", options), /@viewport 需要/);
  assert.throws(() => readDocument(source.replace("@viewport", "@!viewport"), "Actions", options), /需要 @page 和 @viewport/);
});

test("distinguishes full, single and explicitly named viewports, including a sole default", () => {
  const frame = { width: 300, height: 200 };
  const rect = { x: 5, y: 10, width: 295, height: 190 };
  const parse = fields => readDesignProject(JSON.stringify({
    name: "Demo", platforms: { Codex: { surfaces: { Chat: { ...frame, ...fields } } } },
  }));
  const size = (fields, path) => projectSizeResolver(parse(fields).platforms)({
    annotations: [{ name: "page", argument: "A" }, { name: "viewport", argument: "Codex/" + path }],
  });
  assert.deepEqual(size({}, "Chat"), { x: 0, y: 0, ...frame });
  assert.deepEqual(size({ viewport: rect }, "Chat"), rect);
  for (const fields of [{}, { viewport: rect }])
    assert.throws(() => size(fields, "Chat/default"), /未命名视口/);
  for (const name of ["default", "工具栏 2", "width", "__proto__"]) {
    const fields = { viewports: { [name]: rect } };
    assert.deepEqual(size(fields, "Chat/" + name), rect);
    assert.throws(() => size(fields, "Chat"), /明确指定视口/);
    assert.throws(() => size(fields, "Chat/toString"), /未声明视口/);
  }
  assert.throws(() => parse({ viewport: rect, viewports: { one: rect } }), /不能同时使用/);
  assert.throws(() => parse({ viewport: { one: rect } }), /viewport.x/);
  assert.throws(() => parse({ viewports: rect }), /需要矩形对象/);
  assert.throws(() => parse({ viewports: {} }), /非空对象/);
  assert.throws(() => parse({ viewports: { "a/b": rect } }), /视口名称/);
  assert.throws(() => parse({ viewports: { one: { ...rect, x: 6 } } }), /viewports.one 超出/);
  assert.throws(() => parse({ surface: "Shared" }), /不再支持/);
  assert.throws(() => readDesignProject('{"name":"Old","windows":{}}'), /windows.*platforms/);
  assert.throws(() => readDesignProject('{"name":"Demo","platforms":{}}'), /非空 platforms/);
  assert.throws(() => readDesignProject('{"name":"Demo","platforms":{"Empty":{"surfaces":{}}}}'), /非空 surfaces/);
  assert.throws(() => readDesignProject('{"name":"Demo","platforms":{"Bad/Name":{"surfaces":{"Chat":"desktop"}}}}'), /平台名/);
  assert.throws(() => readDesignProject('{"name":"Demo","platforms":{"Bad":{"surfaces":{"Main/Chat":"desktop"}}}}'), /空间名/);
});


test("scopes equal surface names by platform and ignores ordinary device annotations", () => {
  const { platforms } = readDesignProject(JSON.stringify({
    name: "Demo",
    platforms: {
      Desktop: { surfaces: { Main: "desktop" } },
      Mobile: { surfaces: { Main: "mobile" } },
    },
  }));
  const resolve = projectSizeResolver(platforms);
  const options = { resolveRegionSize: resolve };
  const source = '@page("Demo") @viewport("Desktop/Main") region Demo { layer Main {} }';
  assert.equal(readDocument(source, "Demo", options).width, 1280);
  assert.equal(readDocument(source.replace("Desktop/Main", "Mobile/Main"), "Demo", options).width, 390);
  assert.throws(() => readDocument(source.replace("Desktop/Main", "Main"), "Demo", options), /平台名\/空间名/);
  assert.throws(() => readDocument(source.replace('@viewport("Desktop/Main")', '@device("Desktop/Main")'), "Demo", options),
    /需要 @page 和 @viewport/);
});
