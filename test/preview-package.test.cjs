const assert = require("node:assert/strict");
const { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } = require("node:fs");
const { spawnSync } = require("node:child_process");
const { join, resolve } = require("node:path");
const { tmpdir } = require("node:os");
const { test } = require("node:test");
const { chromium } = require("playwright");
const { executePackage, startSnapshotGallery, packDesign } = require("../packages/preview-runner/dist/index.cjs");
const fixture = resolve(__dirname, "../conformance/preview");
const web = existsSync(chromium.executablePath());
const swift = process.platform === "darwin" && spawnSync("xcrun", ["--find", "swiftc"]).status === 0;
const address = "controls.lloom#Button";

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "lloom-package-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("package check sends identical design inputs to independent implementations", { skip: !web }, async t => {
  const root = temp(t);
  let inputs;
  for (const runner of ["react", "vue", ...(swift ? ["swift"] : [])]) {
    const result = await executePackage({ action: "check", package: join(fixture, runner), output: join(root, runner) });
    assert.equal(result.runner, runner);
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(result.cases.map(c => c.state), ["Default", "Disabled"]);
    assert.deepEqual(result.cases.map(c => c.observedEvents?.length), [1, 0], JSON.stringify(result.cases));
    for (const c of result.cases) {
      assert.equal(c.behavior.status, "passed");
      assert.equal(c.constraints[0].status, "passed");
      assert.match(c.inputId, /^[0-9a-f]{64}$/);
      assert.equal(c.visual.status, "review");
    }
    const ids = result.cases.map(c => c.inputId);
    inputs ??= ids;
    assert.deepEqual(ids, inputs);
  }
  const negative = await executePackage({ action: "check", address, package: join(fixture, "vue"),
    state: "Disabled", output: join(root, "negative") });
  assert.equal(negative.cases[0].behavior.status, "unverified");
  const modal = await executePackage({ action: "render", package: join(fixture, "react"),
    address: "controls.lloom#Modal", state: "Open", output: join(root, "modal") });
  assert.equal(modal.cases[0].capture.height, 108, JSON.stringify(modal.cases));
  assert.equal(modal.cases[0].size.height, 40);
});

test("snapshot gallery captures on demand, reuses state evidence and opens a live frame", { skip: !web }, async t => {
  const gallery = await startSnapshotGallery({ package: join(fixture, "react"), address });
  t.after(() => gallery.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  let requests = 0;
  page.on("request", request => { if (/\/(snapshots|recapture)\//.test(request.url())) requests++; });
  await page.goto(gallery.url.replace(/#.*/, ""));
  await page.getByRole("link", { name: "按钮 2" }).first().waitFor();
  assert.equal(requests, 0);
  await page.goto(gallery.url);
  await page.getByText("实现快照 · react").waitFor();
  assert.equal(requests, 1);
  assert.equal(await page.locator("iframe").count(), 0);
  assert.equal(await page.getByRole("img", { name: "实现", exact: true }).count(), 2);
  await page.locator("nav").getByRole("link", { name: "默认" }).click();
  await page.getByRole("button", { name: "叠加" }).click();
  await page.getByRole("slider").waitFor();
  assert.equal(requests, 1);
  await page.getByRole("button", { name: "差异" }).click();
  await page.getByRole("img", { name: "像素差异" }).waitFor();
  await page.getByRole("button", { name: "重新采集" }).click();
  await page.getByText("实现快照 · react").waitFor();
  assert.equal(requests, 2);
  const popup = page.context().waitForEvent("page");
  await page.getByRole("button", { name: "实时预览" }).click();
  const live = await popup;
  live.setDefaultTimeout(15000);
  await live.frameLocator("iframe").getByRole("button", { name: "确定" }).click();
  await live.getByText("submit × 1").waitFor();
  assert.equal(new URL(live.url()).hash.includes("state=Default"), true);
  await live.close();
  await page.close();
});

test("design package exports enumerate the design scope and reject stale or external evidence", async t => {
  const root = temp(t);
  const design = join(root, "node_modules/@test/controls");
  const nested = join(root, "src/features");
  mkdirSync(design, { recursive: true });
  mkdirSync(nested, { recursive: true });
  writeFileSync(join(design, "package.json"), JSON.stringify({
    name: "@test/controls", exports: { "./lloom.catalog.json": { import: "./dist/lloom.catalog.json" } },
  }));
  writeFileSync(join(design, "controls.lloom"), readFileSync(join(fixture, "controls.lloom")));
  await packDesign({ root: design, output: join(design, "dist/lloom.catalog.json") });
  writeFileSync(join(design, "unpublished.lloom"), "@gallery region Private (10, 10) { layer L {} }");
  writeFileSync(join(root, "lloom.package.json"), JSON.stringify({
    version: 1, design: "@test/controls", runner: { command: process.execPath, args: ["mock.cjs"] },
  }));
  writeFileSync(join(root, "mock.cjs"), `
    require("node:readline").createInterface({input:process.stdin}).on("line",l=>{
      const {id,method,params} = JSON.parse(l);
      const result = {
        describe:{protocolVersion:1,id:"mock",capabilities:{list:true,render:true}},
        list:{implementations:[{id:"one",design:"controls.lloom#Button",states:["Disabled"]}]},
        render:{inputId: params.state==="Default" ? "stale" : params.inputId,revision:"one",image:"/tmp/not-ours.png"},
        close:{}
      }[method];
      console.log(JSON.stringify({jsonrpc:"2.0",id,result}));
    });
  `);
  const input = { package: nested, output: join(root, "evidence") };
  const result = await executePackage({ ...input, action: "list" });
  assert.deepEqual(result.components.map(c => c.design), [address]);
  await assert.rejects(executePackage({ ...input, action: "inspect", address: "unpublished.lloom#Private" }), /outside catalog/);
  await assert.rejects(executePackage({ ...input, action: "inspect", address: "../controls.lloom#Button" }), /design-root/);
  const check = await executePackage({ ...input, action: "check" });
  assert.equal(check.passed, false);
  assert.match(check.cases[0].error, /Stale input/);
  assert.match(check.cases[1].error, /relative PNG/);
});
