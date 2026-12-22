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

在仓库根目录运行 `pnpm run build` 后，执行以下命令启动 stdio 服务（默认注册全部 14 项本地工具，调用名称带 `lloom.` 前缀）：

```sh
node apps/mcp/server.mjs
```

本地工具接受 `.lloom` 文件路径。相对文件路径以服务进程的工作目录为准；文档内的相对导入以声明导入的文件所在目录为准。

`lloom.render_source` 直接渲染自包含的 lloom 文本。用 `source` 传入完整源码，可选 `target`、`state`、`width`、`height` 和 `viewport`。它返回实际 Region、状态、预览尺寸和布局诊断。默认返回 SVG，指定 `format: "png"` 返回图片。源码中的 Region 需要显式声明尺寸。含跨文件导入或依赖工程视窗的稿件可用 `render`。

```json
{"source":"region Preview (120, 80) { layer Main { rect (0, 0, 120, 80) { fill: #eeeaff } } }","format":"png"}
```

## 工具使用工作流

1. 调用 `guide` 获取单文件模板和验证步骤。也可直接传入 `{"topic":"project"}` 获取含配置、页面和共享组件的多文件工程示例。其他主题包括 `design`（设计走查）、`composition`（语法组合）、`editing`（修改范围和补丁）及 `verification`（批量预览与验收）。按主题调用时，`reference` 返回构建时打包的 [lloom](../../skills/lloom/SKILL.md)（工程与组合）或 [lloom-design](../../skills/lloom-design/SKILL.md)（设计、修改与验收）的对应参考全文，无需联网。
2. 使用 `outline` 或 `query` 定位对象，再用 `inspect` 读取属性和分段源码，保留返回的 `revision` 和对象 `target`。
3. 使用 `propose` 提交 1 至 100 个有序操作。默认返回 `proposalId` 和操作摘要，设置 `includeSource: true` 可同时返回完整草稿。
4. 向 `check` 和 `render` 传入 `proposalId` 查看草稿（也可传入 `file` 查看当前文件）。`render` 默认返回 SVG。指定 `format: "png"` 时返回 MCP 图片（预览最长边 1600 像素）。两者都可传入 `width` 和 `height`，按相同的[画布尺寸](../../docs/responsive-coordinates.md)检查和预览。超出 `minSize` 或 `maxSize` 时，`check` 返回警告，`render` 仍按传入的尺寸绘制。
5. 对照同一 Region 的多个状态时，向 `render` 传入 Region 路径和 `states: ["Overview", "Selected"]`，或传 `states: "all"` 按声明顺序查看全部状态。默认每页 4 个状态，通过 `comparison.nextOffset` 翻页，首个对照状态是比较基准。省略状态参数单独预览初态时，使用 Region 的 `default state`，没有默认状态时合成全部普通层。用 `inspect` 查看 Region 的状态和事件声明，在 [Design 运行预览](../../docs/design-project.md#运行画板事件)验证 `@setState` 和 `flows` 事件跳转。
6. 用户授权写回后，调用 `apply` 提交提案。若原文件或已导入文件在生成提案后发生变化，服务会要求重新读取并生成提案。单个服务进程保留最近 8 份尚未使用的提案。
7. 默认交付可编辑的 `.lloom` 文件链接。用户可以通过 lloom 的 VS Code 扩展或 [Design Web](../design/README.md) 打开预览。需要在 [Gallery](../design/gallery/README.md) 中浏览的 Region 可以用 `@gallery` 收录。渲染用于视觉检查，按用户需求导出 PNG、SVG 或离线画廊 HTML。
8. 使用 `gallery` 查询带 `@gallery` 的 Region，或生成分页联系表。使用 `export` 时显式指定输出路径，单文件可以导出 SVG 或 PNG，按 `targets: "gallery"` 批量导出图片，或导出独立 HTML 画廊。
9. 使用 `analyze` 检查重叠、间距、对齐、遮挡和文本溢出。使用 `layout` 生成对齐或等距分布提案，仍需通过 `check`、`render` 和用户授权后 `apply` 写回。
10. 使用 `icons` 查询内置图标。用 `connector` 元素通过同一图层或编组内的元素锚点连接节点，支持直线、正交线、曲线、箭头和虚线。

## 读取设计说明与约束

按稿开发或审查已有应用时，可直接使用只读工具。以[播放队列](../../examples/10-constraints.lloom)为例，将 `file` 换成实际绝对路径，向 `lloom.inspect` 传入以下参数。

```json
{"file":"/path/to/examples/10-constraints.lloom","target":"Queue","sourceOffset":0}
```

1. 从 `object.states` 和 `object.events` 读取初态、触发对象、状态范围和事件注解。找到 `closeTrack`，核对它同时携带的返回位置、焦点和 `@setState`。
2. 默认对象没有完整的 Region 说明和图层注解。从返回的 `source` 读取 `///`、`@data` 和 `Tracks` 前的三条 `@layout`。逐条保留同名要求及顺序。若 `nextOffset` 非空，把它作为下一次的 `sourceOffset`，保持文件与目标不变。版本变化时重新读取。这里返回规范化源码，普通注释和精确行号以原文件为准。
3. 实例还要核对父级和共享定义。例如 `Queue.Tracks.orbit` 的定义是 `Track`。该组件发出 `press`，父级在 `List` 中接收并切换到 `Detail`。列表滚动要求写在父图层上，只检查实例会漏掉它。

详见[约束注解](../../docs/annotations.md#约束注解)和[实现验收技能](../../skills/lloom-implement/SKILL.md)。`lloom.layout` 是对齐和分布工具，与文本约束 `@layout` 用途不同。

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

## 组件验收

使用 `lloom.preview.list`、`lloom.preview.inspect`、`lloom.preview.render`、`lloom.preview.compare` 和 `lloom.preview.check` 调用实现工程的 Runner。用 `package` 指定包含 `lloom.package.json` 的目录，缺省使用服务端工作目录。即使只列目录，Runner 也可以执行实现工程代码。用户授权后才传入 `trustImplementation: true`。

- `list` 支持 `missing: true` 和 `group`，用于集中查看映射缺项。
- `inspect`、`render` 和 `compare` 使用 `address` 选择设计，例如 `./controls.lloom#Button`。可用 `state`、`props`、`width`、`height` 指定输入。
- `render` 和 `compare` 成功采集后同时返回 `image/png` 内容块及结构化 JSON。读取 `check` 的结构化结果中的 `passed` 判断是否通过验收。

原有 `lloom.preview` 仍支持通过 `export` 导出设计输入、通过 `check` 和 `evidence` 文件验收其他语言仓库的结果，也提供 Web 静态索引和 Chromium 验收。用 `root`、`address` 和 `targets` 指定范围。运行已授权的 Web 实现时设置 `trustImplementation: true`。命令与报告示例见[逐组件验收](../../docs/gallery/preview.md)。
