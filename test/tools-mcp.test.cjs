const assert = require("node:assert/strict");
const { test } = require("node:test");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");
const { ToolRegistry, toolDefinitions } = require("@lonyi/lloom-tools");
const { createLloomServer } = require("@lonyi/lloom-mcp");
const serverMetadata = require("../server.json");
const serverPackage = require("../apps/mcp/package.json");

test("discovers and calls only registered tools over MCP", async () => {
  const registry = new ToolRegistry();
  const render = toolDefinitions.render;
  const result = { markup: "<svg/>", width: 120, height: 80 };
  let calls = 0;
  assert.deepEqual(registry.list(), []);
  registry.register(render, async input => {
    assert.equal(input.file, "sample.lloom");
    calls++;
    return result;
  });
  assert.throws(() => registry.register(render, () => result), /already registered/);
  await assert.rejects(registry.invoke(toolDefinitions.check.name, {}), /Unknown tool/);

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createLloomServer(registry);
  const client = new Client({ name: "test", version: "1" });
  await server.connect(serverTransport);
  try {
    await client.connect(clientTransport);
    assert.deepEqual((await client.listTools()).tools, [render]);
    const invalid = await client.callTool({ name: render.name, arguments: {} });
    assert.equal(invalid.isError, true);
    assert.equal(calls, 0);
    const response = await client.callTool({ name: render.name, arguments: { file: "sample.lloom" } });
    assert.deepEqual(response.structuredContent, result);
    assert.equal(calls, 1);
  } finally {
    await client.close();
    await server.close();
  }
});

