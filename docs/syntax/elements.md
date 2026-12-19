# 图层与浮层内的元素

[普通图层和浮层](region.md#普通图层与浮层)使用相同的元素语法。

## 坐标与尺寸

画布坐标原点在画布左上角，向右为正 x，向下为正 y。坐标元组用逗号分隔。`x`、`y` 和宽高使用[几何值](../responsive-coordinates.md#几何值)，可按位置或尺寸选用固定数值、百分比、锚点或栅格单位。固定数值以画布逻辑单位计，直接写 `16`，也可以引用数值 Token。宽高求值后必须为正。圆半径只接受有限正数或解析为有限正数的 Token。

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

`text` 的两项坐标指定文字基线锚点，四项坐标指定文本框的左上角和宽高。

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

`group` 只平移局部原点。组内百分比、锚点和行列坐标沿用所在画布的尺寸和栅格。上例中「完整」的画布坐标为 `(54, 163)`。将编组位置改为 `(20, 133)`，整行就会上移 10 个单位。编组保持所在图层的绘制顺序，无需单独声明状态或参数。跨处复用仍使用 Region。

## Region 实例

`Button submit (148, 16, 120, 36)` 实例化同一文件中的 `Button`。`submit` 是实例 ID。可引用后文定义，不能循环引用。跨文件复用时，先[导入 Region](file.md#跨文件引用)。

实例属性块中的 `state: "Primary"` 使用[状态 ID](region.md#状态与绘制顺序)。实例未指定状态时采用组件的 `default state`。组件没有声明默认状态时合成所有普通图层。

实例用目标宽高建立自己的画布。以下两个实例使用同一份 120 × 36 的 Button 定义，内部背景可用 `(0, 0, 100%, 100%)` 铺满画布。

```lloom
Button submit (16, 16, 240, 36)
scale Button thumbnail (16, 68, 60, 18)
```

普通调用让 Button 在 240 × 36 的画布中重新计算内部坐标，固定字号不变。`scale` 是实例专用修饰符，按 Button 声明尺寸绘制后缩放整图，示例中的字号也会缩小一半。目标比例不同时会拉伸。
