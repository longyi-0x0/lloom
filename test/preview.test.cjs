const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { test } = require("node:test");
const { chromium } = require("playwright");
const { executePreview } = require("../packages/preview-runner/dist/index.cjs");

const fixture = resolve(__dirname, "../conformance/preview");
const cli = resolve(__dirname, "../apps/cli/dist/cli.cjs");
const isBrowserInstalled = () => existsSync(chromium.executablePath());
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "lloom-test-preview-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("discovers explicit named Previews without importing their modules", async t => {
  const root = temp(t);
  const source = 'region Button (16, 16) { layer L {} state Default { L } state Off { L } }';
  cpSync(fixture, root, { recursive: true });
  writeFileSync(join(root, "other.lloom"), source);
  writeFileSync(join(root, "react/other.lloom.ts"), `
    import { definePreview as preview } from "@lonyi/lloom-react";
    throw new Error("index must not evaluate this");
    const local = preview({design: "../other.lloom#Button", component: null, states: {Off: {}, Typo: {}}});
    export { local as Secondary };
    export const Dynamic = preview({design: someValue, component: null});
    export const Alternate = preview({design: "../controls.lloom#Button", component: null});
  `);
  const target = { name: "react", roots: [join(root, "react")] };
  const inventory = await executePreview({ action: "list", root, targets: [target, { name: "missing", roots: [] }] });
  assert.equal(inventory.components.length, 1);
  assert.equal(inventory.components[0].name, "按钮");
  assert.deepEqual(inventory.components[0].group, ["基础控件", "操作"]);
  assert.deepEqual(inventory.cases.map(row => row.mapping), [
    "ambiguous", "ambiguous", "missing-implementation", "missing-implementation",
  ]);
  assert.deepEqual(inventory.coverage.missing.states, { mapped: 0, required: 2 });
  assert.equal(inventory.diagnostics[0].code, "invalid-preview");
  assert.equal(inventory.diagnostics[0].export, "Dynamic");

  const hidden = await executePreview({ action: "inspect", root, address: "./other.lloom#Button", targets: [target] });
  assert.deepEqual(hidden.cases.map(row => [row.state, row.mapping, row.candidate.id]), [
    ["Default", "missing-state", "other.lloom.ts#Secondary"],
    ["Off", "present", "other.lloom.ts#Secondary"],
  ]);
  assert.ok(hidden.diagnostics.some(issue => issue.code === "unknown-state"));
  assert.deepEqual(hidden.coverage.react.states, { mapped: 1, required: 2 });
  assert.equal(hidden.components[0].candidates.react.length, 1);
  assert.ok(!hidden.components[0].candidates.react.some(candidate => candidate.module === "controls.lloom.tsx"));
});

test("resolves import-only package exports from the original Preview module", async t => {
  const root = temp(t);
  const app = join(root, "app");
  const design = join(app, "node_modules/@team/design");
  mkdirSync(join(design, "src"), { recursive: true });
  writeFileSync(join(design, "package.json"), JSON.stringify({
    name: "@team/design", version: "1.2.0", exports: { "./*.lloom": { import: "./src/*.lloom" } },
  }));
  const file = join(design, "src/button.lloom");
  writeFileSync(file, readFileSync(join(fixture, "controls.lloom")));
  writeFileSync(join(app, "widget.lloom.tsx"), `
    import { definePreview } from "@lonyi/lloom-react";
    export const Widget = definePreview({design: "@team/design/button.lloom#Button", render: () => null});
  `);
  const targets = [{ name: "app", roots: [app] }];
  const result = await executePreview({ action: "list", root: app, targets });
  assert.equal(result.components[0].file, realpathSync(file));
  assert.equal(result.components[0].package.version, "1.2.0");
  assert.deepEqual(result.coverage.app.states, { mapped: 1, required: 2 });
  writeFileSync(file, readFileSync(file, "utf8").replace("#604bef", "#112233"));
  const next = await executePreview({ action: "list", root: app, targets });
  assert.notEqual(next.components[0].snapshot, result.components[0].snapshot);
});

