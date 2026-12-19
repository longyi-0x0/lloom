# 事件声明 on

`on` 写在 Region 内，与 `layer`、`portal` 和 `state` 同级。它声明从哪里接收哪种事件，以及向外提供什么名字。只给图元加一个 ID 就能绑定事件，无需为它创建 Region。

```lloom
region Dialog (240, 64) {
  layer Content {
    text title (16, 36) "移除文件"
    rect control (144, 12, 80, 40) { fill: #eeeeee radius: 8 }
  }
  on click Content.title
  on click Content.control -> cancel
  on keydown
}
```

| 声明 | 输入来源 | 对外名称 |
| --- | --- | --- |
| `on click Content.title` | 标题图元的 `click` | `Content.title.click` |
| `on click Content.control -> cancel` | 矩形的 `click` | `cancel` |
| `on keydown` | 当前 Region 的 `keydown` | `keydown` |

## 语法与目标

```text
on 事件类型 [目标路径] [in 状态ID] [-> 对外名称]
```

- 事件类型由宿主提供，可以是 `click`、`pointerEnter`、`long-press` 或子组件的 `press`。名称区分大小写。Core 没有事件白名单。
- 省略目标时绑定当前 Region。指定目标时，从当前 Region 的普通图层或浮层开始写，依次列出有 ID 的编组和目标元素，例如 `Content.row.control`。图元、编组和组件实例都可以作为目标。匿名下标不能用于绑定。
- 路径到组件实例为止。父组件可以接收实例提供的事件，无需访问子组件内部的图层。宿主负责区分同一组件的不同实例，并把事件传给对应的父组件。
- 默认名称为 `目标路径.事件类型`，当前 Region 的默认名称为事件类型。`->` 给这条绑定指定唯一的输出名，原来的类型和路径仍保留在绑定中。箭头后只写名称，不执行函数或脚本。
- 名称沿用[标识符规则](file.md#标识符与对象路径)。包含点的 ID 在源码中用双引号括起。Core 的 `target` 和带路径的默认名称用 `part()` 逐段转义，例如 `on click Content."row.1".ok` 的默认名称为 `Content.row%2E1.ok.click`。

## 状态和注解

[播放控制示例](../../examples/09-events.lloom)中，子组件 `Control` 声明 `on click -> press`。父组件 `Player` 中的实例名为 `button`，在两个状态下分别提供暂停和播放事件。

```lloom
@setState("Paused")
on press Content.button in Playing -> pause
@setState("Playing")
on press Content.button in Paused -> play
```

`in Playing` 限定绑定生效的状态，不会切换状态。Core 校验目标路径与状态 ID。同一目标和事件类型可以有一条通用声明和各状态的专用声明。当前状态的专用声明优先于通用声明，与书写顺序无关。同一范围内重复绑定会报错。

`@setState` 是 Design 工程预览支持的[普通注解](../annotations.md)。Core 解析参数并按顺序保留注解。宿主可以检查参数后执行切换，也可以忽略它。删除两条注解后，事件的名称和生效条件保持不变。`@!name` 仅用于 Region 和 Token 声明。

## 宿主读取

```js
import { readDocument, resolveEvents } from "@lonyi/lloom-core";

// source 为 examples/09-events.lloom 的全文
const player = readDocument(source);
const bindings = resolveEvents(player, "Playing");
const pause = bindings.find(event => event.name === "pause");
// pause.type === "press"
// pause.target === "Content.button"
// pause.annotations[0] 为 { name: "setState", argument: "Paused" }
```

`region.events` 保存全部声明，没有声明时可省略。`readSourceRegions` 还为每条声明提供从第一条注解或 `on` 开始的源码范围 `range`，结束位置不含在内。

`resolveEvents(region, stateId?)` 只返回当前生效的绑定，跳过隐藏图层和浮层上的目标。省略状态时按 Region 的 [`default state`](region.md#默认状态) 解析。Region 未声明默认状态时按普通图层合成规则解析，忽略带 `in` 的声明。宿主负责命中测试、监听输入、派发事件和处理应用行为。静态绘制结果不受事件声明影响。
