const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");
const {
  check, inspect, outline, proposePatch, readDocument, readDocuments, readSourceRegions, referenceMap, resolveStateLayers, revision, writeDocument,
} = require("@lonyi/lloom-core");

const { renderPlan, stackedFrames } = require("@lonyi/lloom-renderer-svg");

const example = resolve(__dirname, "../packages/ui/docs/panel.lloom");
const source = readFileSync(example, "utf8");

test("resolves omitted sizes by declaration and keeps them implicit on save", () => {
  const design = `region A { layer Main {} }
/// A second canvas
@canvas("wide") region B "Second" { layer Main {} }
@page("Route") @device("Phone") region C (30, 40) { layer Main {} }`;
  const calls = [];
  const options = {
    id: "main",
    resolveRegionSize(region, moduleId) {
      calls.push([region.id, moduleId, region.annotations.length]);
      return { width: region.annotations[0]?.argument === "wide" ? 200 : 100, height: 50 };
    },
  };
  assert.deepEqual(readSourceRegions(design).map(r => !!r.inheritedSize), [true, true, false]);
  const docs = readDocuments(design, options);
  assert.deepEqual(calls, [["A", "main", 0], ["B", "main", 1]]);
  assert.deepEqual(docs.map(r => [r.width, r.height]), [[100, 50], [200, 50], [30, 40]]);
  const saved = writeDocument(docs[0]);
  assert.match(saved, /region A \{/);
  assert.match(saved, /region B "Second" \{/);
  assert.equal(writeDocument(readDocument(saved, undefined, options), options), saved);
  assert.throws(() => writeDocument(docs[0], { resolveRegionSize: () => undefined }), /resolveRegionSize/);
});

test("passes the defining module and only the active declaration to the size resolver", () => {
  const calls = [];
  const doc = readDocument('import { Tile } from "./tile" region Root (100,100) { layer L { Tile t (0,0,12,14) } }', undefined, {
    conditions: { device: "B" },
    resolveImport: () => ({ id: "lib/tile", source: `@!device("A") region Tile { layer First {} }
      @!device("B") region Tile { layer Second {} }` }),
    resolveRegionSize(region, moduleId) {
      calls.push([moduleId, region.id, region.annotations[0].argument]);
      return { width: 12, height: 14 };
    },
  });
  assert.deepEqual(calls, [["lib/tile", "Tile", "B"]]);
  assert.equal(doc.regions.find(region => region.id === "Tile").width, 12);
});

test("reports unresolved sizes with source locations and preserves skipped declarations", () => {
  const design = `region A (100, 50) { layer L {} }
@page("Route") @device("Phone") region B { layer L {} }`;
  assert.throws(() => readDocument(design), /第2行.*B.*resolveRegionSize/);
  for (const size of [null, {}, { width: 0, height: 1 }, { width: 2, height: -1 },
    { width: Infinity, height: 1 }, { width: 2, height: NaN }]) {
    assert.throws(() => readDocument(design, undefined, { resolveRegionSize: () => size }), /第2行.*B.*正的有限数值/);
  }
  const failure = new Error("missing viewport");
  const diagnostics = [];
  const options = {
    id: "app",
    resolveRegionSize() { throw failure; },
    onRegionSizeError(error, moduleId) { diagnostics.push({ error, moduleId }); },
  };
  const docs = readDocuments(design, options);
  assert.deepEqual(docs.map(doc => doc.id), ["A"]);
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].moduleId, "app");
  assert.equal(diagnostics[0].error.cause, failure);
  assert.match(diagnostics[0].error.message, /第2行.*B.*missing viewport/);
  assert.ok(writeDocument(docs[0], options).includes(design.split("\n")[1]));
});

