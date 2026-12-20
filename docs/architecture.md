# 架构与开发指南

修改语言行为前，请先读[语言设计原则](language-design.md)。[语法手册](syntax/README.md)描述当前支持的写法，[注解与应用约定](annotations.md)说明 Core 和宿主的分工。

## 工作区职责

`apps/` 下的工作区提供独立的运行入口。Design Web 管理浏览器页面、本地文档读取和下载。Gallery 管理目录选择、文件读取、浏览器导航和离线导出。CLI 和 MCP 分别面向终端和 STDIO 客户端，通过 npm 分发。

[Design](../apps/design/README.md) 在 `apps/design/` 中统一维护浏览器编辑器、产品设计稿和[桌面架构](../apps/design/docs/guides/architecture.md)。规划中的 Tauri 桌面版在本机运行 Agent，网页版登录后使用云端工程和云端 Agent。两端共享画布与编辑器。

`packages/` 下的工作区提供可组合的能力。Core 提供 DSL 与文档模型，[Scene](scene.md) 将文档编译成包含实例、图层和浮层的场景图，Drawing 将场景转换成通用绘制指令，Canvas 与 SVG 可消费这些指令，Extension API 定义宿主契约，Tools 提供协议无关的工具定义。UI 提供 SVG 图片、3D 分层预览、旋转控制、画廊目录生成和画廊视图，通过 JavaScript、类型声明和 CSS 入口发布。

UI 包附带[编辑器设计稿](../packages/ui/docs/editor.lloom)、[画廊设计稿](../packages/ui/docs/gallery.lloom)和[面板示例](../packages/ui/docs/panel.lloom)。Design Web 与 Gallery Web 分别维护自己的页面布局，Gallery Web 也提供离线入口。VS Code 扩展使用自己的紧凑布局和主题变量。

## 从旧目录迁移

| 旧位置 | 现在的位置 |
| --- | --- |
| `packages/cli/` | `apps/cli/`，npm 包名和 `lloom` 命令保持兼容 |
| `packages/mcp/` | `apps/mcp/`，npm 包名和 `lloom-mcp` 命令保持兼容 |
| `apps/design-web/` | `apps/design/`，私有工作区 `@lonyi/lloom-design`。默认示例迁至 `examples/wave/` |
| `apps/gallery/` | `apps/gallery-web/`，应用工作区名为 `@lonyi/lloom-gallery-web` |
| `apps/gallery/docs/panel.lloom` | `packages/ui/docs/panel.lloom`，供 Gallery Web 设计稿和 Design Web 默认页共用 |

从源码构建 VS Code 插件时，项目画布入口已迁至 `apps/design/src/project-vscode.ts`。外部插件仓库的构建脚本也需要使用这个路径。「编辑器」平台的 VS Code 空间收录[工程画布](../apps/design/docs/hosts/vscode.lloom)和[单文件画廊](../apps/design/docs/hosts/vscode-gallery.lloom)。

MCP 在应用中公开 `createLloomServer()` 和 `createLocalToolRegistry()`，支持已有的自定义注册表调用方式。

## 依赖关系

箭头从调用方指向被依赖方。Core 对 Extension API 使用类型依赖。Gallery Web 通过 UI 包生成可序列化的预览数据。

```mermaid
graph TD
  Design["apps/design"] --> UI["packages/ui"]
  UI --> Core["packages/core"]
  UI --> SVG["packages/renderer-svg"]
  Gallery["apps/gallery-web"] --> UI
  Design --> Project["apps/design-project.cjs"]
  CLI --> Project
  Design --> Core
  Design --> SVG
  VSCode["VS Code Webview"] --> UI
  Gallery --> Core
  Gallery --> SVG
  CLI["apps/cli"] --> Core
  CLI --> SVG
  MCP["apps/mcp"] --> Core
  MCP --> SVG
  MCP --> Tools["packages/tools"]
  MCP --> SDK["MCP SDK"]
  MCP --> Resvg["@resvg/resvg-js"]
  SVG --> Core
  Design --> Canvas["packages/renderer-canvas"]
  Canvas --> Drawing["packages/drawing"]
  SVG --> Drawing
  Drawing --> Scene["packages/scene"]
  SVG --> Scene
  Scene --> Core
  Core -. 类型 .-> API["packages/extension-api"]
```

