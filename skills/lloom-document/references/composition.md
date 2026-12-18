# DSL 与组合

文件是 UTF-8 文本。默认入口为第一个 Region，每个 Region 至少有一层。Region id 在文件内唯一，图层及状态的 id 分别在各自 Region 内唯一，具名元素的 id 在其图层内唯一。图层和状态可在 id 后加带引号的显示名。

```lloom
region Workspace (200, 120) {
  layer Panel "信息面板" {
    rect surface (12, 12, 176, 96) { fill: #ffffff stroke: #7b9a91 radius: 8 }
    text title (24, 40) "发布状态" { size: 16 color: #183746 }
    Status release (24, 56, 152, 32) { label: "待审核" state: "Named" }
  }
  layer Background "工作区背景" {
    rect canvas (0, 0, 200, 120) { fill: #dce9e4 }
  }
  state Full { Background Panel }
}

region Status (152, 32) {
  prop label = "状态"
  layer Label {
    text title (12, 21) label { size: 14 color: #183746 }
  }
  layer Boundary {
    rect boundary (0.5, 0.5, 151, 31) { fill: #e0f2fe stroke: #5c86a2 }
  }
  state Named { Boundary Label }
}
```

- 每个图层共享 Region 的整张画布。默认靠前的层在上，同层元素靠后的在上。状态按从底到顶的顺序列出可见图层。实例省略 `state` 时合成所有普通图层，隐藏该 Region 的浮层。
- 实例使用父 Region 的局部坐标，原点在左上角。子 Region 按实例实际宽高计算内部坐标。需要整体缩放的缩略图用 `scale Status thumb (0, 0, 76, 16)`。支持前向引用及多次实例化，禁止循环引用。每个 Region 的展开深度上限为 32，图层和元素总数上限为 20,000。
- 在图层前声明 `prop`。裸参数名可用于文本、路径、样式和向子实例传值。实例的 `state` 使用固定的子状态 id。宽、高和半径为正数。
- 百分比按本轴的画布尺寸计算。`center` 居中，`end(16)` 保持右边距或下边距 16，尺寸 `toEnd(16)` 从起点延伸至末端向内 16。同轴使用 `toEnd` 时，起点不能是 `center` 或 `end`。
- 在参数之后、图层之前可声明 `minSize (480, 320)` 或 `maxSize (1200, _)`，`_` 表示该轴不限。默认尺寸必须符合范围，普通实例越界时仅提示，`scale` 按缩放前尺寸检查。
- 在参数之后、图层之前可独立声明 `col (12, 24, 16)` 和 `row (8, 20, 10)`，依次指定该轴的数量、单侧边距和间距。`(5c, 2r, 4c, 3r)` 从第 5 列、第 2 行开始，跨 4 列、3 行。行列均从 1 开始，子 Region 需要自行声明栅格。
- 图元包括 `rect (x,y,w,h)`、`circle (cx,cy,r)`、`text (x,y) "内容"`、`path "M0 0 L10 10"`，也能用 `svg """…"""` 嵌入静态片段。图元样式支持 `fill`、`color`、`stroke`、`strokeWidth`、`radius`、`size`、`weight`、`align`、`opacity`。文本的 y 坐标是基线。
- 内置图标使用 `icon add (x,y,width,height) { name: "add" color: #243142 }`，可通过 MCP 的 `lloom.icons` 查询名称。连接器使用 `connector link { from: "card.right" to: "details.left" route: "orthogonal" end: "arrow" }`，端点引用同一层或编组内的具名元素，支持 `straight`、`orthogonal` 和 `curve` 路线。
- 用空白分隔元素和属性。普通字符串采用 JSON 转义，三引号保留原始文本。标识符以字母或下划线开头，可包含数字和连字符。带空格的元素 id 写作 `rect @"画布 背景" (0,0,80,40)`。坐标不支持通用算式。

- 先确定设计中的前后、遮挡、并列和包含关系。画布背景在发布面板下面，盖住面板的弹窗或遮罩在更上面。这些叠放关系决定如何分层。
- 同一视觉平面上的对象共享图层。示例中三张指标卡并排放在发布面板上方，因此共用一个图层。用位置、尺寸和间距表达同层对象的并列、对齐和相邻关系。
- 用子 Region 表达有明确边界或内部布局的局部空间，例如面板内的趋势图。这个区域只出现一次时也可以有自己的图层和状态。
- 修改布局时沿用相邻内容的对齐基线和间距。调宽侧栏时同步检查主区的位置与宽度。局部复杂矢量可保留为静态 SVG。
