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
  assert.throws(() => readDocument(source.replace("Desktop/Main", "Desktop"), "Demo", options), /平台名\/空间名/);
  assert.throws(() => readDocument(source.replace("Desktop/Main", "Main"), "Demo", options), /空间「Main」缺少有效尺寸/);
  assert.throws(() => readDocument(source.replace('@viewport("Desktop/Main")', '@device("Desktop/Main")'), "Demo", options),
    /需要 @page 和 @viewport/);
});

test("supports a single unnamed surface and gives surfaces precedence", () => {
  const single = readDesignProject(JSON.stringify({
    name: "Single",
    platforms: { Web: { surface: { preset: "desktop", width: 900 }, flows: [
      { from: { page: "Home" }, to: { page: "Settings" }, label: "设置" },
    ] } },
  }));
  assert.deepEqual(Object.keys(single.platforms.Web.surfaces), [""]);
  assert.equal(single.platforms.Web.surfaces[""].width, 900);
  assert.deepEqual(single.platforms.Web.flows[0].from, { surface: "", page: "Home" });
  const resolve = projectSizeResolver(single.platforms);
  const options = { resolveRegionSize: resolve };
  const source = '@page("Home") @viewport("Web") region Home { layer Main {} }';
  assert.equal(readDocument(source, "Home", options).width, 900);
  assert.throws(() => readDocument(source.replace('"Web"', '"Web/default"'), "Home", options), /未命名视口/);
  assert.throws(() => readDesignProject(JSON.stringify({
    name: "Invalid endpoint",
    platforms: { Web: { surface: "desktop", flows: [
      { from: { surface: "Main", page: "Home" }, to: { page: "Settings" }, label: "设置" },
    ] } },
  })), /流程端点请省略 surface/);

  const preferred = readDesignProject(JSON.stringify({
    name: "Preferred",
    platforms: { Web: { surface: null, surfaces: { Main: "desktop" } } },
  }));
  assert.deepEqual(Object.keys(preferred.platforms.Web.surfaces), ["Main"]);
  assert.equal(preferred.platforms.Web.surfaces.Main.width, 1280);
  assert.throws(() => readDocument(source, "Home", { resolveRegionSize: projectSizeResolver(preferred.platforms) }), /使用具名空间/);
  for (const surfaces of [{}, null])
    assert.throws(() => readDesignProject(JSON.stringify({
      name: "Invalid",
      platforms: { Web: { surface: "mobile", surfaces } },
    })), /非空 surfaces/);
});

