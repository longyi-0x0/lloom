const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const {
  inspect, layoutRegion, locate, part, proposePatch, query, read, readDocument, readDocuments,
  readSourceRegions, resolveEvents, revision, writeDocument,
} = require("@lonyi/lloom-core");
const { renderPlan } = require("@lonyi/lloom-renderer-svg");

const controls = `region Player (160, 60) {
  layer Content {
    group row (10, 10) {
      circle control (20, 20, 16)
      text label (50, 24) "Play"
    }
  }
  portal Menu (0, 60, 160, 40) { rect cancel (0, 0, 160, 40) }
  state Playing { Content }
  state Paused { Content Menu }
  state Overlay { Menu }
`;
const definitions = `  on click
  on long-press -> menu
  on pointerEnter Content.row
  on click Content.row.control
  // Host-specific metadata
  @setState("Paused") @hint({"items":[true,2,null]})
  on click Content.row.control in Playing->pause
  on click Menu.cancel -> close
  on press in Paused -> resume
`;
const source = controls + definitions + "}";
const names = (doc, state) => resolveEvents(doc, state).map(binding => binding.name);

test("resolves native, custom and state-specific bindings without performing actions", async () => {
  const doc = readDocument(source);
  const { resolveEvents: fromESM } = await import("@lonyi/lloom-core");
  assert.deepEqual(fromESM(doc, "Playing"), resolveEvents(doc, "Playing"));
  const base = ["click", "menu", "Content.row.pointerEnter"];
  assert.deepEqual(names(doc), [...base, "Content.row.control.click"]);
  assert.deepEqual(names(doc, "Playing"), [...base, "pause"]);
  assert.deepEqual(names(doc, "Paused"), [...base, "Content.row.control.click", "close", "resume"]);
  assert.deepEqual(names(doc, "Overlay"), ["click", "menu", "close"]);
  assert.throws(() => resolveEvents(doc, "Missing"), /未知状态/);
  assert.deepEqual(resolveEvents(doc, "Playing").at(-1), {
    type: "click", target: "Content.row.control", state: "Playing", alias: "pause", name: "pause",
    annotations: [{ name: "setState", argument: "Paused" }, { name: "hint", argument: { items: [true, 2, null] } }],
  });
  const reverse = readDocument(controls + "on click in Playing -> specific on click -> fallback }");
  assert.deepEqual(names(reverse, "Playing"), ["specific"]);
  assert.deepEqual(names(reverse), ["fallback"]);
  const plain = readDocument(controls + "}");
  assert.deepEqual(resolveEvents(plain), []);
  for (const state of [undefined, "Playing", "Paused", "Overlay"]) {
    assert.deepEqual(renderPlan(doc, { state }), renderPlan(plain, { state }));
  }
  assert.deepEqual(resolveEvents(layoutRegion(doc, 320, 80), "Playing"), resolveEvents(doc, "Playing"));
});

test("indexes event source ranges and preserves comments, aliases and opaque annotations", () => {
  const doc = readDocument(source);
  const [region] = readSourceRegions(source);
  const event = region.events[4];
  assert.equal(source.slice(...event.range), '@setState("Paused") @hint({"items":[true,2,null]})\n  on click Content.row.control in Playing->pause');
  assert.deepEqual(region.events.map(({range, ...binding}) => binding), doc.events);
  assert.deepEqual(inspect(doc, "Player").events, doc.events);
  const saved = writeDocument(doc);
  assert.match(saved, /\/\/ Host-specific metadata\n  @setState/);
  assert.deepEqual(readDocument(saved).events, doc.events);
  assert.equal(writeDocument(readDocument(saved)), saved);
  assert.doesNotMatch(read(doc, { target: "Player.Content" }).source, /on click/);
  const opaque = readDocument(controls + '@setState("NoSuchState") @other on tap }');
  assert.equal(resolveEvents(opaque)[0].annotations[0].argument, "NoSuchState");
});

test("supports escaped paths, keyword IDs, hyphens and arrows without surrounding spaces", () => {
  const doc = readDocument(`region A (20,20) {
    on click in."row.1".next-track->play-next
    on click on.按钮
    on "some.event" -> "named event"
    layer in { group @"row.1" (0,0) { rect next-track (0,0,10,10) } }
    layer on { rect 按钮 (0,0,10,10) }
  }`);
  assert.equal(doc.events[0].target, "in.row%2E1.next-track");
  assert.deepEqual(names(doc), ["play-next", "on." + part("按钮") + ".click", "named event"]);
  const target = "A." + doc.events[0].target;
  assert.equal(locate(doc, target).e.id, "next-track");
  assert.equal(inspect(doc, "A.on.按钮").target, "A.on." + part("按钮"));
  assert.equal(query(doc, { target: "A.in.row%2e1.next-track" })[0].target, target);
  assert.equal(query(doc, { target })[0].target, target);
  assert.equal(inspect(doc, target).target, target);
  assert.deepEqual(readDocument(writeDocument(doc)).events, doc.events);
});