Design Web 的主画布使用 Canvas2D。静态画廊和离线页面使用 SVG。第三方后端可实现 [Drawing Protocol v1](../spec/drawing/v1/README.md)，仓库提供 [Rust 实现](../native/renderer-rust/README.md)。适配器可通过 [Core](../packages/core/README.md) 的公开模型与 [Extension API](../packages/extension-api/README.md) 接入。工具插件可以使用 [Tools](../packages/tools/README.md) 中的注册表。

## 构建、测试与发布

1. 在仓库根目录运行 `pnpm install --frozen-lockfile`。需要 Node.js 22 或更新版本。工作区依然由 `pnpm-workspace.yaml` 的 `apps/*` 和 `packages/*` 匹配，内部依赖通过 `workspace:*` 连接。
2. `pnpm run build` 按依赖顺序构建。TypeScript 包生成 ESM、CommonJS 和对应声明，UI 包另外生成 `ui.css` 和 `gallery.css`。两个浏览器应用将公开包入口打包到各自的 `dist/`，继续通过仓库根目录的静态服务器访问。
3. `pnpm run typecheck` 构建并检查全部 TypeScript 工作区。`pnpm test` 构建并运行 `test/*.test.cjs`。开发时可从根目录运行 `pnpm --filter '@lonyi/lloom-design...' run build` 或 `pnpm --filter '@lonyi/lloom-gallery-web...' run build`，同时构建指定应用及其工作区依赖。
4. 构建后运行 `pnpm --dir <工作区目录> pack` 生成 npm 归档。pnpm 会在归档中将 `workspace:*` 替换为依赖版本。CLI 将命令入口和共享的工程配置解析代码打包为 `dist/cli.cjs`，MCP 同时打包 STDIO 入口和程序化 API。
5. 本地检验后推送版本更新到 `main`，工作流构建工作区，再按依赖顺序发布尚未发布的公开版本。共享 UI 的公开包名为 `@lonyi/lloom-ui`。Design App 和 Gallery App 为私有工作区。[Publish to npm 工作流](https://github.com/longyi-0x0/lloom/actions/workflows/publish-npm.yml)
6. 有 `@lonyi` 发布权限的维护者可在构建工作区后首次发布两个 UI 包。包创建后，分别配置 npm Trusted Publishing（GitHub 所有者 `longyi-0x0`、仓库 `lloom`、工作流 `publish-npm.yml`），启用 `Allow npm publish`。

```sh
pnpm --dir packages/ui publish --access public
```

## 完整源码树

下列目录树包括仓库文件，省略本地安装目录和构建产物。

```text
lloom/
├── .github/
│   └── workflows/
│       └── publish-npm.yml
├── apps/
│   ├── cli/
│   │   ├── cli.cjs
│   │   ├── package.json
│   │   └── README.md
│   ├── design/
│   │   ├── docs/
│   │   │   ├── guides/
│   │   │   ├── hosts/
│   │   │   ├── pages/
│   │   │   ├── shared/
│   │   │   └── index.lloom
│   │   ├── src/
│   │   │   └── index.js
│   │   ├── index.html
│   │   ├── package.json
│   │   └── README.md
│   ├── gallery-web/
│   │   ├── docs/
│   │   │   └── gallery.lloom
│   │   ├── src/
│   │   │   ├── browser-view.js
│   │   │   ├── design-preview.js
│   │   │   ├── index.js
│   │   │   ├── project.js
│   │   │   ├── static.js
│   │   │   └── styles.css
│   │   ├── design-preview.html
│   │   ├── export.mjs
│   │   ├── index.html
│   │   ├── package.json
│   │   └── README.md
│   ├── mcp/
│   │   ├── src/
│   │   │   ├── gallery.ts
│   │   │   ├── guide.ts
│   │   │   ├── index.cts
│   │   │   ├── index.ts
│   │   │   ├── layout.ts
│   │   │   ├── local-tools.ts
│   │   │   └── markdown.d.ts
│   │   ├── package.json
│   │   ├── README.md
│   │   ├── server.mjs
│   │   └── tsconfig.json
│   ├── design-documents.mjs
│   ├── design-project.cjs
│   └── design-project.d.cts
├── docs/
│   ├── plan/
│   ├── syntax/
│   │   ├── elements.md
│   │   ├── file.md
│   │   ├── README.md
│   │   ├── region.md
│   │   ├── rendering.md
│   │   └── tokens.md
│   ├── annotations.md
│   ├── architecture.md
│   ├── design-project.md
│   ├── language-design.md
│   ├── responsive-coordinates.md
│   ├── scene.md
│   └── skills.md
├── examples/
│   ├── 04-imports/
│   │   ├── actions.lloom
│   │   ├── button.lloom
│   │   └── tokens.lloom
│   ├── 01-landscape.lloom
│   ├── 02-buttons.lloom
│   ├── 03-reading-card.lloom
│   ├── 05-selector.lloom
│   ├── 06-trip.lloom
│   ├── 07-responsive.lloom
│   ├── 08-schedule.lloom
│   ├── 09-events.lloom
│   ├── 10-constraints.lloom
│   └── README.md
├── packages/
│   ├── core/
│   │   ├── src/
│   │   │   ├── connector.cjs
│   │   │   ├── coordinates.cjs
│   │   │   ├── document.cjs
│   │   │   ├── icons.cjs
│   │   │   ├── index.cts
│   │   │   ├── index.ts
│   │   │   ├── layer-edit.cjs
│   │   │   ├── metadata.cjs
│   │   │   ├── objects.cjs
│   │   │   ├── patch.cjs
│   │   │   ├── paths.cjs
│   │   │   ├── runtime.cjs
│   │   │   ├── runtime.d.cts
│   │   │   ├── state.cjs
│   │   │   └── types.ts
│   │   ├── package.json
│   │   ├── README.md
│   │   └── tsconfig.json
│   ├── design/
│   │   ├── docs/
│   │   │   └── editor.lloom
│   │   ├── src/
│   │   │   ├── canvas-controls.ts
│   │   │   ├── design-view.css
│   │   │   ├── design-view.ts
│   │   │   ├── editor.css
│   │   │   ├── editor.ts
│   │   │   ├── index.cts
│   │   │   ├── index.ts
│   │   │   ├── layer-view.css
│   │   │   ├── layer-view.ts
│   │   │   ├── references.css
│   │   │   ├── references.ts
│   │   │   └── styles.css
│   │   ├── package.json
│   │   ├── README.md
│   │   └── tsconfig.json
│   ├── extension-api/
│   │   ├── src/
│   │   │   ├── index.cts
│   │   │   └── index.ts
│   │   ├── package.json
│   │   ├── README.md
│   │   └── tsconfig.json
│   ├── gallery/
│   │   ├── docs/
│   │   │   └── gallery.lloom
│   │   ├── src/
│   │   │   ├── index.cts
│   │   │   ├── index.ts
│   │   │   └── styles.css
│   │   ├── package.json
│   │   ├── README.md
│   │   └── tsconfig.json
│   ├── scene/
│   │   ├── src/
│   │   │   ├── index.cts
│   │   │   ├── index.ts
│   │   │   └── primitives.ts
│   │   ├── package.json
│   │   ├── README.md
│   │   └── tsconfig.json
│   ├── renderer-svg/
│   │   ├── src/
│   │   │   ├── index.cts
│   │   │   ├── index.ts
│   │   │   ├── render-plan.d.ts
│   │   │   ├── render-plan.js
│   │   │   ├── render.d.ts
│   │   │   ├── render.js
│   │   │   └── types.ts
│   │   ├── package.json
│   │   ├── README.md
│   │   └── tsconfig.json
│   └── tools/
│       ├── src/
│       │   ├── index.cts
│       │   └── index.ts
│       ├── package.json
│       ├── README.md
│       └── tsconfig.json
├── scripts/
│   └── build-package.mjs
├── skills/
│   ├── lloom/
│   │   ├── agents/openai.yaml
│   │   ├── references/
│   │   │   ├── composition.md
│   │   │   └── project.md
│   │   └── SKILL.md
│   ├── lloom-design/
│   │   ├── agents/openai.yaml
│   │   ├── references/
│   │   │   ├── design.md
│   │   │   ├── editing.md
│   │   │   └── verification.md
│   │   └── SKILL.md
│   └── lloom-implement/
│       ├── agents/
│       │   └── openai.yaml
│       └── SKILL.md
├── test/
│   ├── coordinates.test.cjs
│   ├── core.test.cjs
│   ├── design-project.test.cjs
│   ├── gallery.test.cjs
│   ├── scene.test.cjs
│   └── tools-mcp.test.cjs
├── .gitignore
├── LICENSE
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
├── README.md
├── server.json
└── tsconfig.json
```
