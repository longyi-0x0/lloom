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
  const { mkdir, mkdtemp, readFile, rm, writeFile } = require("node:fs/promises");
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
  assert.equal(tools.length, 20);
  assert.equal(tools.find(tool => tool.name === "lloom.render_source").annotations.readOnlyHint, true);
  assert.equal(tools.find(tool => tool.name === "lloom.render").annotations.readOnlyHint, true);
  assert.equal(tools.find(tool => tool.name === "lloom.apply").annotations.destructiveHint, true);
  assert.match(client.getInstructions(), /lloom\.guide/);
  assert.match(client.getInstructions(), /editable \.lloom file link by default/);
  await t.test("offers component coverage without executing the Preview", async () => {
    const root = resolve(__dirname, "../conformance/preview");
    const targets = [{ name: "react", roots: [join(root, "react")] }];
    const request = { root, address: "./controls.lloom#Button", targets };
    const designInputs = await result("preview", { root, address: request.address, action: "export" });
    assert.deepEqual(designInputs.cases.map(row => row.state), ["Default", "Disabled"]);
    assert.ok(designInputs.cases[0].png);
    const indexed = await result("preview", { ...request, action: "inspect" });
    assert.deepEqual(indexed.coverage.react.states, { mapped: 2, required: 2 });
    assert.ok(indexed.cases.every(row => row.execution === "not-run"));
    const denied = await call("preview", { ...request, action: "compare" });
    assert.equal(denied.isError, true);
    assert.match(denied.content[0].text, /trustImplementation/);
  });
  await t.test("renders self-contained source with state-specific diagnostics and no file", async () => {
    const source = `region Inline (120, 80) {
      layer Main { rect (0, 0, 120, 80) { fill: #fff } }
      layer Detail { rect overflow (115, 0, 10, 10) { fill: #f00 } }
      default state Initial { Main }
      state Expanded { Main Detail }
    }`;
    const preview = await result("render_source", { source });
    assert.deepEqual([preview.target, preview.state, preview.width, preview.height], ["Inline", "Initial", 120, 80]);
    assert.match(preview.markup, /^<svg /);
    assert.deepEqual(preview.diagnostics, []);
    const expanded = await call("render_source", { source, state: "Expanded", format: "png" });
    assert.ok(!expanded.isError, JSON.stringify(expanded.content));
    assert.equal(expanded.structuredContent.state, "Expanded");
    assert.equal(expanded.structuredContent.diagnostics[0].code, "out-of-bounds");
    assert.equal(expanded.content[1].mimeType, "image/png");
    assert.deepEqual((await result("render_source", { source, state: "Expanded", width: 130 })).diagnostics, []);
    const imported = await call("render_source", { source: 'import { Tile } from "./component.lloom"\n' + source });
    assert.ok(imported.isError);
    assert.match(imported.content[0].text, /Source preview cannot resolve \.\/component\.lloom/);
  });
  const guide = await result("guide", {});
  assert.equal(guide.repository, "https://github.com/longyi-0x0/lloom");
  assert.ok(guide.steps.some(step => step.includes("default design deliverable") && step.includes("VS Code")));
  const starterFile = join(directory, "starter.lloom");
  await writeFile(starterFile, guide.starterSource);
  assert.deepEqual((await result("check", { file: starterFile })).rows, []);
  await t.test("guide topics ship the skill references and a working multi-file project", async () => {
    assert.ok((await call("guide", { topic: "unknown" })).isError);
    const topics = tools.find(tool => tool.name === "lloom.guide").inputSchema.properties.topic.enum;
    const references = {};
    for (const topic of topics) {
      const page = await result("guide", { topic });
      assert.equal(page.topic, topic);
      assert.equal(page.starterSource, undefined);
      const skill = ["composition", "project"].includes(topic) ? "lloom" : "lloom-design";
      const path = resolve(__dirname, "../skills", skill, "references", topic + ".md");
      assert.equal(page.reference, await readFile(path, "utf8"));
      references[topic] = page.reference.replaceAll("\r\n", "\n");
    }
    const root = join(directory, "library");
    await mkdir(join(root, "components"), { recursive: true });
    const sections = references.project.matchAll(/^### (.+)\n\n```(?:json|lloom)\n([\s\S]*?)\n```/gm);
    const files = new Map(Array.from(sections, ([, name, source]) => [name, source]));
    for (const name of ["lloom.design.json", "components/Note.lloom", "Main.lloom"]) {
      await writeFile(join(root, name), files.get(name));
    }
    const file = join(root, "Main.lloom");
    const diagnostics = await result("check", { file });
    assert.ok(diagnostics.rows.every(row => row.code === "unused-region"));
    const library = (await result("inspect", { file, target: "Library" })).object;
    assert.deepEqual(library.states.filter(state => state.default).map(state => state.id), ["Browse"]);
    const note = (await result("inspect", { file, target: "Note" })).object;
    const press = note.events.find(event => event.type === "click").alias;
    const transitions = library.events.filter(event => event.type === press && event.target === "Content.first");
    assert.deepEqual(transitions.map(event => [event.state, event.annotations.find(a => a.name === "setState").argument]),
      [["Browse", "Selected"], ["Selected", "Browse"]]);
    const { platforms } = require("../apps/design-project.cjs").readDesignProject(files.get("lloom.design.json"));
    const { flows } = platforms["桌面端"];
    const readingPage = (await result("inspect", { file, target: "Reader" })).object;
    const pages = new Map([["书架", library], ["笔记/阅读", readingPage]]);
    assert.equal(flows.length, 2);
    for (const { from, to, event } of flows) {
      assert.ok(pages.has(to.page));
      assert.ok(pages.get(from.page).events.some(binding => binding.alias === event));
    }
    assert.doesNotMatch((await result("render", { file })).markup, /打开笔记/);
    assert.match((await result("render", { file, state: "Selected" })).markup, /打开笔记/);
    const reader = await result("render", { file, target: "Reader" });
    assert.deepEqual([reader.width, reader.height], [480, 280]);
    const requests = topic => Array.from(references[topic].matchAll(/```json\n(.*?)\n```/gs),
      ([, params]) => ({ ...JSON.parse(params), file }));
    const previews = requests("verification");
    const states = await result("render", previews[0]);
    assert.deepEqual(states.comparison.panels.map(panel => panel.id), ["Browse", "Selected"]);
    const sheet = await result("gallery", previews[1]);
    assert.deepEqual(sheet.rows.map(row => row.target), ["Library", "Library", "Reader"]);
    const [edit] = requests("editing");
    const instance = await result("inspect", { file, target: edit.operations[0].target });
    assert.equal(instance.object.sharedBy, 2);
    const { proposalId } = await result("propose", { ...edit, baseRevision: instance.revision });
    assert.deepEqual((await result("check", { proposalId, target: "Library" })).rows, []);
    for (const { id } of states.comparison.panels) {
      const draft = await result("render", { proposalId, target: "Library", state: id });
      assert.match(draft.markup, /新标题/);
      assert.match(draft.markup, /潮汐表/);
    }
    assert.equal(await readFile(file, "utf8"), files.get("Main.lloom"));
  });
  const config = join(directory, "lloom.design.json");
  const projectFile = join(directory, "project.lloom");
  const projectSource = '@page("Demo")\n@viewport("Desktop/Preview")\nregion Project { layer Main { rect box (0, 0, 100%, 100%) } }';
  const writeProjectConfig = width => writeFile(config, JSON.stringify({ name: "Demo", platforms: { Desktop: { surfaces: { Preview: { width, height: 120 } } } } }));
  await writeFile(projectFile, projectSource);
  await writeProjectConfig(240);
  const projectCheck = await result("check", { file: projectFile });
  const projectRender = await result("render", { file: projectFile, viewport: "design" });
  assert.deepEqual([projectRender.width, projectRender.height], [240, 120]);

  const annotatedFile = join(directory, "annotated.lloom");
  await writeFile(annotatedFile, `/// Queue documentation
@layout("page") @layout("page") @unknown({"scope":"queue"})
region Queue (100, 100) {
  @layout("list") @layout("list") @future layer Tracks {}
  @layout("portal") portal Menu (0, 0, 20, 20) {}
  @stateHint("state") state List { Tracks }
  @eventHint("event") on submit
}`);
  const annotated = await result("inspect", { file: annotatedFile, target: "Queue" });
  assert.equal(annotated.object.description, "Queue documentation");
  assert.deepEqual(annotated.object.annotations, [
    { name: "layout", argument: "page" },
    { name: "layout", argument: "page" },
    { name: "unknown", argument: { scope: "queue" } },
  ]);
  const tracks = await result("inspect", { file: annotatedFile, target: "Queue.Tracks" });
  assert.deepEqual(tracks.object.annotations.map(annotation => annotation.name), ["layout", "layout", "future"]);
  const menu = await result("inspect", { file: annotatedFile, target: "Queue.Menu" });
  assert.deepEqual(menu.object.annotations, [{ name: "layout", argument: "portal" }]);
  assert.deepEqual(annotated.object.states[0].annotations, [{ name: "stateHint", argument: "state" }]);
  assert.deepEqual(annotated.object.events[0].annotations, [{ name: "eventHint", argument: "event" }]);
  assert.equal((await result("inspect", { file: annotatedFile, target: "Queue", sourceOffset: 0 })).nextOffset, null);
  const chunkedFile = join(directory, "chunked.lloom");
  const elements = Array.from({ length: 300 }, (_, index) => `rect item${index} (${index % 100}, ${Math.floor(index / 100)}, 1, 1)`).join(" ");
  await writeFile(chunkedFile, `region Large (100, 100) { layer Main { ${elements} } }`);
  const chunks = [];
  for (let sourceOffset = 0; sourceOffset !== null;) {
    const page = await result("inspect", { file: chunkedFile, target: "Large", sourceOffset });
    chunks.push(page.source);
    sourceOffset = page.nextOffset;
  }
  assert.ok(chunks.length > 1);
  const projectProposal = await result("propose", {
    file: projectFile, baseRevision: projectCheck.revision, includeSource: true,
    operations: [{ op: "update", target: "Project.Main.box", dx: 5 }],
  });
  assert.match(projectProposal.after, /region Project\s*\{/);
  await writeProjectConfig(320);
  const staleProject = await call("check", { proposalId: projectProposal.proposalId });
  assert.ok(staleProject.isError);
  assert.match(staleProject.content[0].text, /changed/i);
  assert.equal((await result("render", { file: projectFile, viewport: "design" })).width, 320);
  const starterOverview = await result("render", { file: starterFile, state: "Overview" });
  assert.equal((await result("render", { file: starterFile })).markup, starterOverview.markup);
  assert.match(starterOverview.markup, /Review copy/);
  assert.match(starterOverview.markup, /Check previews/);
  assert.doesNotMatch(starterOverview.markup, /Owner · Design/);
  const starterStates = await result("render", { file: starterFile, target: "TaskBoard", states: "all" });
  const responsive = resolve(__dirname, "../examples/07-responsive.lloom");
  const narrowCheck = await result("check", { file: responsive, width: 400 });
  assert.equal(narrowCheck.rows[0].target, "Weekly");
  assert.match(narrowCheck.rows[0].warning, /400.*minSize.*480/);
  assert.equal(narrowCheck.rows[0].severity, "warning");
  const wide = await result("render", { file: responsive, width: 920, height: 400 });
  assert.match(wide.markup, /x="768" y="332" width="128" height="44"/);
  const resizedStates = await result("render", { file: starterFile, states: "all", width: 700 });
  assert.equal(resizedStates.width, 1424);
  assert.deepEqual(starterStates.comparison.panels.map(panel => panel.id), ["Overview", "Selected"]);
  assert.match(starterStates.markup, /Owner · Design/);
  assert.match((await result("render", { file: starterFile, target: "TaskCard" })).markup, /Task title/);
  assert.deepEqual((await result("gallery", { file: starterFile, states: "all" })).rows.map(row => row.target), ["TaskBoard", "TaskBoard", "TaskCard"]);
  assert.deepEqual((await result("icons", { query: "check" })).names, ["check"]);
  assert.equal((await result("analyze", { file: starterFile, checks: ["overlap"] })).total, 0);
  const galleryImage = await call("gallery", { file: starterFile, states: "all", format: "png", pageSize: 2 });
  assert.ok(!galleryImage.isError, JSON.stringify(galleryImage.content));
  assert.equal(galleryImage.structuredContent.nextOffset, 2);
  assert.equal(galleryImage.content[1].mimeType, "image/png");
  assert.deepEqual((await result("gallery", {
    file: starterFile, states: "all", offset: 2, pageSize: 2,
  })).rows.map(row => row.target), ["TaskCard"]);

  const galleryFile = join(directory, "gallery.html");
  await result("export", { file: starterFile, format: "gallery", output: galleryFile });
  assert.match(await readFile(galleryFile, "utf8"), /Release tasks · Task selected/);
  assert.equal((await call("export", { file: starterFile, format: "gallery", output: galleryFile })).isError, true);
  const { files: previews } = await result("export", {
    file: starterFile, format: "png", outputDir: directory, targets: "gallery", states: "all",
  });
  assert.equal(previews.length, 3);
  assert.deepEqual(previews.map(({ width, height }) => [width, height]), [[640, 380], [640, 380], [328, 80]]);
  assert.equal((await readFile(previews[0].path)).subarray(1, 4).toString(), "PNG");

  const boardFile = join(directory, "board.lloom");
  const boardSource = `region Board (300, 160) {
    layer Overlay {
      rect cover (6, 6, 48, 48) { fill: #fff }
    }
    layer Diagram {
      connector link { from: "source.right" to: "target.left" end: "arrow" }
      rect source (10, 10, 30, 30) { fill: #abc }
      rect target (130, 50, 30, 30) { fill: #abc }
      rect third (180, 50, 30, 30) { fill: #abc }
      icon done (18, 18, 14, 14) { name: "check" }
      text caption (180, 90, 10, 20) { content: "Too long" size: 16 }
    }
    state Open { Diagram Overlay }
    state Closed { Diagram }
  }`;
  await writeFile(boardFile, boardSource);
  const boardCheck = await result("check", { file: boardFile });
  assert.deepEqual(boardCheck.rows, []);
  const open = await result("analyze", { file: boardFile, state: "Open", checks: ["occlusion", "text-overflow"] });
  assert.ok(open.rows.some(row => row.type === "occlusion" && row.targets.includes("Board.Diagram.source")));
  assert.ok(open.rows.some(row => row.type === "text-overflow" && row.targets.includes("Board.Diagram.caption")));
  const closed = await result("analyze", { file: boardFile, state: "Closed", checks: ["occlusion"] });
  assert.deepEqual(closed.rows, []);
  const alignment = await result("layout", {
    file: boardFile, baseRevision: boardCheck.revision, operation: "align", edge: "top",
    targets: ["Board.Diagram.source", "Board.Diagram.target"],
  });
  assert.equal(await readFile(boardFile, "utf8"), boardSource);
  assert.match((await result("render", {
    proposalId: alignment.proposalId, target: "Board.Diagram.link",
  })).markup, /M40 25 L130 25/);
  const aligned = await result("apply", { proposalId: alignment.proposalId });
  const distribution = await result("layout", {
    file: boardFile, baseRevision: aligned.revision, operation: "distribute", direction: "horizontal", gap: 16,
    targets: ["Board.Diagram.source", "Board.Diagram.target", "Board.Diagram.third"],
  });
  assert.match((await result("render", {
    proposalId: distribution.proposalId, target: "Board.Diagram.link",
  })).markup, /M40 25 L56 25/);

  const groupFile = join(directory, "groups.lloom");
  await writeFile(groupFile, `region Groups (100, 100) {
    layer Main {
      group inBounds (-10, -10) { rect (12, 12, 10, 10) }
      group empty (-10, -10) {}
      group outside (-20, 10) {
        rect (-2, 0, 10, 12)
        group nested (10, -5) { circle (5, 5, 5) }
      }
      group beyondEdge (95, 95) { rect (0, 0, 10, 10) }
    }
    portal Menu (-20, -20, 20, 20) {
      group insidePortal (-5, -5) { rect (5, 5, 20, 20) }
    }
  }`);
  const groupCheck = await result("check", { file: groupFile });
  assert.deepEqual(groupCheck.rows.map(({ target, code, box }) => ({ target, code, box })), [
    { target: "Groups.Main.outside", code: "out-of-bounds", box: [-22, 5, 22, 17] },
    { target: "Groups.Main.beyondEdge", code: "out-of-bounds", box: [95, 95, 10, 10] },
  ]);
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