test("CLI check fails for missing targets and preserves the expected states", t => {
  const output = temp(t);
  const result = spawnSync(process.execPath, [cli, "preview", "check", "--root", fixture, "--output", output,
    "--target", "missing=" + join(output, "missing"), "--json"], { encoding: "utf8" });
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.passed, false);
  assert.deepEqual(report.cases.map(row => [row.state, row.mapping]), [
    ["Default", "missing-implementation"], ["Disabled", "missing-implementation"],
  ]);
  assert.equal(report.diagnostics[0].code, "missing-target");
  assert.ok(existsSync(report.gallery));
});

test("captures React and Vue in Chromium and opens offline report views", { skip: !isBrowserInstalled() }, async t => {
  const output = temp(t);
  const report = await executePreview({
    action: "compare", address: "./controls.lloom#Button", root: fixture, output,
    targets: ["react", "vue"].map(name => ({ name, roots: [join(fixture, name)] })),
  });
  assert.deepEqual(report.diagnostics, []);
  assert.equal(report.cases.length, 4);
  for (const row of report.cases) {
    assert.equal(row.execution, "captured", row.error);
    assert.equal(row.behavior.status, "passed");
    assert.equal(row.constraints[0].status, "passed");
    assert.equal(row.capture.width, 120);
    assert.equal(row.capture.height, 40);
    assert.equal(row.observedEvents.filter(event => event.name === "submit").length, row.state === "Default" ? 1 : 0);
    assert.ok(row.visual.bounds.width > 0);
    for (const image of Object.values(row.visual.images))
      assert.equal(readFileSync(join(report.report, "..", image)).subarray(1, 4).toString(), "PNG");
  }

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
  const failures = [];
  page.on("pageerror", error => failures.push(error.message));
  await page.goto(pathToFileURL(report.gallery).href + "#file=controls.lloom&region=Button");
  const overview = page.locator(".lloom-fidelity-comparisons");
  await overview.getByRole("img", { name: "实现", exact: true }).first().waitFor();
  assert.equal(await overview.getByRole("img", { name: "设计", exact: true }).count(), 2);
  assert.equal(await overview.getByRole("img", { name: "实现", exact: true }).count(), 2);
  assert.match(await page.locator(".lloom-fidelity").textContent(), /状态映射 2 \/ 2/);
  await overview.getByRole("link", { name: "默认", exact: true }).click();
  await overview.waitFor({ state: "detached" });
  await page.getByRole("img", { name: "设计", exact: true }).waitFor();
  await page.getByLabel("实现目标").selectOption("vue");
  await page.getByRole("button", { name: "叠加", exact: true }).click();
  await page.getByRole("slider", { name: "实现透明度" }).fill("30");
  assert.equal(await page.locator(".lloom-fidelity-overlay").evaluate(element => getComputedStyle(element).opacity), "0.3");
  await page.getByRole("button", { name: "差异", exact: true }).click();
  await page.getByRole("img", { name: "像素差异" }).waitFor();
  assert.equal(await page.getByRole("slider").count(), 0);
  await page.getByRole("link", { name: "设计稿", exact: true }).click();
  assert.equal(await page.locator(".lloom-fidelity").count(), 0);
  await page.getByRole("link", { name: "对照", exact: true }).click();
  await page.getByRole("img", { name: "像素差异" }).waitFor();
  await page.getByRole("link", { name: "源码", exact: true }).click();
  assert.match(await page.locator("pre").textContent(), /region Button/);
  assert.deepEqual(failures, []);
});

