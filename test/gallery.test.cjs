const assert = require("node:assert/strict");
const { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { dirname, resolve } = require("node:path");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");

const fixturePaths = ["examples/panel.lloom", "packages/gallery/docs/gallery.lloom", "apps/gallery-web/docs/gallery.lloom"];
const repo = resolve(__dirname, "..");

test("exposes the gallery independently and bundles the same UI into offline HTML", async t => {
  const { mountGallery } = require("@lonyi/lloom-gallery");
  assert.equal(typeof mountGallery, "function");
  assert.equal(typeof (await import("@lonyi/lloom-gallery")).mountGallery, "function");
  const css = readFileSync(require.resolve("@lonyi/lloom-gallery/ui.css"), "utf8");
  assert.match(css, /\.lloom-gallery/);
  assert.doesNotMatch(css, /(?:^|[{}])\s*(?:body|:root)\s*\{/);

  const temporary = mkdtempSync(resolve(tmpdir(), "lloom-gallery-"));
  t.after(() => rmSync(temporary, { recursive: true, force: true }));
  const output = resolve(temporary, "gallery.html");
  const project = resolve(temporary, "project");
  for (const path of fixturePaths) {
    const destination = resolve(project, path);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(resolve(repo, path), destination);
  }
  const exporter = resolve(__dirname, "../apps/gallery-web/export.mjs");
  const result = spawnSync(process.execPath, [exporter, project, output], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const html = readFileSync(output, "utf8");
  assert.match(html, /<style>[\s\S]*\.lloom-gallery/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+rel="stylesheet"/);
  const data = html.match(/<script type="application\/json" id="gallery-data">([^<]+)<\/script>/);
  assert.ok(data);
  const catalog = JSON.parse(data[1]);
  assert.equal(catalog.components.length, 9);
  assert.deepEqual(catalog.diagnostics, []);
});

test("ships reusable UI designs and resolves their installed relative imports", () => {
  const { readDocument } = require("@lonyi/lloom-core");
  const editor = require.resolve("@lonyi/lloom-design/editor.lloom");
  const gallery = require.resolve("@lonyi/lloom-gallery/gallery.lloom");
  const panel = require.resolve("@lonyi/lloom-gallery/examples/panel.lloom");
  const actions = require.resolve("@lonyi/lloom-gallery/examples/04-imports/actions.lloom");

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
  assert.ok(read(actions).width > 0);
  assert.ok(importedPaths.has(require.resolve("@lonyi/lloom-gallery/examples/04-imports/tokens.lloom")));
});

test("scans local declarations once and retains unaffected previews when a project has errors", async () => {
  const { isRegionFile, scanProject } = await import("../apps/gallery-web/src/project.js");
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
  const { scanProject } = await import("../apps/gallery-web/src/project.js");
  const catalog = scanProject(fixturePaths.map(path => ({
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

test("validates @gallery annotations in gallery scanner", async () => {
  const { scanProject } = await import("../apps/gallery-web/src/project.js");
  const { components, diagnostics } = scanProject([
    { path: "empty-segment.lloom", source: '@gallery("Controls//Buttons")\nregion A (10, 10) { layer Main {} }' },
    { path: "duplicate.lloom", source: '@gallery("A")\n@gallery("B")\nregion B (10, 10) { layer Main {} }' },
  ]);
  assert.deepEqual(components, []);
  assert.equal(diagnostics.length, 2);
  assert.match(diagnostics[0].message, /路径段不能为空/);
  assert.match(diagnostics[1].message, /重复注解 @gallery/);
});
