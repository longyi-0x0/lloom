import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { build } from "esbuild";

const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

export async function verifyEditor(browser) {
  const root = process.cwd();
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      const file = resolve(root, "." + (path.endsWith("/") ? path + "index.html" : path));
      if (!file.startsWith(root + sep)) throw Error("Invalid test path");
      const data = await readFile(file);
      res.writeHead(200, { "content-type": mime[extname(file)] ?? "text/plain" });
      res.end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const page = await browser.newPage();
  try {
    const url = `http://127.0.0.1:${server.address().port}/apps/design/`;
    await verifyWave(page, url);
    await verifySingleSurface(page, url);
    await page.goto(url + "?example=trails");
    await page.getByRole("button", { name: /设计 发现路线 · 桌面/ }).dblclick();
    const preview = page.locator(".project-device-frame[data-renderer=canvas]");
    await preview.waitFor();
    const canvasImage = await preview.screenshot({ animations: "disabled" });
    await page.getByRole("button", { name: "图层", exact: true }).click();
    await page.getByRole("button", { name: /Discover/ }).click();
    await page.getByRole("button", { name: "编辑所选图层", exact: true }).click();
    const artboard = page.locator(".rw-design-artboard[data-renderer=canvas]");
    await artboard.waitFor();
    const box = await artboard.boundingBox();
    const x = box.x + box.width * .45;
    const y = box.y + box.height * .32;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 17, y + 9, { steps: 4 });
    await page.mouse.up();
    const undo = page.getByRole("button", { name: "撤销", exact: true });
    await undo.click();
    const redo = page.getByRole("button", { name: "重做", exact: true });
    await redo.click();
    assert.ok(await undo.isEnabled());
    await page.goto(url + "?example=trails&renderer=svg");
    await page.getByRole("button", { name: /设计 发现路线 · 桌面/ }).dblclick();
    const legacy = page.locator(".project-device-frame[data-renderer=svg]");
    await legacy.locator("img").first().waitFor();
    const svgImage = await legacy.screenshot({ animations: "disabled" });
    if (process.env.LLOOM_PREVIEW_ARTIFACTS) {
      await writeFile(resolve(process.env.LLOOM_PREVIEW_ARTIFACTS, "preview-canvas.png"), canvasImage);
      await writeFile(resolve(process.env.LLOOM_PREVIEW_ARTIFACTS, "preview-svg.png"), svgImage);
    }
    const difference = await page.evaluate(async ([a, b]) => {
      async function read(data) {
        const image = new Image();
        image.src = "data:image/png;base64," + data;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
      }
      const [left, right] = await Promise.all([read(a), read(b)]);
      if (left.width !== right.width || left.height !== right.height) return 1;
      // Permit one pixel of edge movement from fractional scaling and text rasterization.
      function unmatched(from, to) {
        const { width, height } = from;
        let different = 0;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            const matches = j => Math.abs(from.data[i] - to.data[j]) <= 32
              && Math.abs(from.data[i + 1] - to.data[j + 1]) <= 32
              && Math.abs(from.data[i + 2] - to.data[j + 2]) <= 32;
            if (matches(i)) continue;
            let found = false;
            for (let sy = Math.max(0, y - 1); sy <= Math.min(height - 1, y + 1) && !found; sy++) {
              for (let sx = Math.max(0, x - 1); sx <= Math.min(width - 1, x + 1); sx++) {
                if (matches((sy * width + sx) * 4)) { found = true; break; }
              }
            }
            if (!found) different++;
          }
        }
        return different / (width * height);
      }
      return Math.max(unmatched(left, right), unmatched(right, left));
    }, [canvasImage.toString("base64"), svgImage.toString("base64")]);
    assert.ok(difference <= .01, "Main preview pixel difference: " + difference.toFixed(4));
    console.log("Design preview perceptual difference: " + (difference * 100).toFixed(2) + "%");
    const temp = await mkdtemp(join(tmpdir(), "lloom-project-"));
    try {
      const localPlugin = process.env.LLOOM_CODEX_PROJECT;
      if (!localPlugin) await createProjectFixture(temp);
      await verifyApplicationOverview(page, url, localPlugin || temp, Boolean(localPlugin));
    } finally {
      await rm(temp, { recursive: true });
    }
    await verifyVSCodeWebview(page);
    console.log("Design preview, pointer editing, undo/redo, SVG fallback and VS Code Webview passed");
  } finally {
    await page.close();
    await new Promise(resolve => server.close(resolve));
  }
}