test("round-trips nested regions and finds declaration sites", () => {
  // Match the serializer's LF output so source offsets can be compared across checkouts.
  const document = readDocument(source.replaceAll("\r\n", "\n"));
  assert.deepEqual(readDocument(writeDocument(document)), document);
  assert.deepEqual(referenceMap(document).references.map(item => item.target), [
    "Panel.Dashboard.header", "Panel.Dashboard.trend", "Panel.Dashboard.footer",
    "Panel.Dashboard.checks", "Panel.Dashboard.build", "Panel.Dashboard.reviews",
    "Header.Content.status", "BuildTrend.ChartDetails.labels", "Footer.Actions.cancel", "Footer.Actions.save",
    "Metric.Content.indicator", "Badge.Content.indicator",
  ]);
  assert.equal(inspect(document, "Metric").definitionReferences, 3);
  assert.deepEqual(check(document), []);
  assert.equal(outline(document, { depth: 0 }).length, 9);
});

test("inspect preserves region and layer metadata in declaration order", () => {
  const source = `/// Queue documentation
@layout("page") @layout("page") @unknown({"scope":"queue"})
region Queue (100, 100) {
  @layout("list") @layout("list") @future
  layer Tracks {}
  @layout("portal")
  portal Menu (0, 0, 20, 20) {}
  @stateHint("state") state List { Tracks }
  @eventHint("event") on submit
}`;
  const document = readDocument(source);
  assert.deepEqual(inspect(document, "Queue").description, "Queue documentation");
  assert.deepEqual(inspect(document, "Queue").annotations, [
    { name: "layout", argument: "page" },
    { name: "layout", argument: "page" },
    { name: "unknown", argument: { scope: "queue" } },
  ]);
  assert.deepEqual(inspect(document, "Queue.Tracks").annotations, [
    { name: "layout", argument: "list" },
    { name: "layout", argument: "list" },
    { name: "future" },
  ]);
  assert.deepEqual(inspect(document, "Queue.Menu").annotations, [{ name: "layout", argument: "portal" }]);
  assert.equal(inspect(readDocument("region Plain (10, 10) { layer Main {} }"), "Plain").description, undefined);
  const full = inspect(document, "Queue");
  assert.deepEqual(full.states.map(state => state.id), ["List"]);
  assert.deepEqual(full.states[0].annotations, [{ name: "stateHint", argument: "state" }]);
  assert.deepEqual(full.events[0].annotations, [{ name: "eventHint", argument: "event" }]);
});

test("renders an instance and state comparison repeatedly without a DOM", () => {
  const document = readDocument(source);
  const first = renderPlan(document, { target: "Panel.Dashboard.build" });
  assert.match(first.markup, />3m 18s</);
  assert.match(first.markup, /<circle[^>]*fill="#c8b4ff"/);
  assert.doesNotMatch(first.markup, /Approvals/);
  assert.equal(first.width, 200);

  const backgroundOnly = renderPlan(document, { state: "BackgroundOnly" });
  assert.match(backgroundOnly.markup, /fill="#2a2038"/);
  assert.doesNotMatch(backgroundOnly.markup, /stroke="#4e3d61"|Release dashboard|Approvals|Save/);
  const dashboardOnly = renderPlan(document, { state: "DashboardOnly" });
  assert.match(dashboardOnly.markup, /stroke="#4e3d61".*Release dashboard.*Build time.*Save.*Checks passed.*Latest build.*Approvals/);
  assert.doesNotMatch(dashboardOnly.markup, /fill="#2a2038"/);
  const summary = renderPlan(document, { target: "BuildTrend", state: "Summary" });
  assert.match(summary.markup, />Build time</);
  assert.doesNotMatch(summary.markup, />Last 7 days</);
  const readOnly = renderPlan(document, { target: "Footer", state: "ReadOnly" });
  assert.match(readOnly.markup, />Destination: staging</);
  assert.doesNotMatch(readOnly.markup, />Save</);
  const full = renderPlan(document, { state: "Full" });
  assert.deepEqual(full, renderPlan(document));
  assert.match(full.markup, /fill="#2a2038".*stroke="#4e3d61".*Last 7 days.*Save.*Approvals/);
  assert.equal(renderPlan(document, { states: ["Full", "DashboardOnly", "BackgroundOnly"] }).width, 1384);
  assert.deepEqual(renderPlan(document, { target: "Panel.Dashboard.build" }), first);
});

