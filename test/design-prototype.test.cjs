const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { buildSync } = require("esbuild");
const { readDocument } = require("@lonyi/lloom-core");
const { readDesignProject } = require("../apps/design-project.cjs");

const exportsObject = {};
const { outputFiles: [bundle] } = buildSync({
  entryPoints: [resolve(__dirname, "../apps/design/src/prototype.mts")],
  bundle: true, write: false, platform: "node", format: "cjs", packages: "external",
});
const compiled = { exports: exportsObject };
new Function("module", "exports", "require", bundle.text)(compiled, exportsObject, require);
const { createPrototype, eventTransition } = compiled.exports;

test("prototype changes only the clicked instance and routes its declared output to a page", () => {
  const doc = readDocument(`region Page (160, 60) {
    layer Content {
      Toggle left (0,0,60,60)
      Toggle right (70,0,60,60) { state: "On" }
    }
    on enabled Content.left -> open
  }
  region Toggle (60,60) {
    layer Off { rect control (0,0,60,60) { fill: #222222 } }
    layer On { rect control (0,0,60,60) { fill: #777777 } }
    default state Off { Off }
    state On { On }

    @setState("On")
    on click Off.control in Off -> enabled

    @setState("Off")
    on click On.control in On -> disabled
  }`);
  const session = createPrototype(doc);
  const instanceStates = () => session.scene.children[0].children.map(child => child.state);
  assert.deepEqual(instanceStates(), ["Off", "On"]);
  const click = point => session.dispatch("click", session.hit(point, ["click"]));
  assert.deepEqual(click([30, 30]), { changed: true, output: "open", diagnostics: [] });
  assert.deepEqual(instanceStates(), ["On", "On"]);
  assert.equal(click([30, 30]).output, undefined);
  assert.deepEqual(instanceStates(), ["Off", "On"]);
  assert.equal(doc.regions[1].states[0].id, "Off");
  assert.equal(click([80, 30]).changed, true);
  assert.deepEqual(instanceStates(), ["Off", "Off"]);
});

test("routes only matching named transitions and accepts legacy manual transitions", () => {
  const steps = [
    { from: "Start", to: "Next", label: "Continue", event: "open" },
    { from: "Start", to: "Help", label: "Show help" },
    { from: "Next", to: "Start", label: "Restart", event: "open" },
  ];
  const project = items => readDesignProject(JSON.stringify({ name: "Demo", surfaces: { Desktop: "desktop" }, flows: { Desktop: items } }));
  assert.deepEqual(project(steps).flows.Desktop, steps);
  assert.equal(eventTransition(steps, "Start", "open").to, "Next");
  assert.equal(eventTransition(steps, "Next", "open").to, "Start");
  assert.equal(eventTransition(steps, "Start", "Show help"), undefined);
  assert.throws(() => project([...steps, { ...steps[0], to: "Help" }]), /重复绑定/);
  assert.throws(() => project([{ ...steps[0], event: "" }]), /非空字符串/);
});

test("reports invalid application state independently of Core parsing", () => {
  const doc = readDocument(`region Screen (10,10) {
    layer L { rect control (0,0,10,10) }
    @setState("Missing")
    on click L.control -> select
  }`);
  const session = createPrototype(doc);
  const result = session.dispatch("click", session.hit([5, 5], ["click"]));
  assert.equal(result.changed, false);
  assert.equal(result.output, "select");
  assert.match(result.diagnostics[0], /@setState/);
});