test("keeps behavior failures, missing mappings and timeouts independent", { skip: !isBrowserInstalled() }, async t => {
  const root = temp(t);
  mkdirSync(join(root, "react"), { recursive: true });
  cpSync(join(fixture, "controls.lloom"), join(root, "controls.lloom"));
  cpSync(join(fixture, "react"), join(root, "react"), { recursive: true });
  symlinkSync(resolve(__dirname, "../node_modules"), join(root, "node_modules"), "dir");
  const file = join(root, "react/controls.lloom.tsx");
  const source = readFileSync(file, "utf8");
  writeFileSync(file, source.replace("<Button disabled={args.disabled}", "<Button disabled={false}"));
  const options = { root, output: root, targets: [{ name: "react", roots: [join(root, "react")] }] };
  const broken = await executePreview({ ...options, action: "check" });
  assert.equal(broken.passed, false);
  assert.equal(broken.cases.find(row => row.state === "Disabled").behavior.status, "failed");
  assert.equal(broken.cases.find(row => row.state === "Default").behavior.status, "passed");

  writeFileSync(file, source.replace('onPress={() => emit("submit")}', 'onPress={() => {}}'));
  const listener = await executePreview({ ...options, action: "compare", address: "./controls.lloom#Button" });
  assert.deepEqual(listener.cases.find(row => row.state === "Disabled").behavior.unconfirmedListeners, ["submit"]);
  assert.equal(listener.cases.find(row => row.state === "Disabled").constraints[0].status, "unverified");

  writeFileSync(file, source.replace("Default: {", "Default: { play: () => new Promise(() => {}),"));
  const timed = await executePreview({ ...options, action: "compare", address: "./controls.lloom#Button", timeout: 2500 });
  assert.equal(timed.cases[0].execution, "timeout", timed.cases[0].error);
  assert.equal(timed.cases[1].execution, "captured", timed.cases[1].error);
});

test("example renders explicit non-gallery inputs and a Switch reached through real input", { skip: !isBrowserInstalled() }, async t => {
  for (const region of ["Input", "Switch"]) {
    const result = await executePreview({
      action: "compare", address: "./controls.lloom#" + region, root: fixture, output: temp(t),
      targets: [{ name: "react", roots: [join(fixture, "react")] }],
    });
    assert.ok(result.cases.length);
    assert.ok(result.cases.every(row => row.behavior?.status === "passed"), JSON.stringify(result.cases));
    if (region === "Switch") {
      const active = result.cases.find(row => row.state === "Active");
      assert.ok(active.observedEvents.some(event => event.phase === "play" && event.payload === true));
    }
  }
});

test("the built CLI provides inspect without a browser", () => {
  const output = execFileSync(process.execPath, [cli, "preview", "inspect", "./controls.lloom#Input",
    "--root", fixture, "--json"], { encoding: "utf8" });
  const result = JSON.parse(output);
  assert.equal(result.components[0].states[0].id, null);
  assert.equal(result.components[0].inputs.props.label, "姓名");
});

test("captures the entire design portal and reports a displaced implementation", { skip: !isBrowserInstalled() }, async t => {
  const root = temp(t);
  cpSync(fixture, root, { recursive: true });
  symlinkSync(resolve(__dirname, "../node_modules"), join(root, "node_modules"), "dir");
  const run = () => executePreview({
    action: "compare", root, output: root, address: "./controls.lloom#Modal",
    targets: [{ name: "react", roots: [join(root, "react")] }],
  });
  const baseline = await run();
  const open = baseline.cases.find(row => row.state === "Open");
  assert.equal(open.execution, "captured", open.error);
  assert.equal(open.size.height, 40);
  assert.equal(open.capture.height, 108);
  assert.equal(open.visual.overflow, false);
  assert.equal(open.play.status, "passed");
  const css = join(root, "react/theme.css");
  writeFileSync(css, readFileSync(css, "utf8").replace("top: 48px", "top: 52px"));
  const altered = await run();
  const offset = altered.cases.find(row => row.state === "Open");
  assert.equal(offset.execution, "captured", offset.error);
  assert.equal(offset.visual.overflow, true);
  assert.equal(offset.visual.status, "review");
  assert.ok(offset.visual.diffRatio > open.visual.diffRatio);
  assert.ok(offset.visual.bounds.y >= 48);
});

test("focuses the real GalleryCard inside its parent composition", { skip: !isBrowserInstalled() }, async t => {
  const result = await executePreview({
    action: "run", state: "Overview",
    root: resolve(__dirname, "../packages/ui/docs"),
    address: "./gallery.lloom#GalleryView",
    targets: [{ name: "browser", roots: [join(fixture, "gallery")] }],
    instance: "GalleryView.Overview.content.Controls.items.Content.card7",
    selector: '.card[href*="file=panel.lloom"][href*="region=Button"]',
    output: temp(t),
  });
  const [row] = result.cases;
  assert.equal(row.execution, "captured", row.error);
  assert.deepEqual(row.geometry.expected, [312, 543, 272, 184]);
  assert.deepEqual(row.geometry.observed, row.geometry.expected);
  assert.equal(row.geometry.status, "passed");
  assert.equal(row.visual.status, "review");
  assert.equal(row.capture.width, 272);
  assert.equal(row.capture.height, 184);
});