test("preserves unrelated source on local edits and rejects stale or invalid batches", async () => {
  const baseRevision = await revision(source);
  const edit = { op: "update", target: "Footer.Actions.save", dx: 5 };
  const input = { source, baseRevision, operations: [edit] };
  const proposal = await proposePatch(input);
  assert.equal(proposal.baseRevision, baseRevision);
  assert.equal(proposal.after, source.replace("Button save (542, 14", "Button save (547, 14"));
  assert.deepEqual(await proposePatch(input), proposal);
  await assert.rejects(proposePatch({ ...input, source: proposal.after }), /版本/);
  await assert.rejects(proposePatch({
    ...input, operations: [edit, { op: "remove", target: "Metric" }],
  }), /未知 Region/);
  assert.throws(() => readDocument("region Loop (10,10) { layer Main { Loop (0,0,5,5) } }"), /循环引用/);
});

test("lets the host validate SVG after applying a batch", async () => {
  const original = 'region R (20, 20) { layer L { svg art "<rect/>" } }';
  const input = {
    source: original,
    baseRevision: await revision(original),
    operations: [{ op: "svg", target: "R.L.art", before: "<rect/>", text: "<rect>" }],
  };
  await assert.rejects(proposePatch(input, svg => svg.endsWith("/>")), /SVG 无效 R.L/);
});

test("loads from ESM and runs the standalone CLI", async () => {
  const esm = await import("@lonyi/lloom-core");
  assert.equal(esm.readDocument(source).id, "Panel");
  const cli = resolve(__dirname, "../apps/cli/cli.cjs");
  const result = spawnSync(process.execPath, [cli, "render", example], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^<svg /);
  const importedExample = resolve(__dirname, "../examples/04-imports/actions.lloom");
  const withImports = spawnSync(process.execPath, [cli, "render", importedExample], { encoding: "utf8" });
  assert.equal(withImports.status, 0, withImports.stderr);
  assert.match(withImports.stdout, /^<svg /);
  const unsupported = spawnSync(process.execPath, [cli, "check", "example.txt"], { encoding: "utf8" });
  assert.equal(unsupported.status, 1);
  assert.match(unsupported.stderr, /\.lloom/);
  const invalid = spawnSync(process.execPath, [cli, "propose", example], { encoding: "utf8" });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /--operations/);
});

