# lloom 设计工程与视口

工程根目录的 `lloom.design.json` 用 `name` 指定工程名，用 `surfaces` 定义宿主空间，可选的 `flows` 描述页面跳转。页面由设计稿里的 `@page` 自动收集，无需配置 `pages`。同时标注 `@page` 和 `@viewport` 的 Region 可以省略尺寸，继承绑定视口的宽高。

Design Web 可以打开带配置和设计稿的工程目录。CLI 和 MCP 从输入文件所在目录向上查找最近的 `lloom.design.json`。Gallery Web 和离线画廊导出为每个设计文件查找所选目录范围内最近的配置。可运行示例见[山野行迹](../examples/design-project/trails.lloom)。

在 VS Code 中打开 `lloom.design.json` 默认进入项目画布，也可用 `lloom: Open Design Project` 命令。点击「编辑工程配置」可在画布内修改 JSON 并预览宿主空间变化；「保存并应用」写回配置文件。项目画布随工作区文件更新，在图层检查中可跳转到画板的源码声明。[VS Code 宿主设计稿](../apps/design-web/docs/vscode.lloom)

## Surface 与流程

Surface 是宿主提供的界面空间，例如手机屏幕、独立窗口或 Codex 工具结果。每个 Surface 有一个或多个视口（viewport）。一个页面可以通过相同的 `@page` 路径适配多个 Surface。同一页面在同一 Surface 上的多个视口共同组成一张画板。

`flows` 按 Surface 名称列出页面跳转。每项用 `from` 和 `to` 写完整的页面路径，用 `label` 写操作名称。流程画布和运行预览共用这些跳转。Surface 中带 `@entry` 的页面优先作为默认起始页，也可在运行前手动选择。

### 运行画板事件

为流程添加可选的 `event` 字段，将画板根 Region 的输出名绑定到页面跳转。同一 Surface 的同一出发页里，每个事件名只绑定一次。省略 `event` 的流程仍通过运行预览底部的按钮触发。

```lloom
on click Discover.pill -> explore
```

```json
{
  "from": "发现路线",
  "event": "explore",
  "to": "路线详情",
  "label": "探索路线"
}
```

Design 运行模式从画板及组件声明的状态开始。无显式状态时采用 `default state`。点击、进入和离开对象时，宿主匹配 `click`、`pointerEnter` 或 `pointerLeave`。聚焦画板可接收 `keydown` 与 `keyup`。子组件的输出经父级 `on` 绑定继续传递。Design 使用画布中可见对象的边界测试指针位置。

事件上的 `@setState("状态ID")` 更新声明该绑定的当前实例。多个实例分别保留各自的预览状态。切换后重新绘制并重新解析可用事件。进入下一页或退出运行后，本页的运行状态结束。无效的目标状态在运行预览中报告。运行原型期间，操作不写入设计稿。

打开[山野行迹工程](../examples/design-project/lloom.design.json)，以桌面画板运行「发现路线」。点击「探索路线」进入详情页，点击「收藏」切换状态。

Wave 工程演示了主窗口、菜单栏弹窗和桌面小组件。 [工程配置](../apps/design-web/lloom.design.json) · [页面与流程设计](../apps/design-web/docs/application.md)

## 宿主解析画布尺寸

Design Web、CLI、MCP 和 Gallery Web 共用[工程配置和尺寸解析逻辑](../apps/design-project.cjs)。它们读取配置、展开预设，并通过 `DocumentOptions.resolveRegionSize` 向 Core 提供宽高。

- Region 显式声明宽高时，Core 直接使用该值。Design Web 仍会检查宿主空间标记。要让工程页面脱离宿主空间配置独立使用，可以补上相同的宽高。
- Region 省略宽高时，应用检查普通注解 `@page` 和 `@viewport`，再按Surface 名查找视口宽高。保存时保留省略形式，下一次读取可以应用新的工程配置。
- 缺少注解或找不到宿主空间时，CLI 报错。Design Web 通过 `onRegionSizeError` 收集诊断，继续展示可解析的画板。

