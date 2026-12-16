# 架构与开发指南

## 工作区结构

```text
lloom/
├── packages/
│   ├── core/            # DSL 解析、文档与对象模型、状态解析、页面索引、补丁提案
│   ├── extension-api/   # 平台无关的宿主回调类型（ImportResolver、SvgValidator）
│   ├── renderer-svg/    # 原生 SVG 合成、分层与取景渲染
│   ├── cli/             # lloom 命令行入口
│   ├── tools/           # 协议无关的工具定义、JSON Schema 与注册表
│   └── mcp/             # MCP stdio 服务端与工具校验
├── apps/
│   ├── design/          # 浏览器设计编辑器与可嵌入 UI（设计稿位于 docs/）
│   └── gallery/         # 组件目录扫描、浏览器画廊与离线 HTML 导出（设计稿位于 docs/）
├── docs/
│   ├── syntax/          # 核心 DSL 语法
│   ├── annotations.md   # @page / @device / @entry / @gallery 注解规范
│   └── architecture.md  # 本文档
├── examples/            # 可直接渲染的单文件与多文件示例
├── skills/              # Agent Skills（lloom-document）
├── scripts/             # 工作区公共构建脚本
└── test/                # 自动化测试
```

## 包依赖关系

箭头从调用方指向被依赖方。`core` 对 `extension-api` 仅存在类型依赖；`tools` 与 `extension-api` 均可在无平台依赖的环境中使用。

```mermaid
graph TD
  Design["apps/design"] --> Core
  Design --> SVG["renderer-svg"]
  Gallery["apps/gallery"] --> Core
  Gallery --> SVG
  CLI["cli"] --> Core
  CLI --> SVG
  SVG --> Core["core"]
  Core -. 类型 .-> API["extension-api"]
  MCP["mcp"] --> Tools["tools"]
  MCP --> SDK["MCP SDK"]
  MCP --> Core
  MCP --> SVG
  Gallery -. 设计稿导入 .-> Example["apps/gallery/docs/panel.lloom"]
  Design -. 示例与设计稿加载 .-> Example
  Design -. 设计稿加载 .-> GallerySource["apps/gallery/docs/gallery.lloom"]
```

第三方渲染器和适配器可通过 [Core](../packages/core/README.md) 的公开模型与 [Extension API](../packages/extension-api/README.md) 接入。工具插件可通过 [Tools](../packages/tools/README.md) 注册表实现，核心仓库不依赖任何外部插件仓库。

## 构建、测试与发布

1. **安装依赖**：在仓库根目录运行 `pnpm install --frozen-lockfile`（需要 Node.js >= 22）。`pnpm-workspace.yaml` 定义工作区，内部依赖通过 `workspace:*` 连接。
2. **构建与测试**：
   - `pnpm run build`：按依赖顺序构建全部工作区。
   - `pnpm run typecheck`：构建并执行全部 TypeScript 检查。
   - `pnpm test`：构建并运行 `test/*.test.cjs` 全部测试。
3. **打包**：先在根目录完成 `pnpm run build`，再执行 `pnpm --dir <工作区目录> pack` 生成 npm 归档。pnpm 会在归档中把 `workspace:*` 替换为本地依赖的具体版本。
4. **发布**：基础包为 `@lonyi/lloom-extension-api`、`@lonyi/lloom-core`、`@lonyi/lloom-renderer-svg` 和 `@lonyi/lloom-cli`。MCP 发布 `@lonyi/lloom-mcp` 及其依赖 `@lonyi/lloom-tools`。把版本更新推送到 `main` 后，[Publish to npm 工作流](https://github.com/longyi-0x0/lloom/actions/workflows/publish-npm.yml) 会先运行测试，再按依赖顺序发布尚未发布的版本。pnpm 会跳过已发布的版本和私有工作区。
5. **首次发布**：有 `@lonyi` 发布权限的维护者登录 npm 后，从仓库根目录运行 `pnpm -r publish --access public`。包创建后，在 npm 上为每个包配置 Trusted Publishing（GitHub 所有者 `longyi-0x0`、仓库 `lloom`、工作流 `publish-npm.yml`），并勾选 `Allow npm publish`。
