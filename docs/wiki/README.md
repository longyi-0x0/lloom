# lloom 知识库

这里记录项目现状、决策依据、验证结论和已知限制。按主题查阅和更新条目，已有详细文档的主题可直接从索引进入原文。新提案和后续计划放在 [docs/plan](../plan/README.md)。

- [仓库迁移记录](repository-migration.md) · 各模块的维护位置、依赖边界与跨仓验证入口。

## 宿主与插件

- [Preview 工程与 Runner v1](component-gallery.md#preview-工程与-runner-v1) · [工程配置与通信协议](../gallery/runner.md)、[CLI 与 MCP](../gallery/preview.md)、React、Vue 和 Swift 的快照与行为验收。
- [组件 Preview 实测](component-gallery.md#组件-preview) · 页面内取景、离线验收报告及 [React、Vue、Swift 独立运行与故障隔离](component-gallery.md#各仓库独立运行与故障隔离)。
- [组件画廊与实现对照现状](component-gallery.md) · 目录范围、GalleryCard 运行实测、[同稿双实现按钮](component-gallery.md#同稿双实现按钮走查)、[跨包地址验证](component-gallery.md#跨包设计地址验证)、网页端多空间索引与[插槽输入验证](component-gallery.md#实现引用与插槽输入)。
- [Design 页面与空间](../../apps/design/docs/README.md#页面与空间) · 五个平台、二十一条页面路径与共用工程树。

- [Design 五端组件与宿主分工](../../apps/design/docs/README.md#组件与宿主分工) · 共用页面列表、状态预览和全景，见[原型验证](design-handoff.md#五端工程浏览)。
- [封面编辑与验收](../../apps/design/docs/README.md#封面编辑与验收) · 全局试稿、会话提案的范围及[点击验证](design-handoff.md#封面试稿验证)。
- [Design 全局约定](../../apps/design/docs/README.md) · 跨页面选择、任务版本、走查路径与原型边界。局部验收项随组件声明维护。
- [Codex 插件功能规划](codex-plugin.md) · 会话源码、Region 引用、临时组合、协作审阅与分阶段验收。
- [Codex 交互设计审查](codex-interaction-review.md) · 旧稿问题、宿主边界与改稿回归路径。
- [Codex 全局入口](../../apps/design/docs/codex/project.lloom) · 最近工程、全景、画布与流程预演。页面浏览、示例空间和工程切换留在原型内部。
- [Codex 文件查看器](../../apps/design/docs/codex/file.lloom) · 从六种播放状态直接进入图层检查，查看源码或引用选区。
- [Codex 会话预览走查](../../apps/design/docs/codex/inline.lloom) · 工程引用、独立试稿、组合预览和多方案对比四张画板。
- [Codex 会话卡片](../../apps/design/docs/codex/cards.lloom) · 在对话中选案、对照、确认和验收，见[原型验证](design-handoff.md#codex-对话卡片)。
- [Codex 视觉审阅走查](../../apps/design/docs/codex/review.lloom) · 方案组合、写回确认、Git、工作树和快照恢复。
- [Codex 验收与自动化走查](../../apps/design/docs/codex/acceptance.lloom) · 快照匹配、截图、矩阵、流程与提交前检查。
- [Codex 插件插槽](codex-plugin-slots.md) · inline、file 和 global 三个设计入口的宿主背景和插件视口。
- [Codex 插件实现](codex-plugin-slots.md#插件实现) · 本地 MCP、已发布版本的四个入口、[全局导航与对话全屏](codex-plugin-slots.md#030-设计同步)、验证范围和桌面端待测行为。
- [自建应用中的设计工作流](design-app-workflows.md) · 从文件画廊、选区对话到 Git 视觉对比和多工作树验收的 14 个用法。
- [Design 共用页面工作区](../../apps/design/docs/lib/events.lloom) · 同页查看俯瞰、3D 图层和状态机，详见[桌面、Web 与 Codex 的入口](../../apps/design/docs/README.md#宿主与插件)。
- [Design 事件与交互设计](../../apps/design/docs/lib/events.lloom) · 对象绑定、普通注解、页面跳转、运行热点与事件记录。
- [条件选择与可见范围](design-handoff.md#条件选择与可见范围) · 模块回退、工程预览和状态影响的区别。
- [设计说明与事件读取验证](design-handoff.md) · [页面与状态的划分](design-handoff.md#页面与状态的划分)、Core 和 MCP 读取差异、Design 工程的状态与事件统计。
- [Design Web 与 VS Code 画布实现](design-handoff.md#design-web-与-vs-code-实现) · 俯瞰、3D、状态机与浏览器验收。
- [Codex 页面评论](design-handoff.md#codex-页面评论) · 框选、回编与附件导出。
- [Codex 全局工作区实现验证](design-handoff.md#codex-全局工作区实现验证) · Wave 画布、状态机、选区草稿的夹具覆盖与真机待验项。
- [设计稿默认交付边界](lloom-design-scope.md) · 默认按功能拆文件、大稿目录组织与场景示例范围。
- [约束注解](../annotations.md#约束注解) · [技能选择与交接](../skills.md)、[播放队列示例](../../examples/10-constraints.lloom)和[约束面板走查](../../apps/design/docs/lib/constraints.lloom)。
- [设计工程](../design-project.md) · 平台、空间、视口与页面流程。
- [lloom MCP](../../apps/mcp/README.md) · 设计文件检查、渲染与提案工具。

## 语言与实现

- [语言设计原则](../language-design.md) · [先按空间设计，再按功能划分 Region](../language-design.md#先按空间设计再按功能划分-region)、[从画面反复调整结构](../language-design.md#允许从画面反复调整结构)和[按当前问题选用语法](../syntax/README.md#按当前问题选用语法)。
- [语法手册](../syntax/README.md)
- [插槽与局部空间](../syntax/region.md#插槽-slot) · [创作者名片](../../examples/11-slots.lloom)、[实现与验证](../../packages/core/README.md#插槽与实例布局)、[回归测试](../../test/slots.test.cjs)、[调用方事件绑定](../syntax/events.md#调用方绑定内联内容)和 [Design 分发验证](../../test/design-prototype.test.cjs)。
- [响应式坐标](../responsive-coordinates.md)
- [仓库架构](../architecture.md)
