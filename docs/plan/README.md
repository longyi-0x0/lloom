# 设计提案与计划

这里保存待讨论的方案、后续工作和验收条件。已验证的行为、决策依据和已知限制记录在 [Wiki](../wiki/README.md)。正式规范和设计稿沿用各自的目录。

## 设计与实现

- [组件 Preview 接入规范](component-preview.md) · 显式设计地址、具名导出、状态与交互、跨包及框架适配、运行器边界。
- [一份设计如何验收多种实现](component-bindings.md) · 十二个使用场景、参数与插槽、多框架及多版本绑定的语法取舍。
- [实现仓库的画廊与组件保真度验收](component-fidelity.md) · 设计主导的目录、跨语言采集、AI 验收报告与 P0–P5 交付条件。
- [Design 设计稿实现计划](design-implementation.md) · Codex Desktop 全局入口优先，覆盖共用画布、状态机、选区交接与后续宿主接入。
- [约束注解与设计交接](design-handoff.md) · 书写约定、技能和设计稿已就绪。待实现选区上下文、Design 约束展示与[画布内的页面状态机](design-handoff.md#3-从事件推导状态图)，待核对插件安装和真实应用行为。
- [Design 桌面任务与插件架构](design-desktop.md) · Tauri 进程、任务契约、确认写入、恢复与宿主适配。
