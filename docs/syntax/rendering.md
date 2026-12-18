# 跨容器定位与渲染

核心、CLI 与编辑器合成视图支持 `portal`。基础图层和状态写法见[Region、图层与状态](region.md)。

## 一个带下拉菜单的选择器

选择器收起时高 40，展开的菜单在组件下方再占 136 个单位。父页面仍按高 40 的选择器排版，菜单由选择器管理，可以绘制到父容器之外。

```lloom
region Select "选择器" (240, 40) {
  prop label = "请选择"

  layer Trigger "选择框" {
    rect surface (0, 0, 240, 40) {
      fill: #ffffff stroke: #e2e5ef radius: 8
    }
    text caption (16, 25) label { size: 14 color: #1b2036 }
    path arrow "M214 17 l5 5 l5 -5" {
      fill: none stroke: #737c96 strokeWidth: 1.5
    }
  }

  portal Dropdown "下拉菜单" (0, 48, 240, 128) {
    rect surface (0, 0, 240, 128) {
      fill: #ffffff stroke: #e2e5ef radius: 8
    }
    OptionList options (4, 4, 232, 120)
  }

  state Default "默认" { Trigger }
  state Expanded "展开" { Trigger Dropdown }
}

region OptionList "选项列表" (232, 120) {
  layer Items {
    text first (12, 25) "北京" { size: 14 color: #1b2036 }
    text second (12, 65) "上海" { size: 14 color: #1b2036 }
    text third (12, 105) "广州" { size: 14 color: #1b2036 }
  }
}
```

菜单从选择器左上角向下偏移 48，距离选择框底部 8。菜单内部的 `(0, 0)` 对应选择器的 `(0, 48)`。选项列表再向内偏移 4，因此列表原点位于选择器的 `(4, 52)`。

## 跨容器定位

假设一个页面在 `(100, 60)` 放置卡片，卡片内在 `(20, 30)` 放置上例的选择器，各实例均按原始尺寸显示。

```text
Page
└── Card                    (100, 60)
    └── Select              (20, 30)  Expanded
        ├── Trigger
        └── Dropdown        (0, 48)
```

菜单在页面中的原点为 `(120, 138)`，底边为 `266`。即使卡片底边在 `180`，菜单也能继续显示。若卡片或选择器被缩放，要逐级应用实例变换，包含各级平移及横纵缩放。提升绘制位置不改变编辑器里的归属路径。

## 设计尺寸与可见边界

普通实例在目标尺寸下计算坐标。`scale` 实例使用声明尺寸排好内部元素后整体缩放。可见边界用于决定预览取景范围，按根画布矩形与所有可见浮层变换后的矩形求并集。以下数值按声明矩形计算，不额外计入描边外扩。

| 选择器状态 | 设计尺寸 | 可见边界 `(x, y, width, height)` |
| --- | --- | --- |
| 未选状态或 Default | 240 × 40 | `(0, 0, 240, 40)` |
| Expanded | 240 × 40 | `(0, 0, 240, 176)` |
| 假设仅显示选择框和[负坐标浮层 Hint](region.md#浮层-portal) | 240 × 40 | `(-16, -48, 256, 88)` |

负坐标会改变取景原点。只扩大导出宽高仍会裁掉上方或左侧的浮层。

## 预览、编辑与状态对照

| 使用场景 | 建议表现 |
| --- | --- |
| 编辑器图层目录 | 在所属 Region 下区分 Layer 和 Portal，可单独检查浮层 |
| 编辑器合成视图 | 显示完整浮层，同时标出原始设计边界 |
| 画廊缩略图与状态对照 | 按可见边界适配。并排对照时建议共用取景范围，避免主体忽大忽小 |
| 应用设备预览 | 可选择按设备视口裁剪，在浮层合成完成后统一处理 |

### 在 CLI 和 SVG Renderer 中预览

将第一个示例保存为 `select.lloom`。以下命令分别导出 240 × 176 的完整浮层和 240 × 40 的设计视口。

```sh
node apps/cli/cli.cjs render select.lloom --state Expanded > expanded.svg
node apps/cli/cli.cjs render select.lloom --state Expanded --viewport design > device.svg
```

SVG Renderer 的 JavaScript API 对应 `renderPlan(document, { state: "Expanded", viewport: "design" })`。省略 `viewport` 时按可见边界取景。通过 `states` 对照多个状态时，各预览使用同一取景范围。

### 编辑画布与局部坐标

编辑画布按可见边界取景。浮层越界时，编辑器合成视图用虚线标出原始画布边界。选中、拖动或新建对象时，属性面板和源码保留浮层内的局部坐标。例如浮层原点为 `(155, 90)`，内部矩形位于 `(10, 10)`，选中框在画布上的位置为 `(165, 100)`。向右拖动 7 后，矩形的局部 x 变为 17。

如果默认合成没有任何普通图层，编辑模式会显示该 Region 的浮层，便于修改。普通预览仍按默认隐藏规则处理。

### 多状态对照与 SVG 导出

编辑器的状态对照与 SVG 平铺渲染共用取景范围。需要分别展示多张 SVG 时，可以调用 `stackedFrames(document, selections)`。每个选择是一组从顶到底排列的图层，返回的 `bounds` 是公共取景矩形，`markups` 按输入顺序提供各张 SVG。

## 首版验收要点

- 切换 Default 和 Expanded 时，父布局中的选择器尺寸不变，菜单随状态出现或消失。
- 两个选择器只有一个展开时，只有该实例生成菜单。两个都展开时，重叠部分遵循收集顺序。
- 将选择器嵌入较小的卡片并缩放，菜单仍与选择器对齐，越过卡片边界的内容可见。
- 使用负坐标提示框时，完整预览包含其左上角。切换到设备裁剪模式后，只裁掉设备视口外的部分。
- 既有文档未声明 Portal 时，渲染结果保持不变。

## 后续可选扩展

首版仅定义四元组定位。未来可探索相对所属 Region 的锚点定位，例如 `placement: bottom-start` 配合 `offset: 8`。屏幕居中、边缘吸附和自动避让的语法与行为暂未确定。
