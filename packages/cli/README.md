# @lonyi/lloom-cli

Lloom 命令行工具，用于在终端检查、大纲查看、SVG 渲染及生成局部补丁提案。需要 Node.js 22 或更新版本。

## 用法

```text
lloom <check|outline|render|propose> <file> [--target path] [--state id] [--viewport visible|design] [--operations file]
```

从源码仓库运行时可使用 `node packages/cli/cli.cjs ...`。CLI 接受 `.lloom` 文件，并从磁盘自动解析指向 `.lloom` 文件的相对路径具名导入。

## 命令说明

| 命令 | 说明 |
| --- | --- |
| `check <file>` | 检查语法、引用与诊断问题，输出 JSON 格式的 `revision` 和诊断列表 `rows`。 |
| `outline <file>` | 输出文档树状大纲（含对象 `target` 路径、类型、坐标及 `revision`）。 |
| `render <file>` | 将指定入口或目标渲染为 SVG 并输出到 stdout。 |
| `propose <file> --operations <edit.json>` | 根据操作文件生成规范补丁提案并输出 JSON（不直接写回原文件）。 |

### 常用选项

- `--target <path>`：限定检查、大纲或渲染的目标路径（如 `Demo.Actions.submit`），不可与 `propose` 同时使用。
- `--state <id>`：仅用于 `render`，指定要渲染的 Region 状态 ID。
- `--viewport <visible|design>`：仅用于 `render`。`visible`（默认）按可见内容范围取景；`design` 按设计稿画布尺寸裁剪。
- `--operations <file>`：仅用于 `propose`，指定包含 `baseRevision` 与 `operations` 数组的 JSON 文件。

## 示例

```sh
node packages/cli/cli.cjs check examples/02-buttons.lloom
node packages/cli/cli.cjs outline examples/02-buttons.lloom
node packages/cli/cli.cjs render examples/02-buttons.lloom > buttons.svg
node packages/cli/cli.cjs render examples/05-selector.lloom --state Expanded > open.svg
node packages/cli/cli.cjs render examples/06-trip.lloom --viewport design > cropped.svg
```

生成补丁提案时，把 `outline` 返回的 `revision` 用作操作文件的 `baseRevision`。例如操作 `{"op":"update","target":"Demo.Actions.submit","dx":4}` 会把提交按钮向右移动 4 个坐标单位：

```sh
node packages/cli/cli.cjs propose examples/02-buttons.lloom --operations edit.json
```
