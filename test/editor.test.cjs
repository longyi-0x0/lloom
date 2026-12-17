const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { resolve } = require("node:path");
const { test } = require("node:test");

const requireFromDesign = createRequire(resolve(__dirname, "../apps/design-web/package.json"));
const { EditorSession } = requireFromDesign("@lonyi/lloom-editor");

const source = `region Screen (20, 20) {
  layer Base { rect box (0, 0, 5, 5) }
}
region Detail (20, 20) {
  layer Main { rect box (0, 0, 5, 5) }
}`;

test("editor session restores Region navigation and clears selection on source replacement", () => {
  const session = new EditorSession(source, { onChange() {} }, { mode: "top" });
  assert.equal(session.resolveDocument().document.id, "Screen");
  session.state.mode = "detail";
  session.openRegion("Detail");
  assert.equal(session.resolveDocument().document.id, "Detail");
  assert.equal(session.state.mode, "top");
  session.openRegion("Screen", 0);
  assert.equal(session.resolveDocument().document.id, "Screen");
  assert.equal(session.state.mode, "detail");
  assert.deepEqual(session.ancestors, []);
  session.selection = { region: "Screen", layer: "Base", index: 0 };
  assert.equal(session.setSource(source + "\n"), true);
  assert.equal(session.selection, undefined);
});

test("layer edits and object history keep annotations", async () => {
  const design = `@implementation("Card")
region Card (20, 20) {
  @part("base")
  layer Base { rect box (0, 0, 5, 5) }
  @part("overlay")
  portal Overlay (0, 20, 5, 5) { rect box (0, 0, 5, 5) }
  // State settings
  @args({"value":[true,null]})
  state Selected { Base }
}`;
  const session = new EditorSession(design, { onChange() {} }, {});
  const { layers, document } = session.resolveDocument();
  const [{ id, elements }] = layers;
  session.editLayers([{ id, elements, name: "Changed" }]);
  const edited = session.data;
  assert.match(edited, /\/\/ State settings\n  @args/);
  session.selection = { region: "Card", layer: "Base", index: 0 };
  const history = session.createHistory();
  await history.apply({ op: "update", target: session.selectionTarget(true), dx: 1 });
  await history.apply("undo");
  assert.equal(session.data, edited);
  await history.apply("redo");
  const result = session.resolveDocument().document;
  assert.equal(result.layers[0].name, "Changed");
  assert.equal(result.layers[0].elements[0].coords[0], 1);
  assert.deepEqual(result.annotations, document.annotations);
  assert.deepEqual(result.layers.map(layer => layer.annotations), document.layers.map(layer => layer.annotations));
  assert.deepEqual(result.states, document.states);
});

test("editor history rolls back a rejected commit and invalidates undo on source replacement", async () => {
  let reject = true;
  const session = new EditorSession(source, {
    onChange() {
      if (reject) throw new Error("save rejected");
    },
  }, {});
  session.resolveDocument();
  session.selection = { region: "Screen", layer: "Base", index: 0 };
  const target = session.selectionTarget(true);
  const operation = { op: "update", target, dx: 1 };
  const history = session.createHistory();
  await assert.rejects(history.apply(operation), /save rejected/);
  assert.equal(session.data, source);
  assert.equal(history.status().undo, false);
  reject = false;
  assert.equal(await history.apply(operation), true);
  const edited = session.data;
  assert.notEqual(edited, source);
  assert.equal(await history.apply("undo"), true);
  assert.equal(session.data, source);
  assert.equal(await history.apply("redo"), true);
  assert.equal(session.data, edited);
  session.setSource(source + "\n");
  assert.equal(await history.apply("undo"), false);
});
