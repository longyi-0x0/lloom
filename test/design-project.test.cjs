const assert = require("node:assert/strict");
const { test } = require("node:test");
const { proposePatch, readDocument, readDocuments, revision, writeDocument } = require("@lonyi/lloom-core");
const { projectSizeResolver, readDesignProject } = require("../apps/design-project.cjs");

test("inherits project sizes without materializing dimensions during edits", async () => {
  const { devices } = readDesignProject(JSON.stringify({
    name: "Routes",
    devices: { Phone: { preset: "mobile", height: 900, safeArea: { bottom: 22 } } },
  }));
  assert.deepEqual(devices.Phone.safeArea, { top: 47, right: 0, bottom: 22, left: 0 });
  assert.throws(() => readDesignProject('{"name":"Routes","devices":{"Phone":{"width":0,"height":20}}}'), /Phone 的 width/);

  const source = `@page("Route")
@device("Phone")
region PhonePage { layer Main { rect shape (0, 0, 30, 40) } }
region Manual (20, 10) { layer Main {} }`;
  const options = { resolveRegionSize: projectSizeResolver(devices) };
  const missing = { resolveRegionSize: projectSizeResolver() };
  assert.throws(() => readDocument(source, undefined, missing), /PhonePage.*Phone.*lloom.design.json/);
  assert.throws(() => readDocument(source.replace("@device", "@!device"), undefined, options), /需要 @page 和 @device/);
  assert.throws(() => readDocument('region NotAPage { layer Main {} }', undefined, options), /需要 @page 和 @device/);
  const diagnostics = [];
  assert.deepEqual(readDocuments(source, { ...missing, onRegionSizeError: error => diagnostics.push(error) }).map(doc => doc.id), ["Manual"]);
  assert.equal(diagnostics.length, 1);

  const page = readDocument(source, "PhonePage", options);
  assert.deepEqual([page.width, page.height], [390, 900]);
  assert.match(writeDocument(page), /region PhonePage \{/);
  const result = await proposePatch({
    source, baseRevision: await revision(source),
    operations: [{ op: "update", target: "PhonePage.Main.shape", dx: 2 }],
  }, undefined, options);
  assert.match(result.after, /region PhonePage \{/);
  assert.equal(readDocument(result.after, "PhonePage", options).layers[0].elements[0].coords[0], 2);
});
