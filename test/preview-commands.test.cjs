const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { createInterface } = require("node:readline");
const { test } = require("node:test");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");
const { createLloomServer } = require("@lonyi/lloom-mcp");

const cli = resolve(__dirname, "../apps/cli/dist/cli.cjs");
const resvg = require.resolve("@resvg/resvg-js", { paths: [resolve(__dirname, "../apps/mcp")] });
const address = "./controls.lloom#Button";
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "lloom-test-preview-commands-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const project = join(root, "implementation");
  const design = join(root, "design");
  mkdirSync(project);
  mkdirSync(design);
  writeFileSync(join(design, "controls.lloom"), `
    @gallery("Controls/Actions")
    region Button (8, 8) {
      prop label = "Go"
      layer Face { rect (0, 0, 8, 8) {fill: #f00} }
      default state Default { Face }
      state Disabled { Face }
    }
    @gallery("Other")
    region Badge (8, 8) { layer Face {} }
  `);
  writeFileSync(join(project, "lloom.package.json"), JSON.stringify({
    design: "../design",
    runner: { command: process.execPath, args: ["runner.cjs"] },
  }));
  writeFileSync(join(project, "runner.cjs"), String.raw`
    const { createServer } = require("node:http");
    const { appendFileSync, writeFileSync } = require("node:fs");
    const { join } = require("node:path");
    const { createInterface } = require("node:readline");
    const { Resvg } = require(${JSON.stringify(resvg)});
    const lines = createInterface({ input: process.stdin });
    const pendingServers = [];
    processRequests();
    async function processRequests() {
      for await (const line of lines) {
        const { id, method, params } = JSON.parse(line);
        appendFileSync("calls.jsonl", JSON.stringify({ method, params }) + "\n");
        let result;
        if (method === "describe") {
          result = { protocolVersion: 1, id: "commands-test", version: "1", capabilities: { list: true, render: true, verify: false, live: true } };
        } else if (method === "list") {
          result = { implementations: [{ id: "button", design: "controls.lloom#Button", states: ["Default", "Disabled"] }] };
        } else if (method === "render") {
          const { width, height } = params.box;
          const image = params.state + ".png";
          const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '"><rect width="100%" height="100%" fill="blue"/></svg>';
          writeFileSync(join(params.output, image), new Resvg(svg).render().asPng());
          result = { inputId: params.inputId, revision: "1", image, box: params.box, environment: { runner: "commands-test" } };
        } else if (method === "live") {
          const server = createServer((_request, response) => response.end("live preview"));
          await new Promise(resolve => server.listen(params.port ?? 0, "127.0.0.1", resolve));
          pendingServers.push(server);
          result = { url: "http://127.0.0.1:" + server.address().port + "/" };
        } else if (method === "close") {
          await Promise.all(pendingServers.map(server => new Promise(resolve => server.close(resolve))));
          result = {};
        } else throw new Error(method);
        console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
        if (method === "close") break;
      }
      lines.close();
      process.stdin.pause();
    }
  `);
  return { root, project, design, calls: join(project, "calls.jsonl") };
}

function invoke(project, args, status = 0) {
  const result = spawnSync(process.execPath, [cli, "preview", ...args], { cwd: project, timeout: 15_000 });
  assert.equal(result.status, status, result.error ?? result.stderr.toString());
  return result.stdout;
}

function assertPng(bytes) {
  assert.deepEqual(bytes.subarray(0, 8), pngSignature);
  // IEND must be the last chunk, including when stdout is sent directly to a file.
  assert.equal(bytes.subarray(-8, -4).toString(), "IEND");
}

