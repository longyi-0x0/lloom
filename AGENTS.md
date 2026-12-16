# 仓库协作指南

## UI 实现与 lloom 设计稿必须双向同步

- 修改 `packages/ui` 的界面结构、样式、文案、可见状态或交互时，必须在同一变更中更新 `packages/ui/docs/` 下受影响的 `.lloom` 设计稿。反过来，修改设计稿中已有界面的设计时，也必须在同一变更中更新对应实现。新增、重命名和删除同样适用。
- 核对 `packages/ui/docs/editor.lloom`、`gallery.lloom` 和 `panel.lloom` 中受影响的 Region 与状态。编辑器和画廊的页面组合分别位于 `apps/design-web/docs/lloom.lloom` 和 `apps/gallery-web/docs/gallery.lloom`。涉及宿主布局或控件时，同时核对对应应用的设计稿和实现。纯示例内容按设计稿中的用途维护。
- 每次修改 UI 包或上述设计稿，都要核对两边。对受影响的设计稿运行 `node apps/cli/cli.cjs check <文件>`，渲染相关状态，并与运行界面逐项比对布局、样式、文案和可见状态。需要运行时操作才能验证的行为，在宿主中实际操作。纯内部修改确认可见表现和交互不变后，可以保留原设计稿。