async function verifySingleSurface(page, url) {
  await page.goto(url + "?example=trails");
  await page.getByLabel("分组方式").selectOption("platform");
  const desktop = page.locator(".application-platform-group").filter({
    has: page.getByRole("heading", { name: "桌面端", exact: true }),
  });
  assert.equal(await desktop.locator(".application-board").count(), 4);

  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "编辑工程配置", exact: true }).click();
  assert.equal(await dialog.getByText("桌面端", { exact: true }).count(), 1);
  await dialog.getByRole("button", { name: "取消", exact: true }).click();

  await page.getByRole("button", { name: /新建页面/ }).click();
  await dialog.getByLabel("页面名称").fill("新桌面页面");
  await dialog.getByLabel("视口").selectOption("桌面端");
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "创建页面", exact: true }).click();
  assert.match(await readFile(await (await download).path(), "utf8"), /@viewport\("桌面端"\)/);
  await desktop.getByRole("button", { name: /设计 新桌面页面 · 桌面端/ }).waitFor();

  await page.getByRole("button", { name: "流程", exact: true }).click();
  await page.getByLabel("流程平台与空间").selectOption("桌面端");
  await page.getByRole("button", { name: /运行/ }).click();
  await dialog.getByLabel("起始页面").selectOption("路线详情");
  await dialog.getByRole("button", { name: /开始运行/ }).click();
  const runtime = page.locator(".application-runtime");
  await runtime.getByRole("button", { name: "返回发现", exact: true }).click();
  await runtime.locator('[aria-label="发现路线"]').waitFor();
}

async function verifyWave(page, url) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  const rail = page.locator(".application-rail");
  const grouping = page.getByLabel("分组方式");
  await grouping.waitFor();
  assert.equal((await rail.boundingBox()).y, 0);
  assert.equal((await rail.boundingBox()).height, 900);
  assert.equal(await grouping.inputValue(), "page");
  assert.equal(await page.locator(".application-board").count(), 11);
  await grouping.selectOption("platform");
  assert.deepEqual(await rail.locator("summary small").allTextContents(), ["11", "8", "2"]);
  assert.deepEqual(await page.locator(".application-platform-group h3").allTextContents(), ["主窗口", "菜单栏弹窗", "桌面小组件"]);
  const player = page.getByRole("button", { name: /设计 .*正在播放 · 桌面端 \/ 主窗口/ });
  const search = rail.getByRole("searchbox");
  await search.fill("桌面小组件");
  assert.match(await rail.getByRole("navigation").innerText(), /桌面端[\s\S]*桌面小组件[\s\S]*正在播放/);
  assert.doesNotMatch(await rail.getByRole("navigation").innerText(), /主窗口|菜单栏弹窗/);
  await search.clear();
  await player.click();
  await grouping.selectOption("page");
  assert.equal(await player.getAttribute("aria-pressed"), "true");
  await player.dblclick();
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  await page.getByRole("button", { name: "对照全部状态", exact: true }).click();
  assert.equal(await page.locator(".project-preview-frames .project-device-frame").count(), 3);
  await page.getByRole("button", { name: "退出状态对照", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "暂停", exact: true }).getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: "流程", exact: true }).click();
  await page.getByLabel("流程平台与空间").selectOption("桌面端/菜单栏弹窗");
  assert.equal(await page.locator(".application-flow .application-board").count(), 2);
  await page.getByRole("button", { name: /运行/ }).click();
  const launch = page.getByRole("dialog");
  await launch.getByRole("radio", { name: /菜单栏弹窗/ }).check();
  assert.equal(await launch.getByLabel("起始页面").locator("option").count(), 2);
  await launch.getByRole("button", { name: /开始运行/ }).click();
  await page.getByRole("button", { name: "查看队列", exact: true }).click();
  await page.getByRole("button", { name: "切换歌曲", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("button", { name: "流程", exact: true }).getAttribute("aria-pressed"), "true");
}

