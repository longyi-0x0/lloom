const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { readDocument } = require("@lonyi/lloom-core");
const { compileScene, createSceneCompiler, createSceneIndex } = require("@lonyi/lloom-scene");
const { compileDrawing, createDrawingCompiler, decodeDrawing, encodeDrawing } = require("@lonyi/lloom-drawing");
const { renderDrawingSvg } = require("@lonyi/lloom-renderer-svg");

const geometry = fs.readFileSync("conformance/drawing/geometry.lloom", "utf8");

test("portable drawing resolves relative paths and lifts portals out of the root clip", () => {
  const scene = compileScene(readDocument(geometry), { state: "Open" });
  const drawing = compileDrawing(scene);
  assert.deepEqual(decodeDrawing(encodeDrawing(drawing)), drawing);
  assert.deepEqual(drawing.viewport, [-8, 0, 88, 60]);
  const path = drawing.commands.find(c => c.op === "drawPath");
  assert.deepEqual(path.segments, [["M", 4, 48], ["L", 72, 48]]);
  assert.equal(createSceneIndex(scene).hitTest([-4, 16]).source, "Drawing.Popup.overlay");
  assert.match(renderDrawingSvg(drawing), /viewBox="-8 0 88 60"/);
  assert.throws(() => decodeDrawing(JSON.stringify({ ...drawing, commands: [{ op: "restore" }] })), /Invalid drawing command/);
});

test("reused drawing primitives match clean compilation after moving a sibling", () => {
  const doc = readDocument(geometry);
  const compile = createSceneCompiler();
  const lower = createDrawingCompiler();
  const original = compile(doc);
  lower(original);
  const layer = doc.layers[0];
  const elements = [...layer.elements];
  elements[1] = { ...elements[1], coords: [10, 11, 32, 28] };
  const options = { layers: [{ ...layer, elements }] };
  const changed = compile(doc, options);
  assert.equal(changed.children[0].children[0], original.children[0].children[0]);
  assert.notEqual(changed.children[0].children[1], original.children[0].children[1]);
  assert.deepEqual(lower(changed), compileDrawing(compileScene(doc, options)));
});
