# lloom 核心语法

一个 `.lloom` 文件可以声明多个 Region。每个 Region 定义一块画布，普通图层 `layer` 和浮层 `portal` 并列写在画布内。两者都能容纳图元、编组和实例，状态 `state` 按 ID 选择其中的成员。

[语言设计原则](../language-design.md)解释了画布、组件、状态与宿主各自负责什么。

## 按当前问题选用语法

试稿时按空间直接画，渲染后换内容、试尺寸。画面成形后走一遍操作，[按功能复查 Region 边界](../language-design.md#先按空间设计再按功能划分-region)。也可以从已有稿件的任意一处开始。下表供遇到问题时查阅，顺序与设计步骤无关。每次调整后都可以保留、换用或撤回一种写法。

| 画面或操作中遇到的问题 | 可以尝试 |
| --- | --- |
| 想把几处图形一起移动 | 用 [`group`](elements.md#局部编组) 平移原点，百分比仍参照所在画布 |
| 多处视觉值需要一起修改 | 用 [Token](tokens.md) 表达共同含义。暂时相同的数值可以独立保留 |
| 两个图层各自承担独立功能 | 分成两个 [Region](region.md#画布与参数)，由父级放置。即使各自只出现一次，也能明确状态和事件的归属 |
| 一块内容反复出现，或需要自己的局部画布 | 提取 [Region](elements.md#region-实例)。只换文案、颜色等值时可加 [`prop`](region.md#画布与参数) |
| 外框和边距相同，内容由各处自行组合 | 用 [`slot`](region.md#插槽-slot) 预留空间。内容可内联，也可引用独立 Region |
| 换尺寸后某处间距或对齐不合适 | 按需给单个坐标加[锚点、百分比或栅格](../responsive-coordinates.md)，其余坐标可以保持固定 |
| 想切换可见内容或演示点击 | 用[图层与状态](region.md#状态与绘制顺序)组织画面，用 [`on`](events.md) 声明事件。需要越过祖先裁剪的内容可用 [`portal`](region.md#浮层-portal) |
| 多个画面需要一起切换主题或语言 | 通过[条件注解](region.md#注解)选择一组 Token 或 Region 声明 |

## 语法导航

| 层级 | 阅读 |
| --- | --- |
| 文件 | [书写约定](file.md#书写约定)、[跨文件引用](file.md#跨文件引用)、[Token 设计变量](tokens.md) |
| Region | [画布与参数](region.md#画布与参数)、[插槽](region.md#插槽-slot)、[注解](region.md#注解)、[普通图层](region.md#普通图层-layer)、[浮层](region.md#浮层-portal)、[状态](region.md#状态与绘制顺序) |
| 交互 | [事件声明与别名](events.md)、[状态和注解](events.md#状态和注解)、[宿主读取](events.md#宿主读取) |
| 设计交接 | [文档说明](file.md#注释与说明文字)、[约束注解的应用约定](../annotations.md#约束注解)、[播放队列示例](../../examples/10-constraints.lloom) |
| 响应式布局 | [几何值](../responsive-coordinates.md#几何值)、[适用尺寸范围](../responsive-coordinates.md#适用尺寸范围)、[行列栅格](../responsive-coordinates.md#行列栅格)、[整图缩放](../responsive-coordinates.md#整图缩放与实际尺寸) |
| 图层与浮层内的元素 | [图元和属性](elements.md#图元和属性)、[文本框](elements.md#文本框)、[编组](elements.md#局部编组)、[Region 实例](elements.md#region-实例) |

从[入门示例](#入门示例)开始编写和渲染按钮。要让菜单或提示框越过祖先容器，同时保留 Region 的设计尺寸，参见[选择器示例与渲染](rendering.md)。

也可以从[本周活动](../../examples/07-responsive.lloom)开始，运行 `node apps/cli/cli.cjs render examples/07-responsive.lloom --width 920 > wide.svg`，观察卡片和间距。再看[周末放映](../../examples/08-schedule.lloom)，对比 `col` 和 `row` 如何控制两个方向。

## 入门示例

将下面的内容保存为 UTF-8 编码的 `buttons.lloom`。入口 `Demo` 放置两个 `Button` 实例。它们共用一个定义，分别选择不同的状态和文字。

```lloom
region Demo (280, 68) {
  layer Actions "操作区" {
    Button cancel (12, 16, 120, 36) { label: "取消" state: "Secondary" }
    Button submit (end(12), 16, 120, 36) { label: "提交" state: "Primary" }
  }
}

region Button (120, 36) {
  prop label = "确认"

  layer Caption "文字" {
    text caption (60, 23) label {
      size: 14 weight: 600 align: center color: #ffffff
    }
  }
  layer Brand "主色背景" {
    rect surface (0, 0, 120, 36) { fill: #604bef radius: 8 }
  }
  layer Neutral "中性背景" {
    rect surface (0, 0, 120, 36) { fill: #50576c radius: 8 }
  }

  state Primary "主要按钮" { Brand Caption }
  state Secondary "次要按钮" { Neutral Caption }
}
```

在已构建的仓库根目录执行以下命令。对照两张图，取消按钮保持距左边 12，提交按钮保持距右边 12。将宽度从 280 改为 360 后，提交按钮的 x 从 148 变为 228，两个按钮仍然各宽 120。

```sh
node apps/cli/cli.cjs check buttons.lloom
node apps/cli/cli.cjs render buttons.lloom > buttons.svg
node apps/cli/cli.cjs render buttons.lloom --width 360 > buttons-wide.svg
```

参见[完整示例目录](../../examples/README.md)和[编辑器自身设计稿](../../apps/design/docs/index.lloom)。
