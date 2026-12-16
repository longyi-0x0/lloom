# lloom

lloom 用 UTF-8 文本定义可复用的 Region、图层和局部状态，提供设计语言与核心模型、原生 SVG 渲染器、命令行、MCP 服务、浏览器编辑器和组件画廊。设计文档的扩展名为 `.lloom`。

## 快速开始

需要 Node.js 22 或更新版本，以及 `package.json` 中 `packageManager` 指定的 pnpm 版本。若已安装 Corepack，可运行 `corepack enable` 启用 pnpm。在仓库根目录安装依赖、测试并运行 CLI：

```sh
pnpm install --frozen-lockfile
pnpm test
node apps/cli/cli.cjs check examples/02-buttons.lloom
node apps/cli/cli.cjs outline examples/02-buttons.lloom
node apps/cli/cli.cjs render examples/02-buttons.lloom > buttons.svg
```

生成局部补丁提案等更多命令见 [CLI 文档](apps/cli/README.md)。

## 在浏览器预览

运行 `pnpm run build` 后，从仓库根目录启动静态服务器（例如 `python3 -m http.server 4173 --bind 127.0.0.1`）：

- **Design 编辑器**：打开 [apps/design-web/](http://127.0.0.1:4173/apps/design-web/)，支持打开本地文档、编辑与下载，也可通过 `?document=design` 查看[编辑器自身设计稿](http://127.0.0.1:4173/apps/design-web/?document=design)。详见 [Design 文档](apps/design-web/README.md)。
- **Gallery 组件画廊**：打开 [apps/gallery-web/](http://127.0.0.1:4173/apps/gallery-web/)，扫描本地项目目录展示组件状态、源码与诊断，或导出离线 HTML。详见 [Gallery 文档](apps/gallery-web/README.md)。

## 文档导航

### 语言与示例

- [核心语法](docs/syntax/README.md)：Region、图层与状态、注解、Token、具名导入、图元、文本框和 Portal。
- [注解与应用约定](docs/annotations.md)：内建应用注解（`@page`、`@device`、`@entry`、`@gallery`）及自定义扩展说明。
- 可直接渲染的单文件与多文件示例见[示例目录](examples/README.md)。
- [lloom 文档技能](skills/lloom-document/SKILL.md)：面向 AI Agent 的 DSL 编写、局部补丁与渲染验收指南。

### 应用与开发包

- 工作区职责、依赖关系、构建与发布流程见[架构与开发指南](docs/architecture.md)。
- 在浏览器打开和编辑本地文档见 [Design App](apps/design-web/README.md)。
- 扫描本地项目或导出离线画廊见 [Gallery App](apps/gallery-web/README.md)。
- 在终端检查、查看大纲、渲染或生成补丁提案见 [CLI (`@lonyi/lloom-cli`)](apps/cli/README.md)。
- 配置 STDIO 服务或调用局部编辑工具见 [MCP (`@lonyi/lloom-mcp`)](apps/mcp/README.md)。
- 嵌入 Region、图层、状态与对象编辑器见 [Design UI (`@lonyi/lloom-design`)](packages/design/README.md)。
- 用宿主数据展示组件目录、预览、源码和诊断见 [Gallery UI (`@lonyi/lloom-gallery`)](packages/gallery/README.md)。
- [Core (`@lonyi/lloom-core`)](packages/core/README.md)：DSL 解析、文档模型、对象查询、页面索引与补丁提案。
- [SVG Renderer (`@lonyi/lloom-renderer-svg`)](packages/renderer-svg/README.md)：原生 SVG 合成、分层视图与取景渲染。
- [Extension API (`@lonyi/lloom-extension-api`)](packages/extension-api/README.md)：导入解析与 SVG 验证的宿主回调类型契约。
- [Tools (`@lonyi/lloom-tools`)](packages/tools/README.md)：协议无关的工具定义、JSON Schema 与注册表。

本仓库按 [MIT](LICENSE) 授权。
