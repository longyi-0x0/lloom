# lloom 设计工程与应用模型

可在 Design、CLI、MCP 和 Gallery 中打开[山野行迹](../examples/design-project/lloom.design.json)。迁移已有工程时，需同时更新工程配置、页面引用和流程端点。

## 页面与呈现空间

工程根目录的 `lloom.design.json` 用 `name` 标识应用，用 `platforms` 描述 **Platform → Surface → Viewport** 三层结构。页面由设计稿中的 `@page` 路径收集，跨平台共享，不在各平台重复注册。

- **Platform（平台）** 是产品面向的端。一个应用至少有一个平台。设计者可以把手机和平板归为移动端，也可以分别设计。例如 Design 将 VS Code 放在「编辑器」平台下。平台不提供几何尺寸。
- **Surface（界面空间）** 是平台内独立的呈现形式。每个平台至少有一个空间。文件侧窗与独立窗口即使外框一样大，仍可独立打开，各有自己的背景、尺寸和页面集合。
- **Viewport（视口）** 是空间中可绘制的矩形。每个空间至少有一个视口。一起呈现在同一外框内的工具栏和内容区可以各占一个具名视口。

画板由 **页面路径、平台名和空间名（如果有）** 唯一确定。同一画板的多个 Region 分别绑定不同视口。换预设、选视口或切换状态都不产生新画板。只有 `@page` 的通用页面在页面视图中单独展示，不虚构平台归属。

按平台浏览时，若某个平台只配置一个空间，导航树和全景直接列出页面。

## 工程入口

Design Web 可以打开带配置和设计稿的工程目录。CLI 和 MCP 从输入文件所在目录向上查找最近的 `lloom.design.json`。Gallery Web 和离线画廊导出为每个设计文件查找所选目录范围内最近的配置。可运行示例见[山野行迹](../examples/design-project/trails.lloom)。

在 VS Code 中打开 `lloom.design.json` 默认进入项目画布，也可用 `lloom: Open Design Project` 命令。点击「编辑工程配置」可在画布内修改 JSON 并预览界面空间变化；「保存并应用」写回配置文件。项目画布随工作区文件更新，在图层检查中可跳转到画板的源码声明。[VS Code 宿主设计稿](../apps/design/docs/hosts/vscode.lloom)

## 平台内的流程

可选的 `flows` 数组放在所属平台下。每条跳转的 `from` 和 `to` 分别给出完整 `page` 路径，`label` 描述操作。平台使用 `surface` 时，端点只写 `page`。平台使用 `surfaces` 时，端点还需用 `surface` 指定空间名，例如从文件侧窗打开独立窗口，继续查看同一页面。目标必须是本平台已有的画板。跨平台调用和会话交接由集成方处理。

流程画布和运行预览共用这些跳转。在选定空间内优先从标有 `@entry` 的页面开始，也可以手动选起点。视口选择只定位画板内部区域。

### 运行画板事件

为流程添加可选的 `event` 字段，将画板根 Region 的输出名绑定到页面跳转。同一 Surface 的同一出发页里，每个事件名只绑定一次。省略 `event` 的流程仍通过运行预览底部的按钮触发。

```lloom
on click Discover.pill -> explore
```

```json
{
  "from": { "page": "发现路线" },
  "event": "explore",
  "to": { "page": "路线详情" },
  "label": "探索路线"
}
```

Design 运行模式从画板及组件声明的状态开始。无显式状态时采用 `default state`。点击、进入和离开对象时，宿主匹配 `click`、`pointerEnter` 或 `pointerLeave`。聚焦画板可接收 `keydown` 与 `keyup`。子组件的输出经父级 `on` 绑定继续传递。Design 使用画布中可见对象的边界测试指针位置。

事件上的 `@setState("状态ID")` 更新声明该绑定的当前实例。多个实例分别保留各自的预览状态。切换后重新绘制并重新解析可用事件。进入下一页或退出运行后，本页的运行状态结束。无效的目标状态在运行预览中报告。运行原型期间，操作不写入设计稿。

