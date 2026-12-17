# @lonyi/lloom-mcp

lloom 的 Model Context Protocol (MCP) 服务端，基于 `@lonyi/lloom-tools` 自动发现工具并按 JSON Schema 校验输入输出。

## 在 MCP 客户端安装

需要 Node.js 22 或更新版本。在支持通过命令启动 STDIO 服务的 MCP 客户端中，将命令设为 `npx`，参数设为 `-y` 和 `@lonyi/lloom-mcp`。使用 `mcpServers` 配置格式的客户端可以粘贴以下配置。

```json
{
  "mcpServers": {
    "lloom": {
      "command": "npx",
      "args": ["-y", "@lonyi/lloom-mcp"]
    }
  }
}
```

Codex CLI 使用同一个 STDIO 启动命令。

```sh
codex mcp add lloom -- npx -y @lonyi/lloom-mcp
```

服务在客户端所在的机器上读写 `.lloom` 文件。向工具传入绝对路径可以避免客户端工作目录不同导致的路径解析问题。MCP Registry 使用仓库中的 [server.json](https://github.com/longyi-0x0/lloom/blob/main/server.json) 描述安装方式。

## 从源码启动服务

在仓库根目录运行 `pnpm run build` 后，执行以下命令启动 stdio 服务（默认注册全部 8 项本地工具，调用名称带 `lloom.` 前缀）：

```sh
node apps/mcp/server.mjs
```

本地工具接受 `.lloom` 文件路径。相对文件路径以服务进程的工作目录为准；文档内的相对导入以声明导入的文件所在目录为准。

## 工具使用工作流

1. 首次编写 `.lloom` 时调用 `guide`，获取可直接保存的最小模板、验证步骤及参考链接。
2. 使用 `outline` 或 `query` 定位对象，再用 `inspect` 读取属性和分段源码，保留返回的 `revision` 和对象 `target`。
3. 使用 `propose` 提交 1 至 100 个有序操作。默认返回 `proposalId` 和操作摘要，设置 `includeSource: true` 可同时返回完整草稿。
4. 向 `check` 和 `render` 传入 `proposalId` 查看草稿（也可传入 `file` 查看当前文件）。`render` 默认返回 SVG；指定 `format: "png"` 时返回 MCP 图片（预览最长边 1600 像素）。
5. 对照同一 Region 的多个状态时，向 `render` 传入 Region 路径和 `states: ["Default", "Expanded"]`（或 `states: "all"` 按声明顺序查看全部状态；省略路径时选择入口 Region）。默认每页 4 个状态，可通过 `nextOffset` 翻页；同一次选择的各页共享画布范围和缩放比例，并返回相对于首个状态的图层增减与顺序变化。
6. 用户授权写回后，调用 `apply` 提交提案。若原文件或已导入文件在生成提案后发生变化，服务会要求重新读取并生成提案。单个服务进程保留最近 8 份尚未使用的提案。
7. 默认交付可编辑的 `.lloom` 文件链接。用户可以通过 lloom 的 VS Code 扩展或 [Design Web](../design-web/README.md) 打开预览。需要在 [Gallery](../gallery-web/README.md) 中浏览的 Region 可以用 `@gallery` 收录。渲染用于视觉检查，按用户需求导出 PNG、SVG 或离线画廊 HTML。

## 自定义工具服务端

应用的 npm 入口也提供 `createLloomServer()` 与 `createLocalToolRegistry()`。宿主可以复用默认工具实现，或将自定义的 `ToolRegistry` 交给 MCP 服务端。工具定义、Schema 和注册表由 [Tools](../../packages/tools/README.md) 提供。

```js
import { ToolRegistry, toolDefinitions } from "@lonyi/lloom-tools";
import { createLloomServer } from "@lonyi/lloom-mcp";

export function createPluginServer(renderFromPlugin) {
  const registry = new ToolRegistry();
  registry.register(toolDefinitions.render, renderFromPlugin);
  return createLloomServer(registry);
}
```