test("Preview CLI filters coverage, packs designs, captures PNGs and reports strict failures", t => {
  const { root, project, design, calls } = setup(t);
  const list = JSON.parse(invoke(root, ["list", "--package", project, "--group", "Other", "--missing", "--json"]));
  assert.deepEqual(list.components.map(component => component.region), ["Badge"]);
  assert.equal(list.cases[0].mapping, "missing-implementation");
  const inspected = JSON.parse(invoke(project, ["inspect", address]));
  assert.deepEqual(inspected.cases.map(row => row.state), ["Default", "Disabled"]);
  const png = invoke(project, ["render", address, "--format", "png", "--width", "10", "--height", "12", "--props", '{"label":"Save"}']);
  assertPng(png);
  const capture = readFileSync(calls, "utf8").trim().split("\n").map(line => JSON.parse(line)).find(call => call.method === "render");
  assert.deepEqual(capture.params.size, { width: 10, height: 12 });
  assert.equal(capture.params.props.label, "Save");
  const output = join(root, "button.png");
  invoke(project, ["render", address, "--state", "Disabled", "--output", output]);
  assertPng(readFileSync(output));
  const shots = join(root, "shots");
  invoke(project, ["render", address, "--all-states", "--output", shots]);
  assert.equal(readdirSync(shots).filter(name => name.endsWith(".png")).length, 2);
  const comparison = join(root, "comparison.png");
  invoke(project, ["compare", address, "--output", comparison]);
  assertPng(readFileSync(comparison));
  const missing = JSON.parse(invoke(project, ["compare", "controls.lloom#Badge", "--json"], 1));
  assert.equal(missing.image, undefined);
  assert.equal(missing.cases[0].mapping, "missing-implementation");
  const check = JSON.parse(invoke(project, ["check", address, "--json", "--output", join(root, "check")], 1));
  assert.equal(check.passed, false);
  const gallery = join(root, "gallery.html");
  invoke(project, ["build", address, "--single-file", "--output", gallery]);
  assert.match(readFileSync(gallery, "utf8"), /data:image\/png;base64,/);
  const packed = spawnSync(process.execPath, [cli, "design", "pack", "--root", design], { encoding: "utf8" });
  assert.equal(packed.status, 0, packed.stderr);
  assert.deepEqual(JSON.parse(readFileSync(packed.stdout.trim(), "utf8")).files, ["controls.lloom"]);
});

test("Preview CLI serves snapshot and Runner live galleries on loopback", { timeout: 15_000 }, async t => {
  const { project } = setup(t);
  for (const args of [[address], ["live", address]]) {
    const child = spawn(process.execPath, [cli, "preview", ...args], { cwd: project, stdio: ["ignore", "pipe", "inherit"] });
    const closed = once(child, "close");
    t.after(() => child.kill());
    const output = createInterface({ input: child.stdout });
    const url = await Promise.race([
      once(output, "line").then(([line]) => line),
      closed.then(([code]) => { throw new Error("Gallery exited with code " + code); }),
    ]);
    assert.equal(new URL(url).hostname, "127.0.0.1");
    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.match(await response.text(), args[0] === "live" ? /live preview/ : /<html/);
    child.kill("SIGTERM");
    assert.deepEqual(await closed, [143, null]);
  }
});

test("Preview MCP gates Runner access and returns structured PNG results", async t => {
  const { project, root, calls } = setup(t);
  const server = createLloomServer();
  const client = new Client({ name: "test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  t.after(async () => {
    await client.close();
    await server.close();
  });
  const tools = (await client.listTools()).tools.map(tool => tool.name);
  const call = (action, args = {}) => client.callTool({
    name: "lloom.preview." + action, arguments: { package: project, address, ...args },
  });
  for (const action of ["list", "inspect", "render", "compare", "check"]) {
    assert.ok(tools.includes("lloom.preview." + action));
    const denied = await call(action);
    assert.equal(denied.isError, true);
    assert.match(denied.content[0].text, /trustImplementation/);
  }
  assert.equal(existsSync(calls), false);
  const list = await call("list", { trustImplementation: true });
  assert.ok(!list.isError, list.content[0].text);
  assert.deepEqual(list.structuredContent.components.map(component => component.region), ["Button"]);
  for (const action of ["render", "compare"]) {
    const output = join(root, action + ".png");
    const response = await call(action, { trustImplementation: true, output });
    assert.ok(!response.isError, response.content[0].text);
    assert.equal(response.structuredContent.image, output);
    assert.deepEqual(JSON.parse(response.content[0].text), JSON.parse(JSON.stringify(response.structuredContent)));
    assert.equal(response.content[1].mimeType, "image/png");
    assertPng(Buffer.from(response.content[1].data, "base64"));
  }
});