test("ships reusable UI and renders state layers in a common viewport", async () => {
  assert.throws(() => require("@lonyi/lloom-ui"), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
  await assert.rejects(import("@lonyi/lloom-ui"), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
  for (const [specifier, names] of [
    ["@lonyi/lloom-ui/gallery", ["mountGallery"]],
    ["@lonyi/lloom-ui/gallery-catalog", ["scanProject", "isRegionFile"]],
    ["@lonyi/lloom-ui/stage", ["createSvgImage", "mountLayerStack"]],
    ["@lonyi/lloom-ui/orbit", ["mountOrbit"]],
    ["@lonyi/lloom-ui/preview", ["buildRegionPreview", "renderComponentPreview"]],
  ]) {
    const commonjs = require(specifier);
    const esm = await import(specifier);
    for (const name of names) {
      assert.equal(typeof commonjs[name], "function");
      assert.equal(typeof esm[name], "function");
    }
  }
  const { renderComponentPreview } = await import("@lonyi/lloom-ui/preview");
  const css = readFileSync(require.resolve("@lonyi/lloom-ui/ui.css"), "utf8");
  assert.match(css, /\.lloom-layer-stack/);
  assert.doesNotMatch(css, /\.lloom-(?:editor|gallery)/);

  const document = require("@lonyi/lloom-core").readDocument(`
region Card (80, 40) {
  layer Label { text label (2, 12) "Card" }
  layer Body { rect body (0, 0, 80, 40) }
  state Complete { Label Body }
  state Shell { Body }
}`);
  const preview = renderComponentPreview(document, "Complete");
  assert.deepEqual(preview.stack.layers.map(layer => layer.name), ["Body", "Label"]);
  assert.equal(preview.stack.width, 80);
  assert.equal(preview.stack.height, 40);
  assert.match(preview.stack.layers[1].markup, /viewBox="0 0 80 40".*Card/);
  assert.doesNotMatch(preview.stack.layers[0].markup, /Card/);
  assert.equal(renderComponentPreview(document, "Shell").stack, undefined);
});

test("renders scoped tokens, translated groups, and text boxes while preserving declarations", async () => {
  const design = [
    "// Palette",
    "token Accent = #604bef",
    "token Theme = { Color: { Accent: Accent } Width: 120 Label: \"确认\" }",
    "",
    "/// 表单操作",
    '@gallery("基础组件/操作")',
    'region Button "按钮" (Theme.Width, 36) {',
    "  prop label = Theme.Label",
    "  // Content stays with the layer",
    "  layer Content {",
    "    // Background stays with the element",
    "    rect surface (0, 0, Theme.Width, 36) { fill: Theme.Color.Accent }",
    "    group caption (4, 2) {",
    "      text labelBox (0, 0, 100, 30) { content: label size: 12 lineHeight: 15 wrap: true }",
    "    }",
    "  }",
    "}",
  ].join("\n");
  const doc = readDocument(design);
  assert.equal(doc.name, "按钮");
  assert.equal(doc.description, "表单操作");
  assert.deepEqual(doc.annotations, [{ name: "gallery", argument: "基础组件/操作" }]);
  assert.equal(doc.width, 120);
  assert.match(renderPlan(doc).markup, /fill="#604bef".*translate\(4 2\).*<tspan|fill="#604bef".*translate\(4 2\).*确认/);
  const proposal = await proposePatch({
    source: design,
    baseRevision: await revision(design),
    operations: [{ op: "update", target: "Button.Content", set: { name: "动作" } }],
  });
  assert.match(proposal.after, /\/\/ Content stays with the layer\n  layer Content "动作"/);
  assert.match(proposal.after, /\/\/ Background stays with the element\n    rect surface \(0, 0, Theme.Width, 36\)/);
  assert.equal(readDocument(writeDocument(doc)).description, doc.description);
  assert.throws(() => readDocument(design.replace("Theme.Color.Accent", "Theme.Color.Other")), /未知 Token/);
  assert.throws(() => readDocument(design.replace("token Accent = #604bef", "token Accent = Theme.Color.Accent")), /循环 Token/);
});

test("resolves named imports in the declaring file and keeps dependencies out of saved source", () => {
  const modules = {
    "./tokens.lloom": "token Size = { Width: 48 }",
    "./button.lloom": [
      'import { Size } from "./tokens.lloom"',
      "region Button (Size.Width, 16) { layer Content { Dot (0, 0, 8, 8) } }",
      "region Dot (8, 8) { layer Content { circle (4, 4, 4) { fill: #604bef } } }",
    ].join("\n"),
  };
  const options = { id: "./app.lloom", resolveImport: id => modules[id] && ({ id, source: modules[id] }) };
  const design = [
    'import { Button } from "./button.lloom"',
    "region App (48, 16) { layer Content { Button (0, 0, 48, 16) } }",
    "region Dot (8, 8) { layer Empty {} }",
  ].join("\n");
  const doc = readDocument(design, undefined, options);
  assert.equal(doc.id, "App");
  assert.match(renderPlan(doc).markup, /circle[^>]*fill="#604bef"/);
  const saved = writeDocument(doc);
  assert.match(saved, /import \{ Button \} from "\.\/button\.lloom"/);
  assert.doesNotMatch(saved, /region Button|region Dot-2/);
  assert.equal(renderPlan(readDocument(saved, undefined, options)).markup, renderPlan(doc).markup);
  assert.throws(() => readDocument(design), /无法解析导入/);
});

test("round-trips arbitrary annotations without changing the file entry", async () => {
  const design = [
    "region Cover (120, 60) { layer Content {} }",
    "",
    "/// 用户首先看到的页面。",
    '@entry',
    '@vendor("retained")',
    '@gallery("业务组件/商品")',
    '@device("车载中控")',
    '@page("商城/首页")',
    '@custom',
    'region Home "首页" (390, 844) { layer Content {} }',
  ].join("\n");
  const document = readDocument(design);
  assert.equal(document.id, "Cover");
  const [, home] = document.regions;
  assert.deepEqual(home.annotations, [
    { name: "entry" },
    { name: "vendor", argument: "retained" },
    { name: "gallery", argument: "业务组件/商品" },
    { name: "device", argument: "车载中控" },
    { name: "page", argument: "商城/首页" },
    { name: "custom" },
  ]);
  assert.equal(home.description, "用户首先看到的页面。");
  const { after } = await proposePatch({
    source: design,
    baseRevision: await revision(design),
    operations: [{ op: "update", target: "Home", set: { width: 400 } }],
  });
  const updated = readDocument(after);
  assert.equal(updated.id, "Cover");
  assert.equal(updated.regions[1].width, 400);
  assert.deepEqual(updated.regions[1].annotations, home.annotations);
  assert.equal(updated.regions[1].description, home.description);
});

test("round-trips ordered annotations on Regions, Layers, Portals and States", () => {
  const object = { nested: [null, true, false, -1.25e-6, { text: '}) " // 中文' }] };
  const design = `/// Example
@meta(${JSON.stringify(object)})
region Card (10, 10) {
  // Main layer
  @flag @part("trigger")
  layer Main { rect bg (0, 0, 10, 10) }
  @part({"role":"tooltip"})
  portal Tooltip (0, 10, 10, 10) { rect bg (0, 0, 10, 10) }
  state A { Main }
  // Preview only
  @flag @custom("value")
  @args(
    ${JSON.stringify(object, null, 2)}
  )
  state B { Main Tooltip }
}`;
  const doc = readDocument(design);
  assert.deepEqual(doc.annotations, [{ name: "meta", argument: object }]);
  assert.deepEqual(doc.layers.map(layer => layer.annotations), [
    [{ name: "flag" }, { name: "part", argument: "trigger" }],
    [{ name: "part", argument: { role: "tooltip" } }],
  ]);
  assert.deepEqual(doc.states[1].annotations, [
    { name: "flag" }, { name: "custom", argument: "value" }, { name: "args", argument: object },
  ]);
  const [region] = readSourceRegions(design);
  const state = region.states[1];
  assert.deepEqual(state.annotations, doc.states[1].annotations);
  assert.equal(design.slice(...state.range), design.slice(design.indexOf('@flag @custom'), design.lastIndexOf("}") - 1));
  const saved = writeDocument(doc);
  assert.match(saved, /\/\/ Main layer\n  @flag\n  @part\("trigger"\)\n  layer Main/);
  assert.match(saved, /state A .*\n  \/\/ Preview only\n  @flag/);
  assert.deepEqual(readDocument(saved).regions, doc.regions);
  assert.equal(writeDocument(readDocument(saved)), saved);
  const plain = readDocument(`region Card (10, 10) {
    layer Main { rect bg (0, 0, 10, 10) }
    portal Tooltip (0, 10, 10, 10) { rect bg (0, 0, 10, 10) }
    state B { Main Tooltip }
  }`);
  assert.deepEqual(renderPlan(doc, { state: "B" }), renderPlan(plain, { state: "B" }));
});

test("requires strict JSON objects and restricts annotation positions", () => {
  for (const raw of ['{key:1}', '{"x":1,}', '{"x":/*comment*/2}', '{"x":1e999}', '{"x":}', '{"x":1']) {
    assert.throws(() => readDocument(`region A (10, 10) { layer L {}\n@args(${raw}) state B { L } }`),
      /第2行第\d+列：.*JSON/);
  }
  for (const value of ["[]", "null", "true", "42"]) {
    assert.throws(() => readDocument(`@meta(${value}) region A (10, 10) { layer L {} }`), /字符串/);
  }
  assert.throws(() => readDocument("region A (10, 10) { @flag prop title = \"\" layer L {} }"), /注解后需要/);
  assert.throws(() => readDocument("region A (10, 10) { layer L { @flag rect (0, 0, 10, 10) } }"), /需要标识符/);
});

test("renders selected Portals above ordinary content outside nested and scaled instances", () => {
  const design = `
region Page (160, 100) {
  layer Foreground { rect (0, 0, 160, 100) { fill: #ffffff } }
  layer Content {
    scale Card one (100, 60, 40, 25) { state: "Open" label: "First" }
    scale Card two (112, 62, 40, 25) { state: "Open" label: "Second" }
    Select closed (0, 0, 20, 20)
  }
}
region Card (20, 25) {
  prop label = ""
  layer Content {
    group anchor (3, 4) {
      scale Select slot (2, 3, 10, 10) { state: "Expanded" label: label }
    }
  }
  state Open { Content }
}
region Select (20, 20) {
  prop label = "Hidden"
  layer Trigger { rect (0, 0, 20, 20) { fill: #000000 } }
  portal Menu "菜单" (-4, 24, 40, 64) {
    text label (4, 16) label
    Tooltip tip (6, 8, 10, 10) { state: "Shown" }
  }
  state Expanded { Menu Trigger }
}
region Tooltip (10, 10) {
  layer Content {}
  portal Hint (-2, -4, 8, 4) { text (0, 3) "Nested" }
  state Shown { Content Hint }
}`;
  const document = readDocument(design);
  const full = renderPlan(document);
  assert.equal(full.hasPortals, true);
  assert.equal(full.width, 160);
  assert.equal(full.height, 113);
  assert.match(full.markup, /x="106" y="79" width="40" height="32" viewBox="0 0 40 64"/);
  assert.match(full.markup, /x="118" y="81" width="40" height="32" viewBox="0 0 40 64"/);
  assert.match(full.markup, /fill="#ffffff".*>First<.*>Second<.*>Nested<.*>Nested</);
  assert.doesNotMatch(full.markup, />Hidden</);
  const device = renderPlan(document, { viewport: "design" });
  assert.equal(device.height, 100);
  assert.match(device.markup, /viewBox="0 0 160 100"/);
  assert.equal(readDocument(writeDocument(document), "Select").layers.find(layer => layer.portal).portal[0], -4);
});

test("uses the same visible frame for state comparison including negative Portal coordinates", () => {
  const { mergeEditedVisible } = require("@lonyi/lloom-core");
  const source = `
region Select (240, 40) {
  layer Trigger { rect (0, 0, 240, 40) { fill: #ffffff } }
  portal Hint (-16, -48, 160, 40) { rect (0, 0, 160, 40) { fill: #604bef } }
  state Default { Trigger }
  state Expanded { Trigger Hint }
}`;
  const doc = readDocument(source);
  assert.equal(renderPlan(doc).height, 40);
  const full = renderPlan(doc, { state: "Expanded" });
  assert.match(full.markup, /width="256" height="88" viewBox="-16 -48 256 88"/);
  const tiles = renderPlan(doc, { states: ["Default", "Expanded"] });
  assert.equal(tiles.width, 536);
  assert.equal(tiles.markup.split('viewBox="-16 -48 256 88"').length, 3);
  const saved = writeDocument(mergeEditedVisible(doc, undefined, [doc.layers[0]]));
  assert.match(saved, /portal Hint/);
  assert.match(saved, /state Expanded \{ Trigger Hint \}/);
  assert.throws(() => readDocument(source.replace("160, 40) { rect", "0, 40) { rect")), /尺寸须为正数/);
  assert.throws(() => readDocument(source.replace("portal Hint", "portal Trigger")), /id 必须唯一/);
});

test("editor previews share their frame and preserve the origin while dragging", () => {
  const doc = readDocument(`region Page (300, 200) {
    layer Base { rect base (0, 0, 300, 200) { fill: #eeeefa } }
    portal Menu (-50, -60, 100, 60) { rect red (10, 10, 70, 40) { fill: #ff0044 } }
    portal Footer (10, 200, 300, 60) { text (10, 20) "Footer" }
    state Open { Base Menu }
    state Bottom { Base Footer }
  }`);
  const selections = ["Open", "Bottom"].map(id => resolveStateLayers(doc, id));
  const { bounds, markups } = stackedFrames(doc, selections);
  assert.deepEqual(bounds, [-50, -60, 360, 320]);
  assert.equal(markups.length, 2);
  for (const markup of markups) assert.match(markup, /^<svg [^>]*viewBox="-50 -60 360 320"/);
  assert.match(markups[0], /#ff0044/);
  assert.doesNotMatch(markups[1], /#ff0044/);
  const single = stackedFrames(doc, [selections[0]]);
  assert.deepEqual(single.bounds, [-50, -60, 350, 260]);
  const frozen = stackedFrames(doc, [selections[1]], { area: single.bounds });
  assert.match(frozen.markups[0], /^<svg [^>]*viewBox="-50 -60 350 260"/);
  assert.deepEqual(stackedFrames(doc, selections, { viewport: "design" }).bounds, [0, 0, 300, 200]);
});

test("portal-only definitions remain hidden by default and can be rendered explicitly for editing", () => {
  const doc = readDocument('region A (100, 100) { portal P (100, 0, 50, 50) { text (4, 20) "Hello" } }');
  assert.doesNotMatch(renderPlan(doc).markup, /Hello/);
  const { bounds, markups } = stackedFrames(doc, [doc.layers]);
  assert.deepEqual(bounds, [0, 0, 150, 100]);
  assert.match(markups[0], /Hello/);
});
test("selects conditional tokens across imports and preserves variants on write", () => {
  const palette = '@!theme("日") token Color = { bg: #ffffff }\n@!theme("夜") token Color = { bg: #123456 }';
  const body = "region Box (10, 10) { layer Main { rect box (0, 0, 10, 10) { fill: Color.bg } } }";
  const themed = palette + "\n" + body;
  const night = readDocument(themed, undefined, { conditions: { theme: "夜" } });
  assert.deepEqual(night.conditions, [{ name: "theme", values: ["日", "夜"], selected: "夜" }]);
  assert.equal(night.layers[0].elements[0].attrs.fill, "#123456");
  assert.equal(readDocument(writeDocument(night)).layers[0].elements[0].attrs.fill, "#ffffff");
  const imported = readDocument('import { Color } from "./colors"\n' + body, undefined, {
    conditions: { theme: "夜" }, resolveImport: () => ({ id: "colors", source: palette }),
  });
  assert.deepEqual(imported.conditions, night.conditions);
  assert.equal(imported.layers[0].elements[0].attrs.fill, "#123456");
  assert.throws(() => readDocument(palette + "\n" + themed), /重复声明/);
});

test("condition names are independent and ordinary annotations never select declarations", () => {
  const source = `@note("keep") @!scale("S") token Size = 10
@!scale("L") token Size = 30
@!device("A") region Tile (Size, 10) { layer A {} }
@!device("B") region Tile (Size, 20) { layer B {} }`;
  const selected = readDocument(source, undefined, { conditions: { scale: "L", device: "B" } });
  assert.deepEqual([selected.width, selected.height], [30, 20]);
  assert.equal(selected.regions.length, 1);
  assert.equal(selected.annotations[0].conditional, true);
  const written = writeDocument(selected);
  assert.match(written, /@note\("keep"\) @!scale/);
  const first = readDocument(written);
  assert.deepEqual([first.width, first.height], [10, 10]);
  assert.equal(readDocument(written, undefined, { conditions: { device: "B" } }).width, 10);
  assert.throws(() => readDocument(source.replaceAll("@!scale", "@scale")), /重复声明/);
});

test("conditional options must have equal names and kinds within a module", () => {
  const body = "region Box (10, 10) { layer Main {} }";
  const a = '@!x("a") token V = 1 ';
  const b = '@!x("b") token V = 2 ';
  assert.throws(() => readDocument(a + b + '@!x("a") token Extra = 1 ' + body), /声明不一致.*Extra/);
  assert.throws(() => readDocument(a + '@!x("b") region V (2, 2) { layer L {} }'), /声明不一致.*Region/);
  assert.throws(() => readDocument(a + '@!y("b") token V = 1 ' + body), /重复声明/);
  assert.throws(() => readDocument('@!x("") ' + body), /非空字符串/);
  assert.throws(() => readDocument('@!x("a") ' + a + body), /一个条件注解/);
  assert.doesNotThrow(() => readDocument(a + '@!x("b") token V = { key: 2 } ' + body));
  const imported = readDocument('import { W } from "./w" ' + a + b + body.replace("10, 10", "V, W"), undefined, {
    conditions: { x: "b" }, resolveImport: () => ({ id: "w", source: '@!x("b") token W = 3 @!x("a") token W = 4' }),
  });
  assert.deepEqual([imported.width, imported.height], [2, 3]);
});