async function createProjectFixture(path) {
  const device = x => ({ width: 1180, height: 682, background: "./host.svg",
    viewport: { x, y: 56, width: 966 - x, height: 626 } });
  const { viewport, ...side } = device(300);
  const surfaces = { 对话侧窗: { ...side, viewports: {
    default: viewport,
    actions: { x: 18, y: 560, width: 264, height: 48 },
  } }, 独立窗口: device(0) };
  const pages = ["组件画廊", "项目画布"].flatMap((page, i) =>
    Object.keys(surfaces).map((device, j) => `@page("文件视图/${page}")
@viewport("Codex/${device}${device === "对话侧窗" ? "/default" : ""}")
region Page${i}${j} {
  layer Default { rect bg (0, 0, 100%, 100%) { fill: #ffffff } }
  layer Compare { rect bg (0, 0, 100%, 100%) { fill: #e9efff } }
  default state Default { Default }
  state Compare { Compare }
  on click Default.bg -> expand
}`));
  pages.unshift(`@page("文件视图/组件画廊")
@viewport("Codex/对话侧窗/actions")
region ConfirmActions {
  layer Main { rect action (0, 0, 100%, 100%) { fill: #265cdb } }
  state Confirm "确认" { Main }
}`);
  const sideCanvas = { surface: "对话侧窗", page: "文件视图/组件画廊" };
  const windowCanvas = { surface: "独立窗口", page: "文件视图/组件画廊" };
  const flows = [
    { from: sideCanvas, to: windowCanvas, event: "expand", label: "展开窗口" },
    { from: windowCanvas, to: sideCanvas, label: "返回侧窗" },
  ];
  const config = { name: "Codex 插件", platforms: { Codex: { surfaces, flows } } };
  await Promise.all([
    writeFile(join(path, "lloom.design.json"), JSON.stringify(config)),
    writeFile(join(path, "files.lloom"), pages.join("\n\n")),
    writeFile(join(path, "host.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1180 682"><rect width="1180" height="682" fill="#dce2e9"/></svg>'),
  ]);
}

async function verifyApplicationOverview(page, url, directory, localPlugin) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "打开工程…", exact: true }).click();
  await (await chooser).setFiles(directory);
  await page.getByText("Codex 插件", { exact: true }).waitFor();
  await page.getByRole("button", { name: "应用到画布", exact: true }).click();
  const boards = page.locator(".application-board");
  await boards.last().waitFor();
  assert.equal(await boards.count(), localPlugin ? 6 : 4);
  assert.equal(await page.locator(".application-run-controls span").innerText(), "已保存");
  assert.equal(await page.getByLabel("分组方式").inputValue(), "page");
  const save = async name => {
    if (process.env.LLOOM_PREVIEW_ARTIFACTS)
      await page.screenshot({ path: resolve(process.env.LLOOM_PREVIEW_ARTIFACTS, name + ".png") });
  };
  await save("application-overview");
  if (!localPlugin) {
    await page.getByRole("button", { name: /新建页面/ }).click();
    const dialog = page.getByRole("dialog");
    assert.deepEqual(await dialog.locator("option").evaluateAll(options => options.map(option => option.value)),
      ["", "Codex/对话侧窗/default", "Codex/对话侧窗/actions", "Codex/独立窗口"]);
    await page.keyboard.press("Escape");
  }
  await page.getByRole("button", { name: "仅看内容", exact: true }).click();
  assert.equal(await page.locator(".project-device-background").count(), 0);
  await save("application-pages-only");
  await page.getByRole("button", { name: "显示宿主", exact: true }).click();
  await page.getByLabel("分组方式").selectOption("platform");
  const galleryBoard = page.getByRole("button", { name: /设计 .*组件画廊 · Codex \/ 对话侧窗/ });
  await galleryBoard.dblclick();
  const frame = page.locator(".application-preview .project-device-frame");
  const viewport = frame.locator(".project-device-viewport").first();
  await viewport.locator("[data-renderer=canvas]").waitFor();
  const [host, content] = await Promise.all([frame.boundingBox(), viewport.boundingBox()]);
  const scale = host.width / 1180;
  for (const [actual, expected] of [
    [content.x - host.x, 300], [content.y - host.y, 56], [content.width, 666], [content.height, 626],
  ]) assert.ok(Math.abs(actual - expected * scale) < 1);
  await save("application-device");
  if (!localPlugin) {
    const picker = page.locator(".application-viewport-select");
    await picker.selectOption("actions");
    assert.equal(await picker.inputValue(), "actions");
    await picker.selectOption("default");
    const auxiliary = frame.locator('[data-viewport="actions"]');
    await auxiliary.locator("[data-renderer=canvas]").waitFor();
    const box = await auxiliary.boundingBox();
    for (const [actual, expected] of [
      [box.x - host.x, 18], [box.y - host.y, 560], [box.width, 264], [box.height, 48],
    ]) assert.ok(Math.abs(actual - expected * scale) < 1);
    await page.locator('[data-thumbnail="Confirm"]').click();
    await page.getByRole("button", { name: "图层", exact: true }).click();
    await page.getByLabel("内容区", { exact: true }).selectOption("actions");
    await page.getByText("ConfirmActions / 确认", { exact: true }).waitFor();
    await save("application-multiple-viewports");
    await page.getByRole("button", { name: "关闭图层", exact: true }).click();
  }
  await page.getByRole("button", { name: "仅看内容", exact: true }).click();
  if (localPlugin) await page.getByText("内容区 666 × 626 · 原点 (0, 0)", { exact: true }).waitFor();
  else {
    await frame.locator('[data-viewport="actions"]').waitFor();
    assert.equal(await frame.locator(".project-device-background").count(), 0);
  }
  await frame.locator("canvas:visible").first().waitFor();
  await save("application-content");
  await page.locator('[data-thumbnail="Compare"]').click();
  await page.locator(".application-surface-select").selectOption("Codex/独立窗口");
  assert.equal(await page.locator('[data-thumbnail="Compare"]').getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: "对照全部状态", exact: true }).click();
  assert.equal(await page.locator(".project-preview[data-mode=compare] .project-device-frame").count(), localPlugin ? 5 : 2);
  await page.getByRole("button", { name: "‹ 全景", exact: true }).click();
  assert.equal(await boards.count(), localPlugin ? 6 : 4);
  assert.equal(await page.locator(".application-board[aria-pressed=true]").evaluate(button => button === document.activeElement), true);
  await page.getByRole("button", { name: "编辑工程配置", exact: true }).click();
  const input = page.getByRole("textbox", { name: "工程配置 JSON" });
  const config = JSON.parse(await input.inputValue());
  const side = config.platforms.Codex.surfaces["对话侧窗"];
  const rect = side.viewport ?? side.viewports.default;
  rect.x = 301;
  rect.width = 900;
  await input.fill(JSON.stringify(config));
  assert.equal(await page.getByRole("button", { name: "应用到画布", exact: true }).isDisabled(), true);
  if (localPlugin) {
    await page.getByRole("button", { name: "取消", exact: true }).click();
    await page.getByRole("button", { name: /设计 对话\/消息内预览 · Codex \/ 消息预览/ }).dblclick();
    await page.getByText("内容区 764 × 316 · X 48 · Y 98", { exact: true }).waitFor();
    await viewport.locator("[data-renderer=canvas]").waitFor();
    await save("application-conversation");
    await page.getByRole("button", { name: "‹ 全景", exact: true }).click();
    await page.getByRole("button", { name: /设计 对话\/工具结果预览 · Codex \/ 工具结果/ }).dblclick();
    await page.getByText("内容区 740 × 210 · X 60 · Y 229", { exact: true }).waitFor();
    await viewport.locator("[data-renderer=canvas]").waitFor();
    await save("application-tool-result");
  } else {
    await page.getByRole("button", { name: "取消", exact: true }).click();
    await page.getByRole("button", { name: "流程", exact: true }).click();
    await page.getByLabel("流程平台与空间").selectOption("Codex/对话侧窗");
    assert.equal(await page.locator(".application-flow .application-board").count(), 2);
    await page.getByText("展开窗口 · 独立窗口", { exact: true }).waitFor();
    await page.getByRole("button", { name: /运行/ }).click();
    const launch = page.getByRole("dialog");
    await launch.getByLabel("运行视口").selectOption("actions");
    await launch.getByRole("button", { name: /开始运行/ }).click();
    const runtime = page.locator(".application-runtime");
    assert.equal(await runtime.locator('[data-runtime-area="actions"]').evaluate(area => area === document.activeElement), true);
    await runtime.locator('[data-runtime-area="default"]').click();
    await runtime.getByText(/Codex \/ 独立窗口/).waitFor();
    await runtime.getByRole("button", { name: "返回侧窗 · 对话侧窗" }).click();
    await runtime.getByText(/Codex \/ 对话侧窗/).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "全景", exact: true }).click();
    await page.getByRole("button", { name: /新建页面/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("页面名称").fill("工具条");
    await dialog.getByLabel("视口").selectOption("Codex/对话侧窗/actions");
    const download = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "创建页面" }).click();
    const source = await readFile(await (await download).path(), "utf8");
    assert.ok(source.includes('@viewport("Codex/对话侧窗/actions")'));
    await page.getByRole("button", { name: /设计 工具条 · Codex \/ 对话侧窗 · 264 × 48/ }).waitFor();
  }
}