事件可同时携带[约束注解](annotations.md#约束注解)。例如返回时用 `@setState("List")` 切回列表，用 `@behavior("恢复列表位置。")` 告知实现者要保留的上下文。运行器只执行已支持的动作。局部切换与页面出口如何展示，见 [Design 状态图设计](../apps/design/docs/guides/interaction.md#从当前选区查看状态图)。

打开[山野行迹工程](../examples/design-project/lloom.design.json)，以桌面画板运行「发现路线」。点击「探索路线」进入详情页，点击「收藏」切换状态。

Wave 工程演示了主窗口、菜单栏弹窗和桌面小组件。 [工程配置](../examples/wave/lloom.design.json) · [页面与流程设计](../apps/design/docs/guides/application.md)

## 宿主解析画布尺寸

Design Web、CLI、MCP 和 Gallery Web 共用[工程配置和尺寸解析逻辑](../apps/design-project.cjs)。它们读取配置、展开预设，并通过 `DocumentOptions.resolveRegionSize` 向 Core 提供宽高。

- Region 显式声明宽高时，Core 直接使用该值。Design Web 仍会检查界面空间标记。要让工程页面脱离界面空间配置独立使用，可以补上相同的宽高。
- Region 省略宽高时，应用检查普通注解 `@page` 和 `@viewport`，再沿平台、空间和可选的视口名查找宽高。保存时保留省略形式，下一次读取可以应用新的工程配置。
- 缺少注解或找不到界面空间时，CLI 报错。Design Web 通过 `onRegionSizeError` 收集诊断，继续展示可解析的画板。

这里的宿主指读取设计稿的工具。工程中的平台由设计者命名，和使用哪个工具打开文件无关。其他宿主可以自行决定[如何提供画布尺寸](../packages/core/README.md#宿主提供画布尺寸)。Core 无需了解工程文件、Surface 名或注解含义。

## 一份工程配置

```json
{
  "name": "山野行迹",
  "platforms": {
    "桌面端": {
      "surface": "desktop",
      "flows": [
        {
          "from": { "page": "发现路线" },
          "to": { "page": "路线详情" },
          "event": "explore",
          "label": "探索路线"
        }
      ]
    },
    "移动端": { "surface": "mobile" },
    "车载端": {
      "surfaces": {
        "中控大屏": { "width": 1920, "height": 720, "safeArea": { "left": 96, "bottom": 80 } }
      }
    }
  }
}
```

在平台下用 `surface` 定义一个未命名空间，或用 `surfaces` 定义一个或多个具名空间。两者同时出现时，只读取 `surfaces`。`surfaces` 为空或无效时直接报错。

平台名在工程内唯一，空间名在平台内唯一，视口名在空间内唯一。填写的名称都不能留空、带首尾空格或包含 `/`。`surface` 和 `surfaces` 中的每个空间都支持两种值。

| 配置值 | 含义 |
| --- | --- |
| 字符串 | 引用内置的通用预设（如 `mobile`、`tablet`、`desktop`）或具体硬件型号。型号名称仅示意，支持范围以预设目录为准。 |
| 对象 | 在工程中定义界面空间。直接填写宽高，或用 `preset` 引用内置预设并覆盖部分参数。 |

例如，移动端使用 `mobile` 预设。更换预设只改 `surface` 的值，引用仍写 `@viewport("移动端")`。车载端定义了具名空间，引用写 `@viewport("车载端/中控大屏")`。

### 格式边界

空间配置必须放在 `platforms` 下的某个平台内。原来的顶层 `surfaces`、`windows`、`devices` 和 `flows` 均无效。普通 `@device` 不参与绑定。条件注解 `@!device` 和 `@!variant` 继续独立选择声明。

迁移时先明确每个旧空间所属的平台，再同步改写绑定和流程端点。例如 `Codex · 文件侧窗` 对应 `Codex/文件侧窗`。不按旧名称里的分隔符推断归属，也不为单平台工程补全省略的路径。

## 页面和普通 Region

下面的两个页面版本共享 `@page` 路径，各自从界面空间取得视口尺寸。示例界面空间使用完整外框作为视口。它们引用的 `RouteTitle` 是普通组件，必须自己声明宽高。

```lloom
@page("导航/路线地图")
@viewport("移动端")
region MapPhone {
  layer Content {
    RouteTitle title (24, 72, 240, 48)
  }
}

@page("导航/路线地图")
@viewport("车载端/中控大屏")
region MapCar {
  layer Content {
    RouteTitle title (120, 48, 240, 48)
  }
}

region RouteTitle (240, 48) {
  layer Label {
    text title (0, 32) "路线地图" { size: 24 weight: 700 }
  }
}
```

| 声明 | 宽高来源 |
| --- | --- |
| 同时有 `@page` 和 `@viewport` | 从绑定的视口继承，Region 声明省略尺寸。上例中 `MapCar` 的画布是 1920 × 720。 |
| 只有 `@page` 的通用页面 | 页面显式声明 `(宽, 高)`。 |
| 普通 Region，包括子组件 | 自己显式声明预览用的 `(宽, 高)`。普通实例按调用给出的宽高计算内部坐标。 |

普通页面注解 `@viewport` 参与视口查找。`@!variant` 是[条件注解](annotations.md#条件注解)，不提供画布尺寸。界面空间切换或预设更新后，[响应式坐标](responsive-coordinates.md)按新的画布尺寸计算，固定坐标保持原值。

## 配置视口

| 视口配置 | 可用区域 | 使用 `surface` | 使用 `surfaces` |
| --- | --- | --- | --- |
| 省略两个字段 | 整个空间，原点为 (0, 0) | `@viewport("平台名")` | `@viewport("平台名/空间名")` |
| `viewport` | 一个未命名的局部矩形 | `@viewport("平台名")` | `@viewport("平台名/空间名")` |
| `viewports` | 一个或多个具名矩形 | `@viewport("平台名/视口名")` | `@viewport("平台名/空间名/视口名")` |

`viewport` 和 `viewports` 互斥。每个矩形都必须提供有限数值 `x`、`y`、`width` 和 `height`。位置相对 Surface 左上角且非负，宽高必须为正，矩形不能超出外框。

`viewports` 必须是非空对象。即使只剩一个视口，或视口名为 `default`，引用时也必须写出视口名。

```json
{
  "name": "发布工具",
  "platforms": {
    "桌面端": { "surface": { "width": 1180, "height": 682 } },
    "Codex": {
      "surfaces": {
        "对话侧窗": {
          "width": 1180, "height": 682,
          "viewport": { "x": 300, "y": 56, "width": 666, "height": 626 }
        },
        "对话页": {
          "width": 1180, "height": 682,
          "background": "./assets/dialog.svg",
          "viewports": {
            "default": { "x": 300, "y": 56, "width": 666, "height": 626 },
            "actions": { "x": 18, "y": 560, "width": 264, "height": 48 }
          }
        }
      }
    }
  }
}
```

```lloom
@page("发布工具")
@viewport("Codex/对话页/default")
region PublishMain {
  layer Body { rect surface (0, 0, 100%, 100%) { fill: #ffffff } }
}

@page("发布工具")
@viewport("Codex/对话页/actions")
region PublishActions {
  layer Body { text title (14, 29) "发布" { size: 14 } }
}
```

两个 Region 各自使用局部原点，按配置中的视口顺序绘制，后面的区域可以覆盖前面的区域。未绑定的区域留空。

切换画板状态时，各 Region 选择同名 State。缺少该 State 的 Region 使用自己的首个 State，未声明 State 的 Region 合成全部普通图层。图层侧栏可选择视口并打开对应源码。「仅看内容」保留各视口之间的相对位置。

## 自定义界面空间与预览

| 字段 | 约定 |
| --- | --- |
| `width`、`height` | 使用画布逻辑单位，解析后都必须为正数。无预设时两项必填。 |
| `preset` | 可选。先加载内置预设，再应用工程中的显式覆盖值。例如 `"加长手机": { "preset": "mobile", "height": 900 }`。 |
| `viewport` | 单个矩形。两个视口字段均省略时占满 Surface。 |
| `viewports` | 按视口名称列出矩形。与 `viewport` 互斥。 |
| `background` | 可选。相对工程配置文件的 SVG 路径，绘制在页面后面。 |
| `safeArea` | 可选。用 `top`、`right`、`bottom`、`left` 表示距未命名视口或名为 `default` 的视口四边的安全距离。自定义界面空间未指定的边默认为 0。 |
| `radius` | 可选。屏幕圆角，用于预览裁剪。 |
| `overlay` | 可选。透明 SVG 路径相对于工程配置文件解析，覆盖完整画布，可绘制系统栏、手势条或固定控制区。 |

例如 Codex 对话侧窗的宿主外框为 1180 × 682，视口为 `{ "x": 300, "y": 56, "width": 666, "height": 626 }`。设计稿中的 (0, 0) 对应界面空间上的 (300, 56)。CLI、MCP 和 Gallery 以页面局部坐标渲染。

Design 按界面空间背景、页面、界面空间覆盖层、辅助线的顺序合成预览。页面在视口内裁剪，显式页面尺寸始终按原比例绘制。SVG 背景找不到时，Design 显示诊断，页面仍可预览。界面空间外观和辅助线独立于页面对象树。安全区只用于检查，页面仍可绘制到视口边缘。

## 项目画布与诊断

- Design Web 默认按页面分组，也可以按平台、空间、页面逐级浏览。同一页面重复绑定同一视口时，诊断会列出两处声明。
- 选择「新建页面」时，视口列表按工程配置列出可用引用。具名视口显示完整路径。
- 找不到平台或空间、缺少视口名或尺寸无效时，工程会报告诊断。其他可解析的页面仍可浏览。
- 页面已有显式尺寸时，Design Web 会提示与视口不一致的尺寸。确认后可以移除显式尺寸以继承视口宽高。