test("stdio exposes the local inspect, propose, preview and apply workflow", async t => {
  const { mkdtemp, readFile, rm, writeFile } = require("node:fs/promises");
  const { join, resolve } = require("node:path");
  const { tmpdir } = require("node:os");
  const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
  const directory = await mkdtemp(join(tmpdir(), "lloom-mcp-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, "demo.lloom");
  const componentFile = join(directory, "component.lloom");
  const component = "region Tile (20, 20) { layer Main { rect (0, 0, 20, 20) } }";
  const original = 'import { Tile } from "./component.lloom"\nregion Demo (200, 100) { layer Main { Tile box (10, 10, 20, 20) } }';
  await writeFile(componentFile, component);
  await writeFile(file, original);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [resolve(__dirname, "../apps/mcp/server.mjs")],
  }));
  t.after(() => client.close());
  const call = async (name, args) => client.callTool({ name: "lloom." + name, arguments: args });
  const result = async (name, args) => {
    const response = await call(name, args);
    assert.ok(!response.isError, JSON.stringify(response.content));
    return response.structuredContent;
  };
  assert.equal(serverMetadata.name, serverPackage.mcpName);
  assert.equal(serverMetadata.version, serverPackage.version);
  assert.deepEqual(serverMetadata.packages.map(({ identifier, version, transport }) => ({ identifier, version, transport })), [
    { identifier: serverPackage.name, version: serverPackage.version, transport: { type: "stdio" } },
  ]);
  assert.equal(client.getServerVersion().version, serverPackage.version);
  assert.deepEqual(client.getServerCapabilities().tools, {});
  const { tools } = await client.listTools();
  assert.equal(tools.length, 8);
  assert.equal(tools.find(tool => tool.name === "lloom.render").annotations.readOnlyHint, true);
  assert.equal(tools.find(tool => tool.name === "lloom.apply").annotations.destructiveHint, true);
  assert.match(client.getInstructions(), /lloom\.guide/);
  assert.match(client.getInstructions(), /editable \.lloom file link by default/);
  const guide = await result("guide", {});
  assert.equal(guide.repository, "https://github.com/longyi-0x0/lloom");
  assert.ok(guide.steps.some(step => step.includes("default design deliverable") && step.includes("VS Code")));
  const starterFile = join(directory, "starter.lloom");
  await writeFile(starterFile, guide.starterSource);
  assert.deepEqual((await result("check", { file: starterFile })).rows, []);
  assert.match((await result("render", { file: starterFile })).markup, /Hello, lloom/);
  const unsupportedFile = join(directory, "component.txt");
  await writeFile(unsupportedFile, component);
  const unsupported = await call("check", { file: unsupportedFile });
  assert.equal(unsupported.isError, true);
  assert.match(unsupported.content[0].text, /Expected a \.lloom path/);
  const invalidImport = join(directory, "invalid-import.lloom");
  await writeFile(invalidImport, original.replace("./component.lloom", "./component.txt"));
  const failedImport = await call("check", { file: invalidImport });
  assert.equal(failedImport.isError, true);
  assert.match(failedImport.content[0].text, /Expected a relative \.lloom import/);
  const { revision, rows } = await result("query", { file, type: "Tile" });
  const target = rows[0].target;
  assert.equal(target, "Demo.Main.box");
  const info = await result("inspect", { file, target, sourceOffset: 0 });
  assert.equal(info.revision, revision);
  assert.match(info.source, /Tile box/);
  assert.ok((await call("propose", { file, baseRevision: revision, operations: [] })).isError);
  const edits = { file, baseRevision: revision, operations: [{ op: "update", target, dx: -14 }] };
  const { proposalId, after } = await result("propose", edits);
  assert.equal(after, undefined);
  assert.equal(await readFile(file, "utf8"), original);
  assert.ok((await result("check", { proposalId })).rows.some(row => row.code === "out-of-bounds"));
  const image = await call("render", { proposalId, format: "png" });
  assert.ok(!image.isError, JSON.stringify(image.content[0]));
  const png = image.content.find(item => item.type === "image");
  assert.equal(png.mimeType, "image/png");
  assert.equal(Buffer.from(png.data, "base64").subarray(1, 4).toString(), "PNG");
  assert.match((await result("render", { file })).markup, /<svg/);
  assert.ok((await call("render", { file, states: "all" })).isError);

  // The negative and positive Portal bounds belong to different states.
  const selector = resolve(__dirname, "../examples/05-selector.lloom");
  const explicit = { file: selector, target: "Select", states: ["Hint", "Expanded", "Default"], pageSize: 2 };
  const first = await result("render", explicit);
  assert.equal(first.comparison.baseline, "Hint");
  assert.equal(first.comparison.nextOffset, 2);
  assert.deepEqual(first.comparison.panels.map(panel => panel.id), ["Hint", "Expanded"]);
  assert.deepEqual(first.comparison.panels[1].addedLayers, ["Menu"]);
  assert.deepEqual(first.comparison.panels[1].removedLayers, ["Tip"]);
  const last = await result("render", { ...explicit, offset: first.comparison.nextOffset });
  assert.equal(last.comparison.nextOffset, null);
  assert.equal(last.comparison.baseline, "Hint");
  assert.deepEqual(last.comparison.panels.map(panel => panel.id), ["Default"]);
  assert.equal(first.width, last.width);
  assert.equal(first.height, last.height);
  assert.match(first.markup, /viewBox="-40 -64 296 232"/);
  assert.match(last.markup, /viewBox="-40 -64 296 232"/);
  assert.ok((await call("render", { ...explicit, state: "Hint" })).isError);
  assert.ok((await call("render", { ...explicit, states: ["Hint", "Hint"] })).isError);
  assert.ok((await call("render", { ...explicit, target: "Select.Trigger" })).isError);
  assert.ok((await call("render", { ...explicit, offset: 3 })).isError);

  const selectorRevision = (await result("outline", { file: selector })).revision;
  const draft = await result("propose", {
    file: selector, baseRevision: selectorRevision,
    operations: [{ op: "state", target: "Select", id: "Draft", layers: ["Menu", "Trigger"] }],
  });
  const preview = await call("render", { proposalId: draft.proposalId, states: "all", format: "png" });
  assert.ok(!preview.isError, JSON.stringify(preview.content[0]));
  assert.equal(preview.content[1].mimeType, "image/png");
  assert.equal(preview.structuredContent.markup, undefined);
  assert.deepEqual(preview.structuredContent.comparison.panels.map(panel => panel.id),
    ["Default", "Expanded", "Hint", "Draft"]);
  const order = await result("render", { proposalId: draft.proposalId, states: ["Expanded", "Draft"] });
  assert.equal(order.comparison.panels[1].reordered, true);
  assert.equal((await result("render", { file: selector, states: "all" })).comparison.total, 3);
  await writeFile(componentFile, component + "\n");
  assert.ok((await call("apply", { proposalId })).isError);
  assert.equal(await readFile(file, "utf8"), original);
  edits.baseRevision = (await result("outline", { file })).revision;
  const next = await result("propose", { ...edits, includeSource: true });
  const applied = await result("apply", { proposalId: next.proposalId });
  assert.equal(await readFile(file, "utf8"), next.after);
  assert.equal((await result("outline", { file })).revision, applied.revision);
  assert.ok((await call("apply", { proposalId: next.proposalId })).isError);
});