test("uses the platform path for local and named viewports in an unnamed surface", () => {
  const viewport = { x: 5, y: 10, width: 320, height: 600 };
  const { platforms } = readDesignProject(JSON.stringify({
    name: "Single",
    platforms: {
      Phone: { surface: { preset: "mobile", viewport } },
      Web: { surface: { preset: "desktop", viewports: { default: viewport } } },
    },
  }));
  const options = { resolveRegionSize: projectSizeResolver(platforms) };
  const source = '@page("Home") @viewport("Web/default") region Home { layer Main { rect body (0, 0, 100%, 100%) } }';
  const read = path => readDocument(source.replace("Web/default", path), "Home", options);
  assert.deepEqual(read("Phone").layers[0].elements[0].coords, [0, 0, 320, 600]);
  assert.deepEqual(read("Web/default").layers[0].elements[0].coords, [0, 0, 320, 600]);
  assert.match(writeDocument(read("Web/default")), /@viewport\("Web\/default"\)\s+region Home \{/);
  assert.throws(() => read("Web"), /明确指定视口/);
  assert.throws(() => read("Web/missing"), /未声明视口/);
  assert.throws(() => read("Web/Surface/default"), /使用未命名空间/);
});

function loadProjectData() {
  const { outputFiles: [bundle] } = require("esbuild").buildSync({
    entryPoints: [require.resolve("../apps/design/src/project-data.ts")],
    bundle: true, write: false, platform: "node", format: "cjs",
  });
  const compiled = { exports: {} };
  new Function("module", "exports", "require", bundle.text)(compiled, compiled.exports, require);
  return compiled.exports;
}

test("Design indexes login entries and independent Codex conversation boards", () => {
  const { globSync, readFileSync } = require("node:fs");
  const { resolve } = require("node:path");
  const cwd = resolve(__dirname, "../apps/design");
  const read = file => readFileSync(resolve(cwd, file), "utf8");
  const collect = pattern => new Map(globSync(pattern, { cwd }).map(file => [file.replaceAll("\\", "/"), read(file)]));
  const index = loadProjectData().indexProject({
    sources: collect("docs/**/*.lloom"), overlays: collect("docs/**/*.svg"),
    libraries: new Map(["gallery", "panel"].map(name => {
      const file = `packages/ui/docs/${name}.lloom`;
      return [file, read("../../" + file)];
    })),
  }, read("lloom.design.json"));
  assert.deepEqual(index.diagnostics, []);
  const login = index.boards.filter(board => board.page === "开始/登录");
  assert.deepEqual(login.map(board => [board.space, board.entry]).sort(), [["桌面端", false], ["网页端/工作台", true]]);
  assert.ok(index.boards.some(board => board.space === "桌面端" && board.page === "开始/首页" && board.entry));
  assert.equal(index.flows.get("桌面端").find(step => step.event === "skipLogin").to.page, "开始/首页");
  for (const [space, count] of [["全局入口", 6], ["文件查看器", 3], ["全屏预览", 4]]) {
    const boards = index.boards.filter(board => board.space === "Codex/" + space);
    assert.equal(boards.length, count);
    assert.equal(boards.filter(board => board.entry).length, 1);
  }
  const gallery = index.boards.find(board => board.space === "网页端/画廊");
  assert.equal(gallery.page, "工作区/画廊");
  assert.equal(gallery.document.states.length, 30);
  assert.equal(gallery.document.width, 1200);
  assert.equal(gallery.document.height, 760);
  assert.equal(index.flows.get("网页端").find(step => step.event === "returnWorkbench").to.space, "网页端/工作台");
  const editor = index.boards.filter(board => board.space === "VS Code");
  assert.ok(editor.some(board => board.page === "工作区/画布" && board.document.id === "EditorPageCanvas"));
  assert.deepEqual(index.flows.get("VS Code").map(step => [step.event, step.to.page]), [
    ["openCanvas", "工作区/画布"], ["openOverview", "工作区/全景"],
  ]);
  assert.deepEqual(index.boards.filter(board => board.space === "Codex/全局入口").map(board => board.page).sort(),
    ["插件/最近工程", "工作区/全景", "工作区/画布", "插件/流程预演", "工作区/评论", "工作区/画廊"].sort());
  const chat = "Codex/对话预览";
  const boards = index.boards.filter(board => board.space === chat);
  assert.deepEqual(boards.map(board => board.page).sort(),
    ["插件/多方案对比", "插件/工程引用", "插件/独立试稿", "插件/组合预览"].sort());
  assert.deepEqual(boards.filter(board => board.entry).map(board => board.page), ["插件/多方案对比"]);
  for (const board of boards) {
    assert.deepEqual(board.viewport, { x: 48, y: 156, width: 712, height: 404 });
  }
  assert.deepEqual(index.flows.get("Codex").map(step => [step.from.page, step.to.page]), [
    ["插件/工程引用", "插件/多方案对比"], ["插件/多方案对比", "插件/工程引用"],
    ["工作区/评论", "工作区/画布"], ["工作区/评论", "工作区/全景"],
    ["工作区/全景", "工作区/画布"], ["工作区/全景", "工作区/画廊"],
    ["工作区/画布", "工作区/全景"], ["工作区/画布", "工作区/画廊"],
    ["工作区/画廊", "工作区/全景"], ["工作区/画廊", "工作区/画布"],
    ["工作区/评论", "工作区/画廊"],
  ]);
});

test("project choices span entries, while selectors describe imports even in hidden states", () => {
  const { indexProject, projectConditions } = loadProjectData();
  const config = JSON.stringify({ name: "Demo", platforms: { Desktop: { surface: "desktop" } } });
  const files = { overlays: new Map(), sources: new Map([
    ["palette.lloom", '@!accent("A") token W = 10 @!accent("B") token W = 20'],
    ["pages.lloom", `import { W } from "./palette.lloom"
      @page("First") region First (50,50) {
        layer Base {} layer Extra { rect (0,0,W,10) }
        default state Closed { Base } state Open { Base Extra }
      }
      @page("Second") region Second (50,50) { layer Base {} }`],
    ["other.lloom", `@!accent("C") token Size = 30 @!accent("B") token Size = 40
      @page("Other") region Other (50,50) { layer Base { rect (0,0,Size,10) } }`],
    ["plain.lloom", '@page("Plain") region Plain (50,50) { layer Base {} }'],
  ]) };
  const initial = indexProject(files, config);
  assert.deepEqual(initial.diagnostics, []);
  const group = projectConditions(initial.boards).get("accent");
  assert.deepEqual([...group.paths], ["pages.lloom", "other.lloom"]);
  assert.deepEqual([...group.values], ["A", "B", "C"]);
  assert.deepEqual(initial.boards.map(b => b.document.conditions?.[0].selected), ["A", "A", "C", undefined]);
  const selected = indexProject(files, config, { accent: "B" });
  assert.deepEqual(selected.diagnostics, []);
  assert.equal(selected.boards[0].document.layers[1].elements[0].coords[2], 20);
  assert.equal(selected.boards[2].document.layers[0].elements[0].coords[2], 40);
  assert.equal(selected.sizes.get("pages.lloom").conditions.accent, "B");
  const fallback = indexProject(files, config, { accent: "C" });
  assert.equal(fallback.boards[0].document.layers[1].elements[0].coords[2], 10);
});
