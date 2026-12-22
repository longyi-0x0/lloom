# Region、图层与状态

以下按钮声明沿用[入门示例](README.md#入门示例)中的 ID。

## 画布与参数

`region Button "按钮" (120, 36)` 声明宽 120、高 36 的独立画布。引用时使用 ID `Button`。显示名称可省略，默认使用 ID。文件中的第一个 Region 是入口。

独立使用时请显式声明宽高。如果宿主能提供默认画布尺寸，可以省略整个宽高元组，例如 `region Button { layer Main {} }`。读取文档时，Core 通过 [`resolveRegionSize`](../../packages/core/README.md#宿主提供画布尺寸) 取得宽高。语言层面无需特定注解。[设计工程](../design-project.md#宿主解析画布尺寸)通过 `@viewport` 查找页面绑定的视口，由该视口提供宽高。

`prop label = "确认"` 声明实例可覆盖的局部参数。参数写在尺寸范围、栅格、图层和浮层之前，`state` 是保留参数名。默认值可以来自 [Token](tokens.md)。

声明尺寸用于独立预览。[普通实例](elements.md#region-实例)根据调用位置给定的实际尺寸计算内部坐标。在所有参数之后、图层、状态和事件之前，可用 `minSize (480, 320)` 和 `maxSize (1200, _)` 声明[适用尺寸范围](../responsive-coordinates.md#适用尺寸范围)。`_` 表示不限制这一轴。还可独立声明[行列栅格](../responsive-coordinates.md#行列栅格)。例如 `col (12, 24, 16)` 定义 12 列，`row (8, 20, 10)` 定义 8 行。两者顺序不限，各可声明一次。

## 插槽 slot

组件在图层中为内容划出外框，调用方决定在其中绘制什么。下面的卡片为正文和操作区各留一块空间。完整定义见[创作者名片](../../examples/11-slots.lloom)。

```lloom
region Card (360, 200) {
  slot Content
  slot Actions = Action

  layer Main {
    Content content (16, 16, toEnd(16), toEnd(64))
    Actions actions (16, end(16), toEnd(16), 40)
  }
  layer Background {
    rect surface (0, 0, 100%, 100%) { fill: #ffffff radius: 16 }
  }
}
```

和 `prop` 一样，`slot` 写在尺寸范围、栅格、图层、状态和事件之前。插槽名在当前 Region 内唯一，不能与参数、内置图元、`group`、`svg`、`scale` 或 `state` 同名。放置时优先解析当前 Region 的插槽，建议避开同名 Region。上面的 `Content` 是插槽名，`content` 是放置位置的元素 ID。一个插槽可以放置多次，各处独立计算坐标、裁剪和实例路径。放置位置只写外框，不能添加 `scale` 或传参。

在调用方的图层内，可以混用以下写法。

```lloom
Card first (20, 20, 360, 200) {
  Content {
    text title (0, 20) "林晓"
    rect divider (0, end(0), 100%, 1) { fill: #eeeeee }
  }
}

Card second (20, 240, 360, 200) {
  Content: ProfileContent { author: "苏禾" }
  Actions {}
}
```

| 调用方写法 | 效果 |
| --- | --- |
| 省略 | 使用声明中的默认 Region。没有默认值时留空 |
| `Actions {}` | 显式清空，包括默认内容 |
| `Content { … }` | 直接写图元、编组和实例。名称、Token 和参数按调用处解析 |
| `Content: ProfileContent` | 用调用方可见的 Region 填满外框 |
| `Content: ProfileContent { author: "苏禾" }` | 可同时传入该 Region 的参数、状态及插槽填充 |

调用方可用 [`on click Main.first.Content.title`](events.md#调用方绑定内联内容) 绑定内联元素。每个实例对同一插槽只能填充一次。默认 Region 在声明插槽的模块中解析。内联块直接书写元素，需要自有图层、栅格或状态时请提取为 Region。跨文件填充要先[导入](file.md#跨文件引用)，引用遵守普通实例的循环和展开限制。

两种填充都以外框左上角为原点，百分比、锚点和裁剪使用外框实际尺寸。例中 `Content` 为 328 × 120，分隔线位于局部 y = 119。即使 `ProfileContent` 的设计尺寸是 328 × 168，实例仍按 328 × 120 布局，超出声明的适用范围时给出提示。省略或清空 Actions 不会扩大 Content。放置所在图层决定绘制顺序和可见性，填充 Region 的状态只选择其内部图层。

## 注解

普通注解 `@name` 写在 `region`、`token`、`layer`、`portal`、`state`（包括 `default state`）或 [`on`](events.md) 声明前，为宿主提供元数据。[条件注解](../annotations.md#条件注解) `@!name("选项")` 用于选择 Region 或 Token 声明。同一条件空间下的不同选项可以定义同名 Region。Core 执行通用的条件校验和名称绑定，宿主解释条件名称与选项的含义。

同一个声明前可以连续书写多条注解。Region 的文档注释 `///` 紧贴第一条注解上方书写，中间不能有空行。

设计交接时可用[约束注解](../annotations.md#约束注解)描述滚动、数据和焦点等要求。每条写一个可独立验收的结果，同名约束可以连续书写。例如 `@layout("列表独立滚动。")` 写在列表图层前，绘制仍由图层内的几何和样式决定。

```lloom
/// 按钮组件说明。
@gallery("基础控件")
@custom("v1")
region Button "按钮" (120, 36) {
  @part("trigger")
  layer Main { rect bg (0, 0, 120, 36) }
  @part("tooltip")
  portal Tooltip (0, 40, 120, 24) { text (8, 16) "提交表单" }
  @meta({"reviewed":false,"tags":["基础控件"]})
  state Default { Main }
  state Hover { Main Tooltip }
}
```

- **语法形式**：`@name`、`@name("argument")` 或 `@name({"key": "value"})`。对象允许跨行，内部使用严格 JSON，可嵌套数组、对象、字符串、有限数值、布尔值与 null。键名需要双引号，对象内部不能使用注释、尾逗号或 Token 引用。
- **解析与保留**：每个被注解的对象按声明顺序保存 `annotations`，条件注解带有 `conditional: true`。`layer` 和 `portal` 都可以从 `region.layers` 读取。序列化会重新格式化 JSON。State 的源码范围从第一条注解开始，包含状态声明的闭合花括号。事件的源码范围同样包含前置注解。
- **App 自行扩展**：注解不限制名称，每个 App 可以根据需要定义自己的注解来扩展功能。仓库中 Design 与 Gallery 使用的应用注解（`@page`、`@viewport`、`@entry`、`@gallery`）见[注解与应用约定](../annotations.md)。

## 普通图层与浮层

每个 Region 至少要声明一个普通图层或浮层。普通图层 `layer` 与浮层 `portal` 并列声明，共享成员 ID 空间。两者都可以包含[图元、编组和 Region 实例](elements.md)，也都可以读取所属 Region 的参数。

| 规则 | 普通图层 `layer` | 浮层 `portal` |
| --- | --- | --- |
| 原点 | 所属 Region 的左上角 | 相对于所属 Region 定位的局部原点 |
| 尺寸 | 继承 Region 的宽高 | 由外框的宽高求值，结果须为正 |
| 裁剪 | 遵循普通实例边界 | 跳过所属 Region 和中间祖先的裁剪 |
| 合成位置 | 普通内容中 | 根画布的浮层中 |
| 没有选定状态 | 默认参与普通合成 | 默认隐藏 |

### 普通图层 layer

`layer Caption "文字"` 声明图层。`Caption` 是 ID，后面的显示名称可省略。图层的原点是画布左上角，宽高与画布相同。

### 浮层 portal

`portal ID "显示名称" (x, y, width, height) { … }` 声明浮层。显示名称可省略。

`x`、`y` 可以为负数。例如 `portal Hint (-16, -48, 160, 40)` 向左伸出 16，底边在组件顶部上方 8。

浮层外框使用[几何值](../responsive-coordinates.md#几何值)，按所属 Region 的参照画布计算。浮层内的百分比和锚点以浮层自己的宽高为参照。若调用写了 `scale`，浮层也跟随整体缩放。每个实例分别计算位置和参数，不能只按 Region ID 合并浮层。

浮层内的普通内容裁剪在浮层自己声明的宽高内。其子实例的浮层仍可继续提升。复用菜单内容时，可以像[选择器示例](rendering.md)一样提取独立的 `OptionList`。

`group` 只改变局部坐标，仍沿用所在内容的绘制顺序和裁剪规则。需要跨越祖先边界时使用 Portal。

## 状态与绘制顺序

`state Primary "主要按钮" { Brand Caption }` 指定可见成员和叠放顺序。状态是有序的成员 ID 列表，每个 ID 必须指向同一 Region 中的普通图层或浮层。列表不能为空，不能重复引用成员。

- Region 内的图层按从顶到底的顺序声明。入门示例中 `Caption` 位于两个背景之上。
- 状态内的图层按从底到顶的顺序列出。`{ Brand Caption }` 先画背景，再画文字。
- 同一图层内按元素书写顺序绘制，后画的元素覆盖前面的元素。

### 默认状态

`default state Normal "正常" { Base }` 用与 `state` 相同的方式定义状态，并指定它作为 Region 的默认状态。每个 Region 最多声明一个。ID 可自由命名，`state Default` 和 `state default` 都是普通状态声明。

预览显式选择的状态优先。实例初次绘制时先采用实例属性中的 `state`，再采用组件的 `default state`。当前状态决定图层合成和 [`on … in` 事件过滤](events.md#状态和注解)。尺寸变化不触发状态切换。

### 普通内容与浮层的合成

1. **选择内容。** 选定状态时只显示它列出的成员。没有显式状态和默认状态时合成普通图层，隐藏本 Region 的所有 Portal。子实例显式选择的状态仍然生效。
2. **绘制普通内容。** 按原有绘制顺序遍历，遇到可见 Portal 时记录所属实例、参数、到根画布的坐标变换及顺序。隐藏图层中的实例不贡献浮层。
3. **合成浮层。** 普通内容完成后，在根画布上按收集顺序绘制浮层。后收集的浮层覆盖先收集的浮层。绘制浮层时遇到子实例的浮层，追加到待绘制队列。

例如，假设 `Background` 和 `Content` 是普通图层，`Dropdown` 和 `Tooltip` 是浮层。

```lloom
state Expanded { Background Dropdown Content Tooltip }
```

最终从底到顶依次是 `Background → Content → Dropdown → Tooltip`。列表保留两类成员各自的相对顺序。首版不引入 `zIndex`。

完整示例见[选择器的定位与预览](rendering.md)。