test("keeps instance events local to their declaring modules and active alternatives", () => {
  const imported = 'region Button (20,20) { layer L {rect face (0,0,20,20)} on click -> press }';
  const main = `import { Button } from "./button.lloom"
    @!mode("one") region App (40,20) { layer L { Button ok (0,0,20,20) } on press L.ok -> submit }
    @!mode("two") region App (40,20) { layer L { Button no (0,0,20,20) } on press L.no -> cancel }`;
  const options = { resolveImport: () => ({ id: "button", source: imported }) };
  const [doc] = readDocuments(main, options);
  assert.deepEqual(names(doc), ["submit"]);
  assert.deepEqual(names(doc.regions[1]), ["press"]);
  const saved = writeDocument(doc);
  assert.doesNotMatch(saved, /region Button/);
  assert.deepEqual(names(readDocument(saved, undefined, { ...options, conditions: { mode: "two" } })), ["cancel"]);
  assert.throws(() => readDocument(main.replace("L.ok", "L.ok.L.face"), undefined, options), /未知事件目标/);
});

test("diagnoses malformed bindings, unknown targets, states and duplicates", () => {
  for (const [declaration, error] of [
    ["on", /标识符/], ["on click Content.row ->", /标识符/], ["on click in", /标识符/],
    ["on click Content.@0", /标识符/], ["on click Content.row.", /标识符/],
    ["on click Missing.row", /未知事件目标/], ["on click Content.row.missing", /未知事件目标/],
    ["on click Content.row.label.x", /未知事件目标/], ["on click Content.row in Unknown", /未知状态/],
    ["on click on click -> twice", /重复事件绑定/],
    ["on tap Content.row in Playing on tap Content.row in Playing -> twice", /重复事件绑定/],
    ['@!theme("dark") on click', /标识符/], ["on click { emit change }", /需要/],
  ]) assert.throws(() => readDocument(controls + declaration + " }"), error, declaration);
});

test("renaming and moving groups updates only matching event targets, keeping aliases and metadata", async () => {
  async function patch(text, ...operations) {
    return (await proposePatch({ source: text, baseRevision: await revision(text), operations })).after;
  }
  const annotated = source.replace("on pointerEnter Content.row", 'on pointerEnter "Content" /* keep */ . row');
  const edited = await patch(annotated,
    { op: "update", target: "Player.Content.row", set: { id: "panel" } },
    { op: "update", target: "Player.Content.panel.control", set: { id: "play.now" } });
  assert.ok(edited.includes('on pointerEnter "Content" /* keep */ . panel'));
  assert.match(edited, /on click Content.panel\."play.now" in Playing->pause/);
  assert.ok(edited.includes('@setState("Paused") @hint({"items":[true,2,null]})'));
  assert.deepEqual(names(readDocument(edited)), ["click", "menu", "Content.panel.pointerEnter", "Content.panel.play%2Enow.click"]);
  const moved = await patch(edited,
    { op: "insert", target: "Player.Menu", source: "rect test (0,0,12,12)" },
    { op: "move", target: "Player.Content.panel", to: "Player.Menu" });
  assert.equal(readDocument(moved).events[4].target, "Menu.panel.play%2Enow");
  assert.deepEqual(names(readDocument(moved)), ["click", "menu"]);
  await assert.rejects(patch(source, { op: "remove", target: "Player.Content.row.control" }), /未知事件目标/);
  await assert.rejects(patch(source, { op: "state", target: "Player", id: "Playing", layers: null }), /未知状态/);
});

test("the example binds a child event and maps the same control by state", () => {
  const text = readFileSync(resolve(__dirname, "../examples/09-events.lloom"), "utf8");
  const [player, button] = readDocuments(text);
  assert.deepEqual(names(button), ["press"]);
  assert.deepEqual(names(player, "Playing"), ["pause", "Content.title.click"]);
  assert.deepEqual(names(player, "Paused"), ["play", "Content.title.click"]);
});

test("default state is shared by rendering, events and nested instances", async () => {
  const { compileScene, planScene } = await import("@lonyi/lloom-scene");
  const text = controls + `  @marker
  default state Start { Content Menu }
  on click Menu.cancel in Start -> close
  on click in Playing -> pause
}
region Host (340, 200) {
  layer L {
    Player one (0, 0, 160, 60)
    Player two (180, 0, 160, 60) { state: "Playing" }
  }
}`;
  const [doc, host] = readDocuments(text);
  const state = readSourceRegions(text)[0].states.find(state => state.default);
  assert.equal(text.slice(...state.range), "@marker\n  default state Start { Content Menu }");
  assert.deepEqual(names(doc), ["close"]);
  assert.deepEqual(names(doc, "Playing"), ["pause"]);
  assert.equal(planScene(doc).scene.state, "Start");
  assert.equal(planScene(doc).scene.portals.length, 1);
  assert.equal(planScene(doc, { state: "Playing" }).scene.portals.length, 0);
  assert.deepEqual(renderPlan(doc), renderPlan(doc, { state: "Start" }));
  const scene = compileScene(host);
  assert.deepEqual(scene.children[0].children.map(instance => instance.state), ["Start", "Playing"]);
  assert.equal(scene.portals[0].ownerId, "Host.L.one");
  const patch = await proposePatch({
    source: text, baseRevision: await revision(text),
    operations: [{ op: "state", target: "Player", id: "Start", name: "Initial", layers: ["Content"] }],
  });
  assert.match(patch.after, /@marker\n  default state Start "Initial" \{ Content \}/);
  assert.throws(() => readDocument(text.replace("state Playing", "default state Playing")), /一个 default state/);
  const named = readDocument(controls + "state default { Menu } on click in default }");
  assert.deepEqual(names(named), []);
  assert.deepEqual(names(named, "default"), ["click"]);
});
