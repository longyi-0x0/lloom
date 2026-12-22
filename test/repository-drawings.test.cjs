const assert = require("node:assert/strict");
const { globSync, readFileSync, realpathSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const test = require("node:test");
const { readDocuments } = require("@lonyi/lloom-core");
const { compileScene } = require("@lonyi/lloom-scene");
const { compileDrawing, validateDrawing } = require("@lonyi/lloom-drawing");
const { projectSizeResolver, readDesignProject } = require("../apps/design-project.cjs");

test("repository designs export portable drawings in every declared state", async () => {
  const { findProjectConfig } = await import("../apps/design-project-file.mjs");
  const files = globSync([
    "apps/*/docs/**/*.lloom", "packages/*/docs/*.lloom", "docs/**/*.lloom",
    "examples/**/*.lloom", "conformance/**/*.lloom", "conformance/**/*.lloom.txt",
  ]).sort();
  assert.ok(files.length >= 20);
  for (const file of files) {
    const id = realpathSync(resolve(file));
    const project = findProjectConfig(id);
    const platforms = project ? readDesignProject(readFileSync(project, "utf8")).platforms : undefined;
    const documents = readDocuments(readFileSync(id, "utf8"), {
      id,
      resolveRegionSize: projectSizeResolver(platforms),
      resolveImport(specifier, importer) {
        const path = resolve(dirname(importer), specifier);
        return { id: path, source: readFileSync(path, "utf8") };
      },
    });
    for (const document of documents) {
      for (const state of [undefined, ...document.states.map(item => item.id)]) {
        for (const width of [document.width, document.width + 80]) {
          assert.doesNotThrow(() => validateDrawing(compileDrawing(compileScene(document, { width, state }))),
            `${file} / ${document.id} / ${state ?? "default"} / ${width}`);
        }
      }
    }
  }
});
