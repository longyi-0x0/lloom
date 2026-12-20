const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const { test } = require("node:test");
const { buildSync } = require("esbuild");
const { readDocument } = require("@lonyi/lloom-core");
const { projectSizeResolver, readDesignProject } = require("../apps/design-project.cjs");

const exportsObject = {};
const { outputFiles: [bundle] } = buildSync({
  entryPoints: [resolve(__dirname, "../apps/design/src/prototype.mts")],
  bundle: true, write: false, platform: "node", format: "cjs", packages: "external",
});
const compiled = { exports: exportsObject };
new Function("module", "exports", "require", bundle.text)(compiled, exportsObject, require);
const { createPrototype } = compiled.exports;

test("Codex plugin views stay inside host viewports and verify the selected proposal", () => {
  const root = resolve(__dirname, "../apps/design");
  const { platforms } = readDesignProject(readFileSync(resolve(root, "lloom.design.json"), "utf8"));
  const { surfaces } = platforms.Codex;
  const views = { 对话预览: "InlinePreview", 文件查看器: "FileGallery", 会话面板: "ThreadPanel", 全局入口: "GlobalDesign" };
  assert.deepEqual(Object.keys(surfaces).sort(), Object.keys(views).sort());
  const docs = {};
  for (const [slot, region] of Object.entries(views)) {
    const id = resolve(root, "docs/hosts", region === "InlinePreview" ? "codex-inline.lloom" : "codex-desktop.lloom");
    const doc = readDocument(readFileSync(id, "utf8"), region, {
      id, resolveRegionSize: projectSizeResolver(platforms),
      resolveImport(specifier, importer) {
        const path = resolve(dirname(importer), specifier);
        return { id: path, source: readFileSync(path, "utf8") };
      },
    });
    const surface = surfaces[slot];
    const { x, y, width, height } = surface.viewports.default;
    assert.match(readFileSync(resolve(root, surface.background), "utf8"), /<svg/);
    assert.ok(y > 0 && x + width <= surface.width && y + height <= surface.height);
    assert.deepEqual([doc.width, doc.height], [width, height]);
    docs[region] = doc;
  }

  function run(document, ...steps) {
    const session = createPrototype(document);
    function find(node, suffix) {
      if (node.id?.endsWith("." + suffix)) return node;
      for (const child of node.children ?? []) {
        const match = find(child, suffix);
        if (match) return match;
      }
    }
    for (const step of steps) {
      const target = find(session.scene, step);
      assert.ok(target, step);
      const result = session.dispatch("click", target.id);
      assert.deepEqual(result.diagnostics, []);
      assert.ok(result.changed, step);
    }
    return session.scene;
  }
  assert.equal(run(docs.InlinePreview, "Playing.mode1", "Actions.quote", "Added.back").state, "Paused");
  for (const variant of ["A", "B", "C", "Mix"]) {
    const scene = run(docs.ThreadPanel, "Initial.Review", variant === "Mix" ? "Options.mix" : "Options.card" + variant,
      "Proposal.confirm", "Authorization.write", "Writing.done", "Written.verify");
    assert.equal(scene.state, "Verify" + variant);
    const layers = scene.children.flatMap(layer => layer.children);
    const screen = layers.find(node => node.region === (variant === "A" ? "Acceptance" : "Capture"));
    assert.equal(screen.state, variant === "A" ? "Compare" : "Pending");
    if (variant !== "A") assert.ok(layers.some(node => node.region === "Evidence" + variant));
  }
});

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

test("scopes flow endpoints and trigger uniqueness to a platform, surface and page", () => {
  const start = { surface: "Side", page: "Files/Canvas" };
  const next = { surface: "Window", page: "Files/Canvas" };
  const help = { surface: "Side", page: "Help" };
  const steps = [
    { from: start, to: next, label: "Continue", event: "open" },
    { from: start, to: help, label: "Show help" },
    { from: next, to: start, label: "Return", event: "open" },
  ];
  const project = flows => readDesignProject(JSON.stringify({ name: "Demo", platforms: {
    Codex: { surfaces: { Side: "desktop", Window: "desktop" }, flows },
    Web: { surfaces: { Browser: "desktop" } },
  } }));
  assert.deepEqual(project(steps).platforms.Codex.flows, steps);
  assert.throws(() => project([...steps, { ...steps[0], to: help }]), /重复绑定/);
  assert.throws(() => project([{ ...steps[0], event: "" }]), /非空字符串/);
  assert.throws(() => project([{ ...steps[0], to: { ...help, surface: "Browser" } }]), /未知空间/);
  assert.throws(() => project([{ ...steps[0], to: { ...help, page: "Help/" } }]), /完整 page 路径/);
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
