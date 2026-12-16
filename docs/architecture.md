# 架构与开发指南

## 工作区职责

`apps/` 下的工作区提供独立的运行入口。Design 管理浏览器页面、本地文档读取和下载。Gallery 管理目录选择、文件扫描、组件数据生成和离线导出。CLI 和 MCP 分别面向终端和 STDIO 客户端，通过 npm 分发。

`packages/` 下的工作区提供可组合的能力。Core 提供 DSL 与文档模型，Renderer SVG 负责 SVG 渲染，Extension API 定义宿主契约，Tools 提供协议无关的工具定义。Design UI 和 Gallery UI 分别提供编辑和展示组件。两个 UI 包都可按公开的 JavaScript、类型与 CSS 入口独立嵌入。

可嵌入界面的设计稿放在 [Design UI](../packages/design/docs/editor.lloom) 和 [Gallery UI](../packages/gallery/docs/gallery.lloom) 的 `docs/` 下。[Design Web](../apps/design-web/docs/lloom.lloom) 和 [Gallery Web](../apps/gallery-web/docs/gallery.lloom) 的入口稿通过具名导入组装这些 Region，再加入各自的文件栏或项目操作。Gallery UI 设计稿引用 [发布面板示例](../examples/panel.lloom)，它也是 Design Web 的默认文档。

## 从旧目录迁移

| 旧位置 | 现在的位置 |
| --- | --- |
| `packages/cli/` | `apps/cli/`，npm 包名和 `lloom` 命令保持兼容 |
| `packages/mcp/` | `apps/mcp/`，npm 包名和 `lloom-mcp` 命令保持兼容 |
| `packages/design-ui/` | `packages/design/`，公开入口为 `@lonyi/lloom-design` 和 `@lonyi/lloom-design/ui.css` |
| `packages/gallery-ui/` | `packages/gallery/`，公开入口为 `@lonyi/lloom-gallery` 和 `@lonyi/lloom-gallery/ui.css` |
| `apps/design/` | `apps/design-web/`，应用工作区名为 `@lonyi/lloom-design-web` |
| `apps/gallery/` | `apps/gallery-web/`，应用工作区名为 `@lonyi/lloom-gallery-web` |
| `apps/gallery/docs/panel.lloom` | `examples/panel.lloom`，供 Gallery UI 设计稿和 Design Web 默认页共用 |

MCP 在应用中公开 `createLloomServer()` 和 `createLocalToolRegistry()`，支持已有的自定义注册表调用方式。

## 依赖关系

箭头从调用方指向被依赖方。Core 对 Extension API 使用类型依赖。Gallery App 将解析和渲染结果交给 Gallery UI。

```mermaid
graph TD
  Design["apps/design-web"] --> DesignUI["packages/design"]
  DesignUI --> Core["packages/core"]
  DesignUI --> SVG["packages/renderer-svg"]
  Gallery["apps/gallery-web"] --> GalleryUI["packages/gallery"]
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
  Core -. 类型 .-> API["packages/extension-api"]
```

第三方渲染器和适配器可通过 [Core](../packages/core/README.md) 的公开模型与 [Extension API](../packages/extension-api/README.md) 接入。工具插件可以使用 [Tools](../packages/tools/README.md) 中的注册表。

## 构建、测试与发布

1. 在仓库根目录运行 `pnpm install --frozen-lockfile`。需要 Node.js 22 或更新版本。工作区依然由 `pnpm-workspace.yaml` 的 `apps/*` 和 `packages/*` 匹配，内部依赖通过 `workspace:*` 连接。
2. `pnpm run build` 按依赖顺序构建。TypeScript 包生成 ESM、CommonJS 和对应声明，两个 UI 包另外生成 `ui.css`。两个浏览器应用将公开包入口打包到各自的 `dist/`，继续通过仓库根目录的静态服务器访问。
3. `pnpm run typecheck` 构建并检查全部 TypeScript 工作区。`pnpm test` 构建并运行 `test/*.test.cjs`。开发时可从根目录运行 `pnpm --filter '@lonyi/lloom-design-web...' run build` 或 `pnpm --filter '@lonyi/lloom-gallery-web...' run build`，同时构建指定应用及其工作区依赖。
4. 构建后运行 `pnpm --dir <工作区目录> pack` 生成 npm 归档。pnpm 会在归档中将 `workspace:*` 替换为依赖版本。CLI 应用打包原生脚本，MCP 同时打包 STDIO 入口和程序化 API。
5. 推送版本更新到 `main` 后，工作流先运行测试，再按依赖顺序发布尚未发布的公开版本。公开工作区包含 Design UI（`@lonyi/lloom-design`）和 Gallery UI（`@lonyi/lloom-gallery`）。Design App 和 Gallery App 为私有工作区。[Publish to npm 工作流](https://github.com/longyi-0x0/lloom/actions/workflows/publish-npm.yml)
6. 有 `@lonyi` 发布权限的维护者可在构建工作区后首次发布两个 UI 包。包创建后，分别配置 npm Trusted Publishing（GitHub 所有者 `longyi-0x0`、仓库 `lloom`、工作流 `publish-npm.yml`），启用 `Allow npm publish`。

```sh
pnpm --dir packages/design publish --access public
pnpm --dir packages/gallery publish --access public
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
│   ├── design-web/
│   │   ├── docs/
│   │   │   └── lloom.lloom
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
│   │   │   ├── index.cts
│   │   │   ├── index.ts
│   │   │   └── local-tools.ts
│   │   ├── package.json
│   │   ├── README.md
│   │   ├── server.mjs
│   │   └── tsconfig.json
│   └── design-documents.mjs
├── docs/
│   ├── syntax/
│   │   ├── elements.md
│   │   ├── file.md
│   │   ├── README.md
│   │   ├── region.md
│   │   ├── rendering.md
│   │   └── tokens.md
│   ├── annotations.md
│   └── architecture.md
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
│   ├── panel.lloom
│   └── README.md
├── packages/
│   ├── core/
│   │   ├── src/
│   │   │   ├── document.cjs
│   │   │   ├── index.cts
│   │   │   ├── index.ts
│   │   │   ├── layer-edit.cjs
│   │   │   ├── objects.cjs
│   │   │   ├── patch.cjs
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
│   └── lloom-document/
│       ├── references/
│       │   ├── composition.md
│       │   ├── editing.md
│       │   └── verification.md
│       └── SKILL.md
├── test/
│   ├── core.test.cjs
│   ├── gallery.test.cjs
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
