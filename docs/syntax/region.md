# Region、图层与状态

以下按钮声明沿用[入门示例](README.md#入门示例)中的 ID。

## 画布与参数

`region Button "按钮" (120, 36)` 声明宽 120、高 36 的独立画布。引用时使用 ID `Button`。显示名称可省略，默认使用 ID。文件中的第一个 Region 是入口。

当前语法要求所有 Region 显式声明宽高。[设计工程方案](../design-project.md)计划让同时标注 `@page` 与 `@device` 的页面省略尺寸，直接继承工程设备的宽高。普通 Region 和未指定设备的页面仍须显式声明尺寸。

`prop label = "确认"` 声明实例可覆盖的局部参数。参数写在普通图层和浮层之前，`state` 是保留参数名。默认值可以来自 [Token](tokens.md)。

## 注解

普通注解 `@name` 写在 `region`、`token`、`layer`、`portal` 或 `state` 声明前，为宿主提供元数据。[条件注解](../annotations.md#条件注解) `@!name("选项")` 用于选择 Region 或 Token 声明。同一条件空间下的不同选项可以定义同名 Region。

同一个声明前可以连续书写多条注解。Region 的文档注释 `///` 紧贴第一条注解上方书写，中间不能有空行。

```lloom
/// 按钮组件说明。
@gallery("基础控件")
@custom("v1")
region Button "按钮" (120, 36) {
  @part("trigger")
  layer Main { rect bg (0, 0, 120, 36) }
  @part("tooltip")
  portal Tooltip (0, 40, 120, 24) { text (8, 16) "提交表单" }
  @args({"title":"确定","disabled":false})
  state Default { Main }
  state Hover { Main Tooltip }
}
```

- **语法形式**：`@name`、`@name("argument")` 或 `@name({"key": "value"})`。对象允许跨行，内部使用严格 JSON，可嵌套数组、对象、字符串、有限数值、布尔值与 null。键名需要双引号，对象内部不能使用注释、尾逗号或 Token 引用。
- **解析与保留**：每个被注解的对象按声明顺序保存 `annotations`，条件注解带有 `conditional: true`。`layer` 和 `portal` 都可以从 `region.layers` 读取。序列化会重新格式化 JSON。State 的源码范围从第一条注解开始，包含状态声明的闭合花括号。
- **App 自行扩展**：注解不限制名称，每个 App 可以根据需要定义自己的注解来扩展功能。仓库中 Design 与 Gallery 使用的应用注解（`@page`、`@device`、`@entry`、`@gallery`）见[注解与应用约定](../annotations.md)。

## 普通图层与浮层

每个 Region 至少要声明一个普通图层或浮层。普通图层 `layer` 与浮层 `portal` 并列声明，共享成员 ID 空间。两者都可以包含[图元、编组和 Region 实例](elements.md)，也都可以读取所属 Region 的参数。

| 规则 | 普通图层 `layer` | 浮层 `portal` |
| --- | --- | --- |
| 原点 | 所属 Region 的左上角 | 相对于所属 Region 定位的局部原点 |
| 尺寸 | 继承 Region 的宽高 | 单独声明正数宽高 |
| 裁剪 | 遵循普通实例边界 | 跳过所属 Region 和中间祖先的裁剪 |
| 合成位置 | 普通内容中 | 根画布的浮层中 |
| 没有选定状态 | 默认参与普通合成 | 默认隐藏 |

### 普通图层 layer

`layer Caption "文字"` 声明图层。`Caption` 是 ID，后面的显示名称可省略。图层的原点是画布左上角，宽高与画布相同。

### 浮层 portal

`portal ID "显示名称" (x, y, width, height) { … }` 声明浮层。显示名称可省略。

`x`、`y` 可以为负数。例如 `portal Hint (-16, -48, 160, 40)` 向左伸出 16，底边在组件顶部上方 8。

移动或缩放某个实例时，它的浮层跟随该实例。每个实例分别计算位置和参数，不能只按 Region ID 合并浮层。

浮层内的普通内容裁剪在浮层自己声明的宽高内。其子实例的浮层仍可继续提升。复用菜单内容时，可以像[选择器示例](rendering.md)一样提取独立的 `OptionList`。

`group` 只改变局部坐标，仍沿用所在内容的绘制顺序和裁剪规则。需要跨越祖先边界时使用 Portal。

## 状态与绘制顺序

`state Primary "主要按钮" { Brand Caption }` 指定可见成员和叠放顺序。状态是有序的成员 ID 列表，每个 ID 必须指向同一 Region 中的普通图层或浮层。列表不能为空，不能重复引用成员。

- Region 内的图层按从顶到底的顺序声明。入门示例中 `Caption` 位于两个背景之上。
- 状态内的图层按从底到顶的顺序列出。`{ Brand Caption }` 先画背景，再画文字。
- 同一图层内按元素书写顺序绘制，后画的元素覆盖前面的元素。

### 普通内容与浮层的合成

1. **选择内容。** 选定状态时只显示它列出的成员。没有指定状态时合成普通图层，隐藏本 Region 的所有 Portal。子实例显式选择的状态仍然生效。
2. **绘制普通内容。** 按原有绘制顺序遍历，遇到可见 Portal 时记录所属实例、参数、到根画布的坐标变换及顺序。隐藏图层中的实例不贡献浮层。
3. **合成浮层。** 普通内容完成后，在根画布上按收集顺序绘制浮层。后收集的浮层覆盖先收集的浮层。绘制浮层时遇到子实例的浮层，追加到待绘制队列。

例如，假设 `Background` 和 `Content` 是普通图层，`Dropdown` 和 `Tooltip` 是浮层。

```lloom
state Expanded { Background Dropdown Content Tooltip }
```

最终从底到顶依次是 `Background → Content → Dropdown → Tooltip`。列表保留两类成员各自的相对顺序。首版不引入 `zIndex`。

完整示例见[选择器的定位与预览](rendering.md)。
