# 技能选择与交接

先按交付物选一个通用技能。只有涉及编辑器操作、会话预览或提案审阅时，再加当前宿主的技能。

| 要完成的任务 | 通用技能 | 用同一份播放队列试用 |
| --- | --- | --- |
| 理解现有稿件、语法或状态路径 | [lloom](../skills/lloom/SKILL.md) | 找出哪些层应该滚动，列出从列表打开详情再返回的事件，保留原文件。 |
| 创建、修改或审阅设计稿 | [lloom-design](../skills/lloom-design/SKILL.md) | 补充短列表滚动条的显示条件，检查列表和详情两种状态。 |
| 按稿开发、修复偏差或验收产品 | [lloom-implement](../skills/lloom-implement/SKILL.md) | 实现真实滚动，用长短两组数据逐条验证，报告没有实际操作的项目。 |

[播放队列](../examples/10-constraints.lloom)的 `///` 解释用意，`@setState` 用于运行原型，[约束注解](annotations.md#约束注解)补充画面无法表达的要求。一条约束对应一个验收项。用长列表检查标题固定、播放栏固定和列表独立滚动，换短列表检查滚动条隐藏。四项各自保留结果。

## 在 VS Code 选稿，在 Codex 继续

两个插件各自包含三个通用技能和一个宿主技能。VS Code 扩展提供 `lloom-vscode`，Codex 插件提供 `lloom-codex`。具体入口以已安装版本为准。

1. 在 VS Code 打开 `.lloom`，选 Region 和状态。工程从 `lloom.design.json` 进入，双击画板，从「图层 → 打开源码」核对声明。确认编辑器内容和磁盘版本是否一致。
2. 在能访问同一份文件的 Codex 会话里给出路径、Region、状态、尺寸和目标对象。有工程时补充页面、平台、空间、视口和条件。未保存的修改和当前选区不会随一段路径传递。
3. 先用 `$lloom:lloom-codex` 预览目标。需要改稿时可在会话面板按提案 ID 核对改动，确认写入后再检查文件。需要开发产品时用 `$lloom:lloom-implement`，给出产品入口与预期验证范围。

可复制的读稿请求如下。

> 请用 $lloom:lloom 查看 examples/10-constraints.lloom 的 Queue，List，360 × 416。列出 Frame 和 Tracks 前的全部布局约束，跟踪点击 Tracks.orbit 再返回的事件。分别说明原型已能演示的行为和需要在产品中验收的行为。保持文件不变。

## 维护位置

设计技能默认按页面和独立功能拆文件，大稿的入口与各模块放在同一个文件夹中。交付可编辑的 `.lloom` 源稿，不导出 HTML。页面、状态和示例数量按任务目标确定。

通用技能与参考资料在主仓的 [skills](../skills) 下维护。[MCP guide](../apps/mcp/README.md) 打包五个参考主题。宿主技能分别在 [VS Code 插件仓库](https://github.com/longyi-0x0/lloom-vscode)的 `skills/lloom-vscode` 与 [Codex 插件仓库](https://github.com/longyi-0x0/lloom-codex)的 `skills/lloom-codex` 维护。VS Code 构建时复制通用技能，Codex 通过同步工作流镜像三个目录。
