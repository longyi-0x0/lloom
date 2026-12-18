const test = require("node:test");
const assert = require("node:assert/strict");
const { readDocument } = require("@lonyi/lloom-core");
const { compileScene, planScene } = require("@lonyi/lloom-scene");
const { renderScene, renderPlan } = require("@lonyi/lloom-renderer-svg");

test("scene keeps definition addresses and lifts nested portals in world coordinates", () => {
  const doc = readDocument(`
    region Page (100, 60) {
      layer Main {
        group offset (3, 4) {
          scale Menu first (5, 6, 40, 30) { state: "Open" }
          Menu second (50, 5, 40, 30) {}
        }
      }
    }
    region Menu (20, 10) {
      layer Base { rect bg (0, 0, 100%, 100%) {} }
      portal Pop (2, 12, 40, 20) { Hint child (1, 2, 10, 10) { state: "Show" } }
      state Open { Base Pop }
    }
    region Hint (10, 10) {
      layer Base {}
      portal Tip (-10, 5, 20, 10) { circle dot (5, 5, 2) {} }
      state Show { Base Tip }
    }`);
  const scene = compileScene(doc);
  const [first, second] = scene.children[0].children[0].children;
  assert.deepEqual(first.clip, [0, 0, 20, 10]);
  assert.deepEqual(second.clip, [0, 0, 40, 30]);
  const bg = node => node.children[0].children[0];
  assert.equal(bg(first).source, "Menu.Base.bg");
  assert.equal(bg(second).source, bg(first).source);
  assert.notEqual(bg(first).id, bg(second).id);
  assert.deepEqual(bg(second).bounds, [0, 0, 40, 30]);
  const [pop, tip] = scene.portals;
  assert.equal(pop.ownerId, first.id);
  assert.equal(tip.ownerId, pop.children[0].id);
  assert.equal(tip.children[0].source, "Hint.Tip.dot");
  assert.deepEqual(pop.frame, [12, 46, 80, 60]);
  assert.deepEqual(tip.frame, [-6, 67, 40, 30]);
  assert.deepEqual(scene.bounds, [-6, 0, 106, 106]);
  assert.equal(renderScene(JSON.parse(JSON.stringify(scene))), renderPlan(doc).markup);
});

test("scene snapshots resolve props, text lines, connectors and state without mutating Core", () => {
  const doc = readDocument(`
    region App (100, 60) {
      prop copy = "中国城市"
      layer Main {
        rect a (0, 0, 10, 10) {}
        rect b (end(20), 0, 10, 10) {}
        connector wire { from: "a.right" to: "b.left" end: "arrow" }
        text title (0, 10, 20, 40) { content: copy size: 10 wrap: true }
      }
      portal Extra (0, 70, 100, 10) {}
      state Open { Main Extra }
    }`);
  const before = JSON.stringify(doc);
  const options = { width: 140, state: "Open" };
  const scene = compileScene(doc, options);
  assert.equal(JSON.stringify(doc), before);
  assert.equal(scene.state, "Open");
  assert.deepEqual(scene.bounds, [0, 0, 140, 80]);
  const [, b, wire, title] = scene.children[0].children;
  assert.deepEqual(b.coords, [110, 0, 10, 10]);
  assert.deepEqual(wire.geometry.arrow.origin, [110, 5]);
  assert.deepEqual(title.lines.map(line => line.text), ["中国", "城市"]);
  assert.deepEqual(JSON.parse(JSON.stringify(scene)), scene);
  assert.equal(renderScene(scene), renderPlan(doc, options).markup);
  assert.equal(compileScene(doc).portals.length, 0);
});

test("scene planning retains the selected state at the requested size", () => {
  const doc = readDocument(`
    region Menu (100, 60) {
      layer Main { rect bg (0, 0, 100%, 60) {} }
      portal Pop (0, 60, 100%, 20) {}
      state Open { Main Pop }
    }`);
  const options = { width: 140, state: "Open" };
  const { scene, box } = planScene(doc, options);
  assert.deepEqual(scene, compileScene(doc, options));
  assert.equal(scene.state, "Open");
  assert.deepEqual(box, [0, 0, 140, 80]);
  assert.equal(planScene(doc, { layers: ["Main"] }).scene.state, null);
});
