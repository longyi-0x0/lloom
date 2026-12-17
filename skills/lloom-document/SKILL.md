---
name: lloom-document
description: 创建、检查、局部编辑或渲染使用 lloom DSL 的 .lloom 图层文档，处理 Region 实例、图层顺序、参数覆盖和状态。
---

# lloom 文档

1. 阅读原稿并定位目标。用 `lloom outline 文件.lloom` 获取对象路径和原稿 `revision`。需要查找共享引用、按条件查询或读取局部源码时，使用 `@lonyi/lloom-core` 的 `referenceMap`、`inspect`、`query` 和 `read`。
2. 新建或调整布局时，先确定设计要表达的空间关系。根据前后与遮挡关系分层，根据并列、对齐和包含关系放置对象与子 Region。
3. 根据修改范围选择父层中的实例或独立 Region 定义。实例位置、文案和样式差异优先改实例的坐标与参数。修改共享定义前先核对引用位置。
4. 检查修改后的 DSL，并渲染改动对象和父级。涉及布局时，合成查看对齐与遮挡，分层查看同一平面上的对象。涉及状态时，比较受影响的状态。
5. 默认交付可编辑的 `.lloom` 文件链接，用户可在 lloom 的 VS Code 扩展或 Design Web 中打开预览。用 `@gallery` 收录需要在 Gallery 中浏览的 Region。按用户需求导出 PNG、SVG 或离线画廊 HTML。

按任务读取参考资料。

- [DSL 与组合](references/composition.md)说明图层叠放、状态、坐标、参数和图元。
- [局部补丁](references/editing.md)说明路径、有序操作和用 CLI 生成提案。
- [渲染验收](references/verification.md)说明如何检查局部、对照状态和识别裁剪问题。
