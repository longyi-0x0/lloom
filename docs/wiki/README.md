# lloom 知识库

这里记录项目现状、决策依据、验证结论和已知限制。按主题查阅和更新条目，已有详细文档的主题可直接从索引进入原文。新提案和后续计划放在 [docs/plan](../plan/README.md)。

## 宿主与插件

- [Design 全局约定](../../apps/design/docs/README.md) · 跨页面选择、任务版本、走查路径与原型边界。局部验收项随组件声明维护。
- [Codex 插件功能规划](codex-plugin.md) · 会话源码、Region 引用、临时组合、协作审阅与分阶段验收。
- [Codex 交互设计审查](codex-interaction-review.md) · 旧稿问题、宿主边界与改稿回归路径。
- [Codex 会话预览走查](../../apps/design/docs/hosts/codex-inline.lloom) · 临时源码、工程引用、组合与失效恢复。
- [Codex 桌面协作走查](../../apps/design/docs/hosts/codex-desktop.lloom) · 区分文件、会话面板和全局入口，核对草稿交接。
- [Codex 视觉审阅走查](../../apps/design/docs/hosts/codex-review.lloom) · 方案组合、写回确认、Git、工作树和快照恢复。
- [Codex 验收与自动化走查](../../apps/design/docs/hosts/codex-acceptance.lloom) · 快照匹配、截图、矩阵、流程与提交前检查。
- [Codex 插件插槽](codex-plugin-slots.md) · 对话工具 UI 与 file、thread、global 入口的宿主背景和插件视口。
- [Codex 插件实现](codex-plugin-slots.md#插件实现) · 本地 MCP、四个入口、[全局导航与对话全屏](codex-plugin-slots.md#030-设计同步)、验证范围和桌面端待测行为。
- [自建应用中的设计工作流](design-app-workflows.md) · 从文件画廊、选区对话到 Git 视觉对比和多工作树验收的 14 个用法。
- [Design 共用页面工作区](../../apps/design/docs/pages/events.lloom) · 同页查看俯瞰、3D 图层和状态机，详见[桌面、Web 与 Codex 的入口](../../apps/design/docs/README.md#宿主与插件)。
- [Design 事件与交互设计](../../apps/design/docs/pages/events.lloom) · 对象绑定、普通注解、页面跳转、运行热点与事件记录。
- [设计说明与事件读取验证](design-handoff.md) · Core 和 MCP 读取差异、Design 工程的状态与事件统计。
- [Codex 全局工作区实现验证](design-handoff.md#codex-全局工作区实现验证) · Wave 画布、状态机、选区草稿的夹具覆盖与真机待验项。
- [约束注解](../annotations.md#约束注解) · [技能选择与交接](../skills.md)、[播放队列示例](../../examples/10-constraints.lloom)和[约束面板走查](../../apps/design/docs/pages/constraints.lloom)。
- [设计工程](../design-project.md) · 平台、空间、视口与页面流程。
- [lloom MCP](../../apps/mcp/README.md) · 设计文件检查、渲染与提案工具。

## 语言与实现

- [语言设计原则](../language-design.md)
- [语法手册](../syntax/README.md)
- [响应式坐标](../responsive-coordinates.md)
- [仓库架构](../architecture.md)
