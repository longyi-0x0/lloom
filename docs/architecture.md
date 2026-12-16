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
  Gallery -. 设计稿导入 .-> Example["apps/gallery/docs/panel.rgw"]
  Design -. 示例与设计稿加载 .-> Example
  Design -. 设计稿加载 .-> GallerySource["apps/gallery/docs/gallery.rgw"]
```

第三方渲染器和适配器可通过 [Core](../packages/core/README.md) 的公开模型与 [Extension API](../packages/extension-api/README.md) 接入。工具插件可通过 [Tools](../packages/tools/README.md) 注册表实现，核心仓库不依赖任何外部插件仓库。

## 构建、测试与发布

1. **安装依赖**：在仓库根目录运行 `npm ci`（需要 Node.js >= 22）。根 `workspaces` 已按构建依赖顺序排列。
2. **构建与测试**：
   - `npm run build`：构建全部工作区。
   - `npm run typecheck`：构建并执行全部 TypeScript 检查。
   - `npm test`：构建并运行 `test/*.test.cjs` 全部测试。
3. **打包**：先在根目录完成 `npm run build`，再执行 `npm pack --workspace <包名>` 生成 npm 归档。
4. **发布**：`main` 分支的变更会触发 GitHub Actions 验证。发布时需同步更新公共工作区版本、内部依赖版本及根锁文件，然后手动触发 [Publish to npm 工作流](https://github.com/longyi-0x0/lloom/actions/workflows/publish-npm.yml)（按依赖顺序发布未发布版本；`apps/gallery` 为私有工作区）。
5. **新包 Trusted Publishing**：新包首次发布需由拥有 npm scope 权限的维护者引导，随后在 npm 上为每个包配置 Trusted Publishing（GitHub 所有者 `longyi-0x0`、仓库 `lloom`、工作流 `publish-npm.yml`）。