test("Design preserves the workbench and opens the independent gallery URL", { skip: !isBrowserInstalled() }, async t => {
  const { createServer } = require("node:http");
  const { readFile } = require("node:fs/promises");
  const repo = resolve(__dirname, "..");
  const requests = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    requests.push(url.pathname);
    const relative = url.pathname + (url.pathname.endsWith("/") ? "index.html" : "");
    const file = resolve(repo, "." + relative);
    const type = {
      html: "text/html", css: "text/css", js: "application/javascript", lloom: "text/plain",
      json: "application/json", svg: "image/svg+xml",
    }[file.split(".").at(-1)];
    if (type && ["apps", "examples"].some(root => file.startsWith(join(repo, root) + "/"))) {
      try {
        response.setHeader("Content-Type", type);
        response.end(await readFile(file));
        return;
      } catch {}
    }
    response.writeHead(404).end();
  });
  await new Promise(ready => server.listen(0, "127.0.0.1", ready));
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
  {
    const route = "/apps/design/gallery/";
    await page.goto(origin + route + "#file=controls.lloom&region=Button&state=Disabled");
    await page.locator('input[webkitdirectory]').setInputFiles(fixture);
    await page.getByRole("heading", { name: "禁用", exact: true }).waitFor();
    await page.getByRole("link", { name: "源码", exact: true }).click();
    assert.match(page.url(), /state=Disabled&view=source/);
    await page.goBack();
    await page.getByRole("link", { name: "预览", exact: true }).waitFor();
    assert.match(page.url(), /state=Disabled$/);
  }
  assert.ok(requests.includes("/apps/design/dist/gallery.js"));
  assert.ok(!requests.includes("/apps/design/dist/index.js"));

  await page.goto(origin + "/apps/design/");
  const board = page.getByRole("button", { name: /^设计 探索与播放\/发现/ }).first();
  await board.click();
  await page.getByRole("button", { name: "放大", exact: true }).click();
  assert.equal(await page.locator(".application-zoom output").textContent(), "43%");
  await page.getByRole("button", { name: "画廊", exact: true }).click();
  await page.getByRole("heading", { name: "Discover", exact: true }).waitFor();
  await page.getByRole("button", { name: "返回工作台", exact: true }).click();
  assert.equal(await page.locator(".application-zoom output").textContent(), "43%");
  assert.equal(await board.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator(".application-gallery").evaluate(element => document.activeElement === element), true);
  await board.dblclick();
  await page.locator('[data-layer-node="Discover.Content"]').click();
  const instance = page.locator('[data-layer-node="Discover.Content.art22_112"]');
  await instance.click();
  await page.getByRole("button", { name: "画廊", exact: true }).click();
  await page.getByRole("heading", { name: "Cover0", exact: true }).waitFor();
  await page.getByRole("button", { name: "返回工作台", exact: true }).click();
  assert.equal(await instance.getAttribute("aria-pressed"), "true");
});