其他宿主可以自行决定[如何提供画布尺寸](../packages/core/README.md#宿主提供画布尺寸)。Core 无需了解工程文件、Surface 名或注解含义。

## 一份工程配置

```json
{
  "name": "山野行迹",
  "surfaces": {
    "桌面": "desktop",
    "手机": "mobile",
    "测试机": "iPhone 16 Pro",
    "车载中控": {
      "width": 1920,
      "height": 720,
      "safeArea": { "left": 96, "bottom": 80 },
      "overlay": "./devices/car.svg"
    }
  }
}
```

`surfaces` 的键是 Surface 名，供 `@viewport` 和 `flows` 引用。值有两种写法。

| 配置值 | 含义 |
| --- | --- |
| 字符串 | 引用内置的通用预设（如 `mobile`、`tablet`、`desktop`）或具体硬件型号。型号名称仅示意，支持范围以预设目录为准。 |
| 对象 | 在工程中定义宿主空间。直接填写宽高，或用 `preset` 引用内置预设并覆盖部分参数。 |

例如，`"手机": "mobile"` 让页面使用 `@viewport("手机")`。直接写 `@viewport("mobile")` 会报错，除非清单中也有名为 `mobile` 的键。要让所有「手机」页面换用另一型号，只需修改该键的值。未列入清单的内置预设不会自动加入工程。

### 从旧配置迁移

1. 将顶层 `windows` 改为 `surfaces`。移除条目中的 `surface` 分组字段，检查 `flows` 的键是否对应实际的 Surface 名。
2. 原来省略视口或使用单个矩形的条目保留原写法。原来在 `viewport` 下按名称列出矩形的条目改用 `viewports`。
3. 对使用 `viewports` 的 Surface，补全所有省略了视口名的引用。例如把 `@viewport("聊天")` 改成 `@viewport("聊天/default")`。

旧版 `devices` 与普通 `@device` 仍可用于单视口工程。`devices` 与 `surfaces` 不能并用。条件注解 `@!device` 和 `@!variant` 独立于视口绑定。

## 页面和普通 Region

下面的两个页面版本共享 `@page` 路径，各自从宿主空间取得视口尺寸。示例宿主空间使用完整外框作为视口。它们引用的 `RouteTitle` 是普通组件，必须自己声明宽高。

```lloom
@page("导航/路线地图")
@viewport("手机")
region MapPhone {
  layer Content {
    RouteTitle title (24, 72, 240, 48)
  }
}

@page("导航/路线地图")
@viewport("车载中控")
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
| 同时有 `@page` 和 `@viewport` | 从工程宿主空间继承，Region 声明省略尺寸。上例中 `MapCar` 的画布是 1920 × 720。 |
| 只有 `@page` 的通用页面 | 页面显式声明 `(宽, 高)`。 |
| 普通 Region，包括子组件 | 自己显式声明预览用的 `(宽, 高)`。普通实例按调用给出的宽高计算内部坐标。 |

普通页面注解 `@viewport` 参与视口查找。`@!variant` 是[条件注解](annotations.md#条件注解)，不提供画布尺寸。宿主空间切换或预设更新后，[响应式坐标](responsive-coordinates.md)按新的画布尺寸计算，固定坐标保持原值。

## 配置视口

| Surface 配置 | 可用区域 | 页面引用 |
| --- | --- | --- |
| 省略两个字段 | 整个 Surface，原点为 (0, 0) | `@viewport("主窗口")` |
| `viewport` | 一个未命名的局部矩形 | `@viewport("对话侧窗")` |
| `viewports` | 一个或多个具名矩形 | `@viewport("Codex 对话页/actions")` |

`viewport` 和 `viewports` 互斥。每个矩形都必须提供有限数值 `x`、`y`、`width` 和 `height`。位置相对 Surface 左上角且非负，宽高必须为正，矩形不能超出外框。Surface 名和视口名不能为空、带首尾空格或包含 `/`。

`viewports` 必须是非空对象。即使只剩一个视口，或有视口名为 `default`，引用时也必须写全 `Surface 名/视口名`。未命名视口只写 Surface 名。

```json
{
  "name": "发布工具",
  "surfaces": {
    "主窗口": { "width": 1180, "height": 682 },
    "对话侧窗": {
      "width": 1180, "height": 682,
      "viewport": { "x": 300, "y": 56, "width": 666, "height": 626 }
    },
    "Codex 对话页": {
      "width": 1180,
      "height": 682,
      "background": "./assets/dialog.svg",
      "viewports": {
        "default": { "x": 300, "y": 56, "width": 666, "height": 626 },
        "actions": { "x": 18, "y": 560, "width": 264, "height": 48 }
      }
    }
  }
}
```

```lloom
@page("发布工具")
@viewport("Codex 对话页/default")
region PublishMain {
  layer Body { rect surface (0, 0, 100%, 100%) { fill: #ffffff } }
}

@page("发布工具")
@viewport("Codex 对话页/actions")
region PublishActions {
  layer Body { text title (14, 29) "发布" { size: 14 } }
}
```

两个 Region 各自使用局部原点，按配置中的视口顺序绘制，后面的区域可以覆盖前面的区域。未绑定的区域留空。

切换画板状态时，各 Region 选择同名 State。缺少该 State 的 Region 使用自己的首个 State，未声明 State 的 Region 合成全部普通图层。图层侧栏可选择视口并打开对应源码。「仅看内容」保留各视口之间的相对位置。

## 自定义宿主空间与预览

| 字段 | 约定 |
| --- | --- |
| `width`、`height` | 使用画布逻辑单位，解析后都必须为正数。无预设时两项必填。 |
| `preset` | 可选。先加载内置预设，再应用工程中的显式覆盖值。例如 `"加长手机": { "preset": "mobile", "height": 900 }`。 |
| `viewport` | 单个矩形。两个视口字段均省略时占满 Surface。 |
| `viewports` | 按视口名称列出矩形。与 `viewport` 互斥。 |
| `background` | 可选。相对工程配置文件的 SVG 路径，绘制在页面后面。 |
| `safeArea` | 可选。用 `top`、`right`、`bottom`、`left` 表示距未命名视口或名为 `default` 的视口四边的安全距离。自定义宿主空间未指定的边默认为 0。 |
| `radius` | 可选。屏幕圆角，用于预览裁剪。 |
| `overlay` | 可选。透明 SVG 路径相对于工程配置文件解析，覆盖完整画布，可绘制系统栏、手势条或固定控制区。 |

例如 Codex 对话侧窗的宿主外框为 1180 × 682，视口为 `{ "x": 300, "y": 56, "width": 666, "height": 626 }`。设计稿中的 (0, 0) 对应宿主空间上的 (300, 56)。CLI、MCP 和 Gallery 以页面局部坐标渲染。

Design 按宿主空间背景、页面、宿主空间覆盖层、辅助线的顺序合成预览。页面在视口内裁剪，显式页面尺寸始终按原比例绘制。SVG 背景找不到时，Design 显示诊断，页面仍可预览。宿主空间外观和辅助线独立于页面对象树。安全区只用于检查，页面仍可绘制到视口边缘。

## 项目画布与诊断

- Design Web 默认按页面分组，也可以按 Surface 分组。同一页面重复绑定同一视口时，诊断会列出两处声明。
- 选择「新建页面」时，视口列表按工程配置列出可用引用。具名视口显示完整路径。
- 找不到 Surface、缺少视口名或尺寸无效时，工程会报告诊断。其他可解析的页面仍可浏览。
- 页面已有显式尺寸时，Design Web 会提示与视口不一致的尺寸。确认后可以移除显式尺寸以继承视口宽高。
