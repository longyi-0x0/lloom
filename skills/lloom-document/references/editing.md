# 局部补丁

复用 `outline` 或 `query` 返回的 `target`。地址由 Region、图层和元素组成，各段以点分隔，id 中自带的点编码为 `%2E`。匿名元素用图层内从零开始的下标，例如 `Panel.Dashboard.@0`。下标在插入、移动和删除后会变化，批量删除匿名元素时按下标降序处理。

从 `lloom outline panel.lloom` 的 JSON 结果取 `revision`，写入 `edit.json` 的 `baseRevision`。

```json
{
  "baseRevision": "替换为原稿 revision",
  "operations": [
    { "op": "update", "target": "Panel.Dashboard.reviews", "dx": 4 }
  ]
}
```

```sh
lloom propose panel.lloom --operations edit.json > proposal.json
```

结果的 `after` 是完整草稿。检查或渲染时可将 `after` 写到另一个 `.lloom` 文件。使用 JavaScript 时直接调用 `proposePatch({ source, baseRevision, operations })`，用 `await revision(source)` 计算版本。原稿有变化时，基于新版本重新定位并生成补丁。

一次提案可包含 1 至 100 项操作，每项按上一项完成后的结构定位，最终文档整体验证。只更新元素字段或替换 SVG 局部时，未触及的源文本保持原样。结构操作可能规范化整份文档的排版。

| 操作 | 用法 |
| --- | --- |
| `update` | `dx`、`dy` 相对移动。用 `set` 更新元素 id、坐标、尺寸、内容、样式或实例参数，属性值为 `null` 时移除覆盖。还可改 Region 尺寸和已声明参数默认值，或改图层的显示名。 |
| `svg` | 目标为一个 SVG 元素。用 `text` 替换唯一匹配的 `before`。 |
| `insert` | `source` 为单个 DSL 片段。向 `$` 插入 Region，向 Region 插入图层，向图层插入元素。`index` 从零开始，省略时追加。 |
| `replace` | 用 `source` 替换同类片段。改名时同步处理引用。 |
| `move` | 在同一 Region 内用 `to` 指向目标容器。移出后再按 `index` 插入。 |
| `remove` | 移除目标并同步更新引用和状态。移除第一个 Region 会改变入口。 |
| `state` | 目标为 Region，`id` 指定状态，`layers` 从底到顶排列。可附 `name`。`layers: null` 删除状态。 |
| `extract` | 目标为图层，以 `start` 和 `count` 选择连续的矩形、圆或实例。`name` 是新 Region id，`id` 是替代实例 id。自动换算坐标后检查裁剪，尤其是边缘描边。含文字、路径或 SVG 的组件需要手工确定边界并换算坐标。 |