test("builds distributable previews and captures installed packages without their source modules",
  { skip: !isBrowserInstalled() }, async t => {
  const root = temp(t);
  const design = join(root, "design");
  const implementation = join(root, "implementation");
  const consumer = join(root, "consumer");
  const modules = join(root, "node_modules");
  mkdirSync(design, { recursive: true });
  mkdirSync(join(modules, "@team"), { recursive: true });
  mkdirSync(join(modules, "@lonyi"), { recursive: true });
  mkdirSync(consumer);
  cpSync(join(fixture, "controls.lloom"), join(design, "controls.lloom"));
  writeFileSync(join(design, "package.json"), JSON.stringify({
    name: "@team/design", version: "1.2.0", files: ["controls.lloom"],
    exports: { "./controls.lloom": { import: "./controls.lloom" } },
  }));
  symlinkSync(design, join(modules, "@team/design"), "dir");
  for (const name of ["@lonyi/lloom-react", "react", "react-dom"])
    symlinkSync(resolve(__dirname, "../node_modules", name), join(modules, name), "dir");
  cpSync(join(fixture, "react"), implementation, { recursive: true });
  mkdirSync(join(implementation, "source"));
  for (const name of ["controls.lloom.tsx", "modal.lloom.tsx", "controls.tsx", "modal.tsx"]) {
    const contents = readFileSync(join(implementation, name), "utf8");
    writeFileSync(join(implementation, "source", name), contents.replaceAll("controls.lloom#", "@team/design/controls.lloom#"));
    rmSync(join(implementation, name));
  }
  writeFileSync(join(implementation, "package.json"), JSON.stringify({
    name: "@team/components", version: "2.3.0", files: ["dist"],
    dependencies: { "@team/design": "1.2.0" },
  }));
  const packed = await executePreview({
    action: "pack", root: design, targets: [{ name: "react", roots: [implementation] }],
  });
  assert.equal(packed.passed, true, JSON.stringify(packed.diagnostics));
  assert.equal(packed.entries.length, 4);
  assert.ok(packed.entries.some(entry => entry.css));

  const tarballs = [design, implementation].map(cwd => execFileSync("npm", ["pack", "--silent", "--ignore-scripts",
    "--pack-destination", root], { cwd, encoding: "utf8" }).trim());
  writeFileSync(join(consumer, "package.json"), '{"private":true}');
  execFileSync("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund",
    ...tarballs.map(file => join(root, file))], { cwd: consumer, encoding: "utf8" });

  const installed = join(consumer, "node_modules/@team/components");
  assert.equal(existsSync(join(installed, "source")), false);
  const report = await executePreview({
    action: "compare", root: consumer, address: "@team/design/controls.lloom#Modal", output: root,
    targets: [{ name: "release", roots: [installed] }],
  });
  const open = report.cases.find(row => row.state === "Open");
  assert.equal(open.execution, "captured", open.error);
  assert.equal(open.capture.height, 108);
  assert.equal(open.visual.overflow, false);
  assert.equal(open.play.status, "passed");
  assert.equal(open.candidate.module, "source/modal.lloom.tsx");
  assert.equal(open.candidate.implementation.version, "2.3.0");
  assert.equal(report.components[0].package.version, "1.2.0");
});

test("checks slots from a real parent instead of substituting design artwork", { skip: !isBrowserInstalled() }, async t => {
  const root = resolve(fixture, "../preview-slots");
  const report = await executePreview({
    action: "run", root, address: "./cards.lloom#SlotCases", output: temp(t),
    targets: [{ name: "react", roots: [root] }],
    instance: "SlotCases.Content.filled", selector: '[data-testid="named"]',
  });
  const [row] = report.cases;
  assert.equal(row.execution, "captured", row.error);
  assert.equal(row.behavior.status, "passed");
  assert.equal(row.behavior.checks.length, 5);
  assert.deepEqual(row.geometry.observed, [0, 220, 360, 200]);
  assert.equal(row.geometry.status, "passed");
});

