const assert = require("node:assert/strict");
const { test } = require("node:test");
const { check, inspect, outline, readDocument, writeDocument, proposePatch, revision } = require("@lonyi/lloom-core");
const { compileScene } = require("@lonyi/lloom-scene");
const { renderPlan } = require("@lonyi/lloom-renderer-svg");

const card = `
region Card (360, 200) {
  prop name = "card"
  slot Content
  slot Actions = Action
  layer Body { Content body (16, 16, toEnd(16), toEnd(64)) }
  layer Footer { Actions actions (16, end(16), toEnd(16), 40) }
  state Quiet { Body }
}
region Action (328, 40) {
  prop label = "follow"
  layer L { text title (0, 20) label }
  state Active { L }
}`;
const page = fill => `region Page (360, 200) {
  prop name = "caller"
  layer L { Card profile (0, 0, 100%, 100%) { ${fill} } }
}${card}`;

test("slot scope, placement, defaults, explicit empty and state selection", () => {
  const doc = readDocument(page("Content { text t (50%, end(8)) name }"));
  const svg = renderPlan(doc).markup;
  assert.match(svg, /x="164" y="112"[^>]*>caller/);
  assert.match(svg, />follow</);
  assert.match(renderPlan(doc, { width: 460, height: 220 }).markup, /x="214" y="132"/);
  assert.deepEqual(check(doc), []);
  assert.doesNotThrow(() => outline(doc, { depth: 4 }));
  assert.equal(inspect(doc, "Card.Body.body").slot, true);
  assert.deepEqual(inspect(doc, "Card").slots, { Content: null, Actions: "Action" });
  assert.deepEqual(inspect(doc, "Page.L.profile").fills, { Content: { elements: 1 } });
  assert.doesNotMatch(renderPlan(readDocument(page("Actions {}"))).markup, /follow/);
  assert.doesNotMatch(renderPlan(readDocument(page('state: "Quiet"'))).markup, /follow/);
  const named = readDocument(page('Content: Action { label: name state: "Active" } Actions {}'));
  assert.match(renderPlan(named).markup, />caller</);
  assert.equal(renderPlan(readDocument(writeDocument(named))).markup, renderPlan(named).markup);
});

test("independent placements use the same source and different local frames", () => {
  const doc = readDocument(`region Page (300, 100) {
    layer L { Pair pair (0, 0, 300, 100) { Body { rect r (end(2), 0, 50%, 100%) } } }
  }
  region Pair (300, 100) {
    slot Body
    layer L { Body a (0, 0, 100, 100) Body b (100, 0, 200, 80) }
  }`);
  const placements = compileScene(doc).children[0].children[0].children[0].children;
  const [a, b] = placements.map(p => p.children[0].children[0]);
  assert.deepEqual(a.bounds, [48, 0, 50, 100]);
  assert.deepEqual(b.bounds, [98, 0, 100, 80]);
  assert.notEqual(a.id, b.id);
  assert.equal(a.source, b.source);
  assert.equal(a.source, "Page.L.pair.Body.r");
  assert.match(writeDocument(doc), /end\(2\), 0, 50%, 100%/);
});

test("imported fills use actual dimensions, report size limits and keep original names", () => {
  const source = 'import { Profile } from "./profile.lloom"\n' + page("Content: Profile");
  const options = { resolveImport: () => ({ id: "profile", source: `
    region Profile (328, 168) { minSize (_, 150) layer L { rect r (0, 0, 100%, 100%) } }` }) };
  const doc = readDocument(source, undefined, options);
  assert.match(renderPlan(doc).markup, /<rect[^>]*width="328" height="120"/);
  assert.ok(check(doc).some(p => p.warning.includes("minSize")));
  assert.match(writeDocument(doc), /Content: Profile/);
});

test("slot declarations, inline coordinates and Token references survive patching", async () => {
  const source = 'token Gap = 8\n' + page("Content { rect inner (Gap, 0, toEnd(Gap), 100%) }");
  const { after } = await proposePatch({ source, baseRevision: await revision(source), operations: [
    { op: "update", target: "Card.Body.body", dx: 2 },
  ] });
  assert.match(after, /slot Actions = Action/);
  assert.match(after, /Gap, 0, toEnd\(Gap\), 100%/);
  const replaced = await proposePatch({ source, baseRevision: await revision(source), operations: [
    { op: "replace", target: "Page.L.profile", source: "Card profile (0, 0, 360, 200) { Content: Action }" },
  ] });
  assert.match(replaced.after, /Content: Action/);
});

test("slot diagnostics include duplicate, unknown, invalid and cyclic fills", () => {
  for (const [fill, error] of [
    ["Content {} Content: Action", /重复/], ["Other {}", /未知插槽/],
    ["Content: Missing", /未知 Region/], ["Content: Action { label2: 1 }", /未知参数/],
    ['Content: Action { state: "None" }', /未知子状态/], ["Content: Page", /循环引用/],
    ["Content { rect a (0, 0, 1, 2) rect a (0, 0, 1, 2) }", /唯一/],
    ["Content { rect a (0, 0, toEnd(400), 10) }", /尺寸/],
  ]) assert.throws(() => readDocument(page(fill)), error);
  assert.throws(() => readDocument(card.replace("slot Content", "slot Content slot Content")), /插槽/);
  assert.throws(() => readDocument(card.replace("= Action", "= Card")), /循环引用/);
});

test("nested named fills preserve caller scope and local slots shadow Region names", () => {
  const source = page(`Content: Frame {
    Inner { text t (0, 20) name }
  }`) + `
    region Frame (100, 100) {
      slot Inner
      layer Main { Inner inner (0, 0, 100%, 100%) }
    }
    region Inner (80, 40) { layer Other { text wrong (0, 20) "shadowed" } }`;
  const doc = readDocument(source);
  const svg = renderPlan(readDocument(writeDocument(doc))).markup;
  assert.match(svg, />caller</);
  assert.doesNotMatch(svg, /shadowed/);
  assert.ok(check(doc).some(p => p.warning.includes("遮蔽")));
});

test("event targets traverse only caller-owned named content and survive a rename", async () => {
  const source = page('Content { rect @"dot.id" (0, 0, 20, 20) }')
    .replace("}\nregion Card", '  on click L.profile.Content."dot.id" -> select\n}\nregion Card');
  const doc = readDocument(source);
  assert.equal(readDocument(writeDocument(doc)).events[0].target, "L.profile.Content.dot%2Eid");
  const { after } = await proposePatch({ source, baseRevision: await revision(source), operations: [
    { op: "update", target: "Page.L.profile", set: { id: "renamed" } },
  ] });
  assert.match(after, /on click L\.renamed\.Content\."dot.id"/);
  for (const path of ["Content", "Content.missing", "Actions.L.title", "body.title"]) {
    assert.throws(() => readDocument(source.replace('Content."dot.id"', path)), /未知事件目标/);
  }
  assert.throws(() => readDocument(source.replace('Content { rect @"dot.id" (0, 0, 20, 20) }',
    'Content: Action').replace('Content."dot.id"', "Content.L.title")), /未知事件目标/);
});
