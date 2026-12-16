# @lonyi/lloom-mcp

Lloom 的 Model Context Protocol (MCP) 服务端，基于 `@lonyi/lloom-tools` 自动发现工具并按 JSON Schema 校验输入输出。

## 启动本地服务

在仓库根目录运行 `pnpm run build` 后，执行以下命令启动 stdio 服务（默认注册全部 8 项本地工具，调用名称带 `lloom.` 前缀）：

```sh
node packages/mcp/server.mjs
```

本地工具接受 `.rgw` 或 `.fd` 文件路径。相对文件路径以服务进程的工作目录为准；文档内的相对导入以声明导入的文件所在目录为准。

## 工具使用工作流

1. 首次编写 `.rgw` 时调用 `guide`，获取可直接保存的最小模板、验证步骤及参考链接。
2. 使用 `outline` 或 `query` 定位对象，再用 `inspect` 读取属性和分段源码，保留返回的 `revision` 和对象 `target`。
3. 使用 `propose` 提交 1 至 100 个有序操作。默认返回 `proposalId` 和操作摘要，设置 `includeSource: true` 可同时返回完整草稿。
4. 向 `check` 和 `render` 传入 `proposalId` 查看草稿（也可传入 `file` 查看当前文件）。`render` 默认返回 SVG；指定 `format: "png"` 时返回 MCP 图片（预览最长边 1600 像素）。
5. 对照同一 Region 的多个状态时，向 `render` 传入 Region 路径和 `states: ["Default", "Expanded"]`（或 `states: "all"` 按声明顺序查看全部状态；省略路径时选择入口 Region）。默认每页 4 个状态，可通过 `nextOffset` 翻页；同一次选择的各页共享画布范围和缩放比例，并返回相对于首个状态的图层增减与顺序变化。
6. 用户授权写回后，调用 `apply` 提交提案。若原文件或已导入文件在生成提案后发生变化，服务会要求重新读取并生成提案。单个服务进程保留最近 8 份尚未使用的提案。

## 自定义工具服务端

宿主可调用 `createLocalToolRegistry()` 复用默认工具实现，或传入自定义的 `ToolRegistry`：

```js
import { ToolRegistry, toolDefinitions } from "@lonyi/lloom-tools";
import { createLloomServer } from "@lonyi/lloom-mcp";

export function createPluginServer(renderFromPlugin) {
  const registry = new ToolRegistry();
  registry.register(toolDefinitions.render, renderFromPlugin);
  return createLloomServer(registry);
}
```
