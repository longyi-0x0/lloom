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
- 路径可以经过调用方自己写的内联插槽。独立 Region 的内部图层仍属于该 Region，父组件可以接收实例提供的事件。宿主负责区分同一组件的不同实例，并把事件传给对应的父组件。
- 默认名称为 `目标路径.事件类型`，当前 Region 的默认名称为事件类型。`->` 给这条绑定指定唯一的输出名，原来的类型和路径仍保留在绑定中。箭头后只写名称，不执行函数或脚本。
- 名称沿用[标识符规则](file.md#标识符与对象路径)。包含点的 ID 在源码中用双引号括起。Core 的 `target` 和带路径的默认名称用 `part()` 逐段转义，例如 `on click Content."row.1".ok` 的默认名称为 `Content.row%2E1.ok.click`。

## 插槽上的事件

### 调用方绑定内联内容

元素默认没有事件。调用方可以在自己的 Region 中用 `图层.实例.插槽名.元素` 绑定内联内容。路径写调用处的 `Actions`，无需知道 Card 内部的图层和放置 ID。命名编组和嵌套内联填充按源码层级继续写。

```lloom
region Page (300, 72) {
  layer Main {
    Card profile (0, 0, 300, 72) {
      Actions {
        Button follow (0, 0, 120, 40)
        Button message (136, 0, 120, 40)
      }
    }
  }
  on click Main.profile.Actions.follow -> followUser
  on click Main.profile.Actions.message -> sendMessage
}

region Card (300, 72) {
  slot Actions
  layer Footer { Actions controls (16, 16, 268, 40) }
}

region Button (120, 40) {
  layer Main { rect surface (0, 0, 120, 40) }
}
```

在 Design 原型中，去掉这两条 `on` 后，点击按钮没有输出。若 Button 声明了 `on click -> press`，调用方应改用 `on press Main.profile.Actions.follow` 接收它发布的事件。调用方绑定的 `in` 和 `@setState` 都作用于调用方。同一插槽多处放置时共用声明，每次命中仍对应一个具体位置。

路径不能停在插槽名，也不能穿过 `Actions: ProfileActions` 去引用 ProfileActions 内部元素。独立组件通过事件输出与外部组合。参见[创作者名片](../../examples/11-slots.lloom)中的头像事件。

### 容器接收事件

在 Design 原型中，容器可以绑定[插槽](region.md#插槽-slot)的放置 ID。下面的按钮发布 `press`，Card 在 `Main.actions` 上接收它并发布 `follow`，页面再接收 `follow`。

```lloom
region Page (120, 40) {
  layer Main {
    Card profile (0, 0, 120, 40) {
      Actions { Button follow (0, 0, 120, 40) }
    }
  }
  on follow Main.profile -> followUser
}

region Card (120, 40) {
  slot Actions
  layer Main { Actions actions (0, 0, 120, 40) }
  on press Main.actions -> follow
}

region Button (120, 40) {
  layer Main { rect surface (0, 0, 120, 40) }
  on click -> press
}
```

改为 `Actions: Button` 也能接收相同输出。内联块没有独立事件作用域。调用方对内联目标的显式绑定优先，未匹配时再尝试容器的放置位置绑定。每个放置位置独立保存子实例状态，`@setState` 修改绑定所在实例。

直接写 `on click Main.actions` 会让整个外框可点，即使填充为空。仅在有按钮时响应操作，可绑定按钮发布的 `press`。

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
