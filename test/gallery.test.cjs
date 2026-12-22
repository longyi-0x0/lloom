const assert = require("node:assert/strict");
const { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { dirname, resolve } = require("node:path");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");

const fixturePaths = ["packages/ui/docs/panel.lloom", "packages/ui/docs/gallery.lloom", "apps/design/docs/web/gallery.lloom", "apps/design/docs/web/gallery-workbench.lloom", "apps/design/lloom.design.json"];
const repo = resolve(__dirname, "..");

test("the public catalog runs without a DOM and preserves host diagnostics", () => {
  const { scanProject } = require("@lonyi/lloom-ui/gallery-catalog");
  const errors = Object.freeze([{ path: "unreadable.lloom", message: "read failed" }]);
  const catalog = scanProject([
    Object.freeze({ path: "card.lloom", source: "@gallery\nregion Card (80, 40) { layer Base {} }" }),
  ], errors);
  const offline = JSON.parse(JSON.stringify(catalog));
  assert.deepEqual(offline.diagnostics, errors);
  assert.match(offline.components[0].preview.markup, /<svg/);
  assert.match(readFileSync(require.resolve("@lonyi/lloom-ui/gallery.css"), "utf8"), /\.lloom-gallery/);
});

test("bundles the web gallery and layer stack into offline HTML", t => {
  const temporary = mkdtempSync(resolve(tmpdir(), "lloom-gallery-"));
  t.after(() => rmSync(temporary, { recursive: true, force: true }));
  const output = resolve(temporary, "gallery.html");
  const project = resolve(temporary, "project");
  for (const path of [...fixturePaths, "examples/11-slots.lloom"]) {
    const destination = resolve(project, path);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(resolve(repo, path), destination);
  }
  writeFileSync(resolve(project, "lloom.design.json"), JSON.stringify({ name: "Demo", platforms: { Mobile: { surface: "mobile" } } }));
  writeFileSync(resolve(project, "responsive.lloom"), `@gallery
@page("Demo")
@viewport("Mobile")
region Responsive {
  col (2, 10, 0)
  row (2, 10, 0)
  layer Main { rect box (1c, 1r, 2c, 2r) }
}`);
  const exporter = resolve(__dirname, "../apps/design/gallery/export.mjs");
  const result = spawnSync(process.execPath, [exporter, project, output], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const html = readFileSync(output, "utf8");
  assert.match(html, /<style>[\s\S]*\.lloom-gallery/);
  assert.match(html, /\.lloom-layer-stack/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+rel="stylesheet"/);
  const data = html.match(/<script type="application\/json" id="gallery-data">([^<]+)<\/script>/);
  assert.ok(data);
  const catalog = JSON.parse(data[1]);
  assert.equal(catalog.components.length, 11);
  const profiles = catalog.components.find(component => component.id === "Profiles");
  assert.match(profiles.preview.markup, /查看作品/);
  const responsive = catalog.components.find(component => component.id === "Responsive");
  assert.deepEqual([responsive.width, responsive.height], [390, 844]);
  assert.match(responsive.preview.markup, /width="370" height="824"/);
  assert.deepEqual(catalog.diagnostics, []);
});

test("resolves npm design exports and their relative imports", () => {
  const { readDocument } = require("@lonyi/lloom-core");
  const editor = require.resolve("@lonyi/lloom-ui/editor.lloom");
  const gallery = require.resolve("@lonyi/lloom-ui/gallery.lloom");
  const panel = require.resolve("@lonyi/lloom-ui/panel.lloom");
  const actions = resolve(repo, "examples/04-imports/actions.lloom");

  const importedPaths = new Set();
  function read(path, region) {
    return readDocument(readFileSync(path, "utf8"), region, {
      id: path,
      resolveImport(specifier, importer) {
        const id = resolve(dirname(importer), specifier);
        importedPaths.add(id);
        return { id, source: readFileSync(id, "utf8") };
      },
    });
  }

  assert.equal(read(editor, "Editor").id, "Editor");
  assert.equal(read(gallery, "GalleryView").id, "GalleryView");
  assert.ok(importedPaths.has(panel));
  assert.equal(read(panel, "Panel").id, "Panel");
  assert.ok(read(actions).width > 0);
  assert.ok(importedPaths.has(resolve(repo, "examples/04-imports/tokens.lloom")));
});

test("scans local declarations once and retains unaffected previews when a project has errors", async () => {
  const { isRegionFile, scanProject } = await import("@lonyi/lloom-ui/gallery-catalog");
  const candidates = ["view.lloom", "UPPER.LLOOM", "notes.txt"];
  assert.deepEqual(candidates.filter(isRegionFile), candidates.slice(0, 2));
  const { components, diagnostics } = scanProject([
    { path: "shared/widget #1.lloom", source: `@gallery("Controls/Buttons")
region Widget (10, 10) { layer Main { rect bg (0, 0, 10, 10) } }` },
    { path: "screen/view.lloom", source: `import { Widget } from "../shared/widget #1.lloom"
/// A button preview.
@gallery("Controls/Buttons")
region Preview "Preview widget" (20, 20) {
  layer Main { Widget (0, 0, 20, 20) }
  state Default {
    Main
  }
}` },
    { path: "broken.lloom", source: `import { Missing } from "./missing.lloom"
@gallery
region Broken (20, 20) { layer Main { Missing (0, 0, 20, 20) } }` },
    { path: "invalid.lloom", source: "\nregion Invalid {" },
    { path: "cycle.lloom", source: "token Color = { A: Color.B B: Color.A }" },
    { path: "empty.lloom", source: "// No components." },
    { path: "ignored.txt", source: "@gallery\nregion Ignored (10, 10) { layer Main {} }" },
  ]);

  assert.deepEqual(components.map(item => item.id), ["Widget", "Preview", "Broken"]);
  assert.deepEqual(components.slice(0, 2).map(item => item.group), Array(2).fill(["Controls", "Buttons"]));
  const preview = components[1];
  assert.equal(preview.description, "A button preview.");
  assert.match(preview.source, /^\/\/\/ A button preview\./);
  assert.match(preview.states[0].preview.markup, /<rect/);
  assert.deepEqual([preview.states[0].firstLine, preview.states[0].lastLine], [6, 8]);
  assert.match(components[2].problem, /missing\.lloom/);
  assert.deepEqual(diagnostics.map(item => item.path).sort(), ["broken.lloom", "cycle.lloom", "invalid.lloom"]);
  assert.equal(diagnostics.find(item => item.path === "invalid.lloom").line, 2);
});

test("uses the same comparison viewport for both states of a Portal component", async () => {
  const { scanDesignProject } = await import("../apps/design/src/gallery/project.js");
  const catalog = scanDesignProject(fixturePaths.map(path => ({
    path,
    source: readFileSync(resolve(repo, path), "utf8"),
  })));
  assert.equal(catalog.components.length, 9);
  assert.deepEqual(catalog.diagnostics, []);
  const city = catalog.components.find(component => component.id === "CitySelect");
  assert.deepEqual(city.states.map(state => state.preview.height), [40, 176]);
  assert.deepEqual(city.states.map(state => state.comparison.height), [176, 176]);
  assert.match(city.states[1].preview.markup, />北京</);
});

test("indexes the language-neutral fixture and isolates diagnostics across files with the same Region ID", () => {
  const { scanProject } = require("@lonyi/lloom-ui/gallery-catalog");
  const source = readFileSync(resolve(repo, "conformance/gallery/button/input.lloom.txt"), "utf8");
  const expected = require("../conformance/gallery/button/expected.json");
  const { components, diagnostics } = scanProject([
    { path: "input.lloom", source },
    { path: "other/input.lloom", source: '@gallery\nregion Button (10, 10) { layer Main {} }' },
    { path: "invalid.lloom", source: '@gallery({})\nregion Button (10, 10) { layer Main {} }' },
  ]);
  assert.equal(components.length, 2);
  const [button, other] = JSON.parse(JSON.stringify(components));
  assert.deepEqual({
    path: button.path, id: button.id, group: button.group, annotations: button.annotations,
    states: button.states.map(({ id, default: initial, annotations }) => ({
      id, ...(initial && { default: true }), annotations,
    })),
    diagnostics: diagnostics.filter(item => item.path === button.path),
  }, expected);
  assert.equal(button.states[0].firstLine, 11);
  assert.equal(button.states[0].lastLine, 12);
  assert.equal(other.path, "other/input.lloom");
  assert.deepEqual(other.states, []);
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].path, "invalid.lloom");
  assert.match(diagnostics[0].message, /@gallery.*字符串/);
});

test("validates @gallery annotations in gallery scanner", async () => {
  const { scanProject } = await import("@lonyi/lloom-ui/gallery-catalog");
  const { components, diagnostics } = scanProject([
    { path: "empty-segment.lloom", source: '@gallery("Controls//Buttons")\nregion A (10, 10) { layer Main {} }' },
    { path: "duplicate.lloom", source: '@gallery("A")\n@gallery("B")\nregion B (10, 10) { layer Main {} }' },
  ]);
  assert.deepEqual(components, []);
  assert.equal(diagnostics.length, 2);
  assert.match(diagnostics[0].message, /路径段不能为空/);
  assert.match(diagnostics[1].message, /重复注解 @gallery/);
});

test("gallery lists only active Regions with ordinary gallery annotations", async () => {
  const { scanProject } = await import("@lonyi/lloom-ui/gallery-catalog");
  const { components, diagnostics } = scanProject([{ path: "conditional.lloom", source: `
    @!gallery("A") region Unlisted (10, 10) { layer Main {} }
    @gallery("Controls") @!device("A") region Listed (10, 10) { layer Main {} }
    @gallery("Controls") @!device("B") region Listed (20, 20) { layer Main {} }
  ` }]);
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(components.map(item => item.id), ["Listed"]);
});
