# 图层与浮层内的元素

[普通图层和浮层](region.md#普通图层与浮层)使用相同的元素语法。

## 坐标与尺寸

画布坐标原点在画布左上角，向右为正 x，向下为正 y。坐标用逗号分隔，接受有限数值和解析为有限数值的 Token。画布宽高、矩形宽高、实例宽高和圆半径必须为正。

## 图元和属性

| 图元 | 示例 | 坐标含义 |
| --- | --- | --- |
| 矩形 | `rect box (8, 4, 80, 32) { radius: 6 fill: #604bef }` | 左上角 x、y、宽、高 |
| 圆 | `circle dot (12, 12, 4) { fill: #20b48b }` | 圆心 x、y、半径 |
| 文字 | `text title (60, 23) "确认" { align: center size: 14 }` | 文本锚点 x、基线 y |
| 路径 | `path line "M0 8 H80" { stroke: #737c96 fill: none }` | SVG 路径数据 |
| 内嵌 SVG | `svg mark """<circle cx="8" cy="8" r="4"/>"""` | 由 SVG 片段指定 |

图形属性包括 `fill`、`stroke`、`strokeWidth`、`radius`、`opacity`、`color`、`size`、`weight` 和 `align`。文字的 `color` 和图形的 `fill` 都映射到 SVG 的填充色。`align: center` 指水平居中。

内置图标使用 `icon add (x, y, width, height) { name: "add" color: #243142 }`，可通过 MCP 的 `lloom.icons` 查询名称。连接器使用 `connector link { from: "card.right" to: "details.left" route: "orthogonal" end: "arrow" }`，端点引用同一层或编组内的具名元素，支持 `straight`、`orthogonal` 和 `curve` 路线。

### 文本框

当前的 `text` 使用两个坐标指定锚点。四个数值的形式用左上角和宽高指定文本框。

```lloom
text description (24, 48, 320, 80) {
  content: "一段可以在指定宽度内换行的组件说明。"
  size: 14
  lineHeight: 22
  wrap: true
}
```

字体、字间距、垂直对齐、超出省略和局部文字样式仍需单独确定。换行使用估算字宽，超出文本框的内容会被裁剪。

## 局部编组

```lloom
region Sidebar (280, 760) {
  layer Results {
    group SearchResult (20, 143) {
      rect selected (0, 0, 240, 30) { fill: #eae7ff radius: 7 }
      text full (34, 20) "完整" { size: 14 color: #242944 }
      text match (62, 20) "趋势" { size: 14 color: #5942db }
    }
  }
}
```

`group` 在图层中建立局部坐标系。上例中「完整」的画布坐标为 `(54, 163)`。将编组位置改为 `(20, 133)`，整行就会上移 10 个单位。编组保持所在图层的绘制顺序，无需单独声明状态或参数。跨处复用仍使用 Region。

## Region 实例

`Button submit (148, 16, 120, 36)` 实例化同一文件中的 `Button`。`submit` 是实例 ID。可引用后文定义，不能循环引用。跨文件复用时，先[导入 Region](file.md#跨文件引用)。

实例属性块中的 `state: "Primary"` 使用[状态 ID](region.md#状态与绘制顺序)。未指定状态时，默认合成所有普通图层。实例按目标宽高缩放，长宽比改变时会拉伸。