test("repository galleries mount only local interactive components", { skip: !isBrowserInstalled() }, async t => {
  const { startGallery } = require("../packages/preview-runner/dist/index.cjs");
  await assert.rejects(startGallery({ root: fixture, implementation: fixture }), /one implementation/);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const [directory, source] of [["react", "React · controls.lloom.tsx#ButtonPreview"], ["vue", "Vue · actions.lloom.ts#Confirm"]]) {
    const gallery = await startGallery({ root: fixture, implementation: join(fixture, directory) });
    t.after(() => gallery.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    await page.goto(gallery.url);
    await page.getByText(source, { exact: true }).waitFor();
    assert.equal(await page.getByRole("combobox").count(), 0);
    assert.equal(await page.locator("iframe").count(), 2);
    const active = page.frameLocator('iframe[title="默认 · 实时组件"]').getByRole("button");
    const disabled = page.frameLocator('iframe[title="禁用 · 实时组件"]').getByRole("button");
    assert.equal(await disabled.isDisabled(), true);
    await active.click();
    await page.getByText("submit × 1", { exact: true }).waitFor();
    await page.getByRole("link", { name: "设计稿", exact: true }).click();
    await page.locator("iframe").first().waitFor({ state: "detached" });
    await page.getByRole("link", { name: "源码", exact: true }).click();
    await page.locator("pre").waitFor();
    assert.equal(await page.locator("iframe").count(), 0);
    await page.close();
  }
  const gallery = await startGallery({ root: fixture, implementation: join(fixture, "react"), address: "./controls.lloom#Switch" });
  t.after(() => gallery.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.goto(gallery.url);
  const toggle = page.frameLocator("iframe").last().getByRole("switch");
  await page.frameLocator("iframe").last().locator('[aria-checked="true"]').waitFor();
  await toggle.click();
  await page.getByText("change × 1").waitFor();
  assert.equal(await toggle.getAttribute("aria-checked"), "false");
  await page.close();
});

test("portable evidence uses the design inventory, validates input IDs and derives assertion results", async t => {
  const output = temp(t);
  const design = { root: fixture, address: "./controls.lloom#Button" };
  const inputs = await executePreview({ ...design, action: "export" });
  assert.deepEqual(inputs.components[0].group, ["基础控件", "操作"]);
  assert.deepEqual(inputs.cases.map(row => row.state), ["Default", "Disabled"]);
  assert.equal(inputs.cases[0].props.label, "确定");
  const evidence = join(output, "evidence.json");
  // Synthetic equal pixels exercise the comparator. Native rendering is tested separately.
  const rows = inputs.cases.map(({ design, inputId, state, png, constraints }) => ({
    design, inputId, state, png, events: state === "Default" ? ["submit"] : [],
    checks: [{ assertion: "count", event: "submit", expected: state === "Default" ? 1 : 0, constraint: constraints[0].id }],
  }));
  const check = (cases, extra) => {
    writeFileSync(evidence, JSON.stringify({ schemaVersion: 1, target: "desktop", revision: "a1", cases }));
    return executePreview({ ...design, action: "check", evidence, output, ...extra });
  };
  const matched = await check(rows);
  assert.equal(matched.passed, true, JSON.stringify(matched.cases));
  assert.equal(matched.cases[0].visual.pixels, 0);
  const missing = await check(rows.slice(0, 1));
  assert.equal(missing.passed, false);
  assert.equal(missing.cases[1].mapping, "missing-state");
  assert.deepEqual(missing.coverage.desktop.states, { mapped: 1, required: 2 });
  assert.equal((await check([])).cases[0].mapping, "missing-implementation");
  const failed = await check([{ ...rows[0], events: ["submit", "submit"] }, rows[1]]);
  assert.equal(failed.cases[0].behavior.status, "failed");
  assert.equal(failed.cases[0].constraints[0].status, "failed");
  assert.equal(failed.cases[1].behavior.status, "passed");
  const stale = await check(rows, { width: 110 });
  assert.match(stale.cases[0].error, /Stale evidence/);
  const invalid = await check([{ ...rows[0], png: "invalid" }, rows[1]]);
  assert.equal(invalid.cases[0].execution, "failed");
  assert.equal(invalid.cases[1].execution, "captured");
  await assert.rejects(check([rows[0], rows[0]]), /Duplicate evidence/);
});

test("macOS implementation captures an AppKit control without a browser", {
  skip: process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0,
}, t => {
  const result = JSON.parse(execFileSync(join(fixture, "swift/preview.sh"), ["--output", temp(t), "--json"], { encoding: "utf8" }));
  assert.deepEqual(result.targets, ["macOS"]);
  assert.deepEqual(result.cases.map(row => row.observedEvents.length), [1, 0]);
  for (const row of result.cases) {
    assert.equal(row.environment.browser, undefined);
    assert.equal(row.behavior.status, "passed");
    assert.equal(row.capture.width, 120);
    assert.equal(row.capture.height, 40);
    assert.ok(row.visual.diffRatio < 0.25);
  }
});
