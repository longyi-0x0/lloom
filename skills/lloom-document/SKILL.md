---
name: lloom-document
description: 用 lloom 创建、审阅、重设计、拆分和渲染 .lloom 设计稿或 lloom.design.json 工程。适用于多宿主 UI、组件、默认状态、交互原型、页面跳转、选区修改及视觉验收。
---

# 用 lloom 设计和审阅界面

先按用户最新要求确定交付范围。只做评估时报告发现和定位，保留原稿。只要 UI 时用画板和状态展示关键操作。需要可运行原型或实现时，再在相应宿主中实现并实际操作验证。

## 按任务选参考

- **创建或接手工程、适配多个宿主、拆分大文件** → [工程与多文件示例](references/project.md)。先找最近的 `lloom.design.json` 和已有页面。单个图标或独立组件可直接写带尺寸的 Region。
- **新设计、改版、根据截图或反馈评审** → [设计与走查](references/design.md)。明确用户当前要做的事和必须保留的上下文，先看关键画面，再扩展相同模式。
- **编写 DSL** → [组合与语法](references/composition.md)。父级给外框，子 Region 管理内部空间。先定前后遮挡关系，再安排同层几何。
- **制作交互原型** → [状态与事件](references/composition.md)和[可运行工程](references/project.md)。用 `default state` 指定初态，`on` 声明事件，`->` 命名输出。Design 用 `@setState` 切换当前实例，用 `flows` 的 `event` 连接页面。
- **修改已有对象或共享组件** → [定位与补丁](references/editing.md)。从选中画面追到声明，区分单状态、实例和共享定义，记录不能改变的内容。
- **验证与交付** → [渲染验收](references/verification.md)。检查源码和实际画面。改稿时保持原稿与草稿的取景、尺寸和状态一致。

有 MCP 时可调用 `lloom.guide` 获取单文件模板，或用 `topic` 直接读取上述任一参考（文件名去掉 `.md`）。传入绝对文件路径。用文件工具创建新稿和工程配置。已有文件可用 `outline`、`inspect`、`propose`、`check`、`render` 和 `apply` 做局部修改。无 MCP 时可用 `lloom` CLI，在已构建的源码仓库根目录也可用 `node apps/cli/cli.cjs`。

交付设计时给可编辑的 `.lloom` 链接。多文件工程同时链接 `lloom.design.json`，保留相对目录和资产，指出从哪个页面、状态开始看。说明改动范围、已验证项和仍需确认的部分。按需附关键预览或导出 PNG、SVG、离线画廊 HTML。