async function verifyVSCodeWebview(page) {
  const bundle = await build({ entryPoints: ["apps/design/src/project-vscode.ts"], outdir: "out",
    bundle: true, format: "iife", write: false });
  await page.goto("about:blank");
  await page.setContent('<main></main><div class="project-message"><span id="project-status"></span><button id="open-config"></button></div><div class="design-project project-config-host"></div>');
  await page.evaluate(() => {
    window.vscodeMessages = [];
    window.acquireVsCodeApi = () => ({ postMessage: message => window.vscodeMessages.push(message) });
  });
  await page.addStyleTag({ content: bundle.outputFiles.find(f => f.path.endsWith(".css")).text });
  await page.addScriptTag({ content: bundle.outputFiles.find(f => f.path.endsWith(".js")).text });
  const [config, source] = await Promise.all(["lloom.design.json", "trails.lloom"].map(file =>
    readFile("examples/design-project/" + file, "utf8")));
  await page.evaluate(({ config, source }) => {
    window.testProjectSources = [["trails.lloom", source]];
    window.postMessage({ type: "project", config, sources: window.testProjectSources, overlays: [] });
  }, { config, source });
  const canvas = page.getByLabel("应用画布", { exact: true });
  await canvas.waitFor();
  assert.equal(await canvas.locator(".application-board").count(), 9);
  await page.getByLabel("分组方式").selectOption("platform");
  const navigation = page.locator(".application-nav");
  assert.deepEqual(await navigation.locator("summary small").allTextContents(), ["4", "4", "1"]);
  assert.equal(await navigation.locator("details > button").count(), 9);
  assert.equal(await canvas.locator(".application-platform-group h3").count(), 0);
  const filter = page.getByRole("searchbox");
  await filter.fill("中控大屏");
  const vehicle = navigation.getByRole("button");
  assert.equal(await vehicle.count(), 1);
  assert.equal(await vehicle.innerText(), "路线地图");
  await vehicle.click();
  assert.equal(await vehicle.getAttribute("aria-pressed"), "true");
  assert.equal(await canvas.locator('.application-board[aria-pressed="true"]').count(), 1);
  await filter.clear();
  await page.getByRole("button", { name: "打开工程…", exact: true }).click();
  await page.getByRole("button", { name: "编辑工程配置", exact: true }).click();
  const input = page.getByRole("textbox", { name: "工程配置 JSON" });
  const revisedConfig = JSON.stringify({ ...JSON.parse(config), name: "山野行迹测试" });
  await input.fill(revisedConfig);
  await page.getByRole("button", { name: "保存并应用", exact: true }).click();
  await page.waitForFunction(() => window.vscodeMessages.some(message => message.type === "saveConfig"));
  const save = await page.evaluate(() => window.vscodeMessages.find(message => message.type === "saveConfig"));
  assert.deepEqual(save, { type: "saveConfig", original: config, draft: revisedConfig });
  await page.evaluate(config => {
    window.postMessage({ type: "configSaved" });
    window.postMessage({ type: "project", config, sources: window.testProjectSources, overlays: [] });
  }, revisedConfig);
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByRole("button", { name: /设计 发现路线 · 桌面/ }).dblclick();
  await page.locator(".project-device-frame[data-renderer=canvas]").waitFor();
  await page.getByRole("button", { name: "图层", exact: true }).click();
  await page.getByRole("button", { name: "打开源码", exact: true }).click();
  const messages = await page.evaluate(() => window.vscodeMessages);
  assert.ok(messages.some(message => message.type === "openProject"));
  assert.ok(messages.some(message => message.type === "openSource" && message.path === "trails.lloom"));
}
