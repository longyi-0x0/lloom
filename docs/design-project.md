# lloom 设计工程与视窗

工程用根目录的 `lloom.design.json` 定义可用视窗。同时标注 `@page` 和 `@viewport("工程视窗名")` 的页面可省略尺寸，继承指定内容区的宽高。一个视窗可以提供多个并列的内容区。普通 Region 和没有指定视窗的页面仍须声明宽高。一个视窗可以是手机屏幕、独立窗口或 Codex 对话页。

Design Web 可以打开带配置和设计稿的工程目录。CLI 和 MCP 从输入文件所在目录向上查找最近的 `lloom.design.json`。Gallery Web 和离线画廊导出为每个设计文件查找所选目录范围内最近的配置。可运行示例见[山野行迹](../examples/design-project/trails.lloom)。

在 VS Code 中打开 `lloom.design.json` 默认进入项目画布，也可用 `lloom: Open Design Project` 命令。点击「编辑工程配置」可在画布内修改 JSON 并预览视窗变化；「保存并应用」写回配置文件。项目画布随工作区文件更新，在图层检查中可跳转到画板的源码声明。[VS Code 宿主设计稿](../apps/design-web/docs/vscode.lloom)

## Surface 与流程

在项目工作区，Surface 表示宿主提供的界面空间。默认每个已绑定的视窗各形成一个 Surface。可以在多个 `windows` 条目中设置同名的 `surface`，把它们归到同一个宿主空间。页面用相同的 `@page` 路径参加多个 Surface，或在同一个 Surface 下提供多个视窗版本。

`flows` 按 Surface 名称列出页面跳转。每项用 `from` 和 `to` 写完整的页面路径，用 `label` 写操作名称。流程画布和运行预览共用这些跳转。Surface 中带 `@entry` 的页面优先作为默认起始页，也可在运行前手动选择。

Wave 工程演示了主窗口、菜单栏弹窗和桌面小组件。 [工程配置](../apps/design-web/lloom.design.json) · [页面与流程设计](../apps/design-web/docs/application.md)

## 宿主解析画布尺寸

Design Web、CLI、MCP 和 Gallery Web 共用[工程配置和尺寸解析逻辑](../apps/design-project.cjs)。它们读取配置、展开视窗预设，并通过 `DocumentOptions.resolveRegionSize` 向 Core 提供宽高。

- Region 显式声明宽高时，Core 直接使用该值。Design Web 仍会检查视窗标记。要让工程页面脱离视窗配置独立使用，可以补上相同的宽高。
- Region 省略宽高时，应用检查普通注解 `@page` 和 `@viewport`，再按视窗名查找内容区宽高。保存时保留省略形式，下一次读取可以应用新的工程配置。
- 缺少注解或找不到视窗时，CLI 报错。Design Web 通过 `onRegionSizeError` 收集诊断，继续展示可解析的画板。

其他宿主可以自行决定[如何提供画布尺寸](../packages/core/README.md#宿主提供画布尺寸)。Core 无需了解工程文件、视窗名或注解含义。

## 一份工程配置

```json
{
  "name": "山野行迹",
  "windows": {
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

`windows` 是工程唯一的视窗清单。键是页面引用和画布展示使用的名字。值有两种写法。

| 配置值 | 含义 |
| --- | --- |
| 字符串 | 引用内置的通用预设（如 `mobile`、`tablet`、`desktop`）或具体硬件型号。型号名称仅示意，支持范围以预设目录为准。 |
| 对象 | 在工程中定义视窗。直接填写宽高，或用 `preset` 引用内置预设并覆盖部分参数。 |

例如，`"手机": "mobile"` 让页面使用 `@viewport("手机")`。直接写 `@viewport("mobile")` 会报错，除非清单中也有名为 `mobile` 的键。要让所有「手机」页面换用另一型号，只需修改该键的值。未列入清单的内置预设不会自动加入工程。

旧工程可继续使用 `devices` 和普通 `@device`。新工程使用 `windows` 和 `@viewport`。迁移时将旧配置键重命名为 `windows`，并替换普通注解。每份配置只使用其中一个清单键。`@!device` 和 `@!variant` 是通用条件注解，迁移工程配置时可以保留原有条件名。

## 页面和普通 Region

下面的两个页面版本共享 `@page` 路径，各自从视窗取得内容区尺寸。示例视窗使用完整外框作为内容区。它们引用的 `RouteTitle` 是普通组件，必须自己声明宽高。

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
| 同时有 `@page` 和 `@viewport` | 从工程视窗继承，Region 声明省略尺寸。上例中 `MapCar` 的画布是 1920 × 720。 |
| 只有 `@page` 的通用页面 | 页面显式声明 `(宽, 高)`。 |
| 普通 Region，包括子组件 | 自己显式声明预览用的 `(宽, 高)`。普通实例按调用给出的宽高计算内部坐标。 |

普通页面注解 `@viewport` 参与内容区查找。`@!variant` 是[条件注解](annotations.md#条件注解)，不提供画布尺寸。视窗切换或预设更新后，[响应式坐标](responsive-coordinates.md)按新的画布尺寸计算，固定坐标保持原值。

## 一个视窗的多个内容区

用 `@viewport("视窗名/内容区名")` 定位具名内容区。`@viewport("视窗名")` 等价于 `@viewport("视窗名/default")`。视窗名和内容区名使用 `/` 分隔。

```json
{
  "name": "发布工具",
  "windows": {
    "Codex 对话页": {
      "width": 1180,
      "height": 682,
      "background": "./assets/dialog.svg",
      "viewport": {
        "default": { "x": 300, "y": 56, "width": 666, "height": 626 },
        "actions": { "x": 18, "y": 560, "width": 264, "height": 48 }
      }
    }
  }
}
```

```lloom
@page("发布工具")
@viewport("Codex 对话页")
region PublishMain {
  layer Body { rect surface (0, 0, 100%, 100%) { fill: #ffffff } }
}

@page("发布工具")
@viewport("Codex 对话页/actions")
region PublishActions {
  layer Body { text title (14, 29) "发布" { size: 14 } }
}
```

两个 Region 各自使用局部原点，按配置中的内容区顺序绘制，后面的区域可以覆盖前面的区域。未绑定的区域留空。具名写法可以省略 `default`，这时页面需要明确写出内容区名。

切换画板状态时，各 Region 选择同名 State。缺少该 State 的 Region 使用自己的首个 State，未声明 State 的 Region 合成全部普通图层。图层侧栏可选择内容区并打开对应源码。「仅看内容」保留各内容区之间的相对位置。

## 自定义视窗与预览

| 字段 | 约定 |
| --- | --- |
| `width`、`height` | 使用画布逻辑单位，解析后都必须为正数。无预设时两项必填。 |
| `preset` | 可选。先加载内置预设，再应用工程中的显式覆盖值。例如 `"加长手机": { "preset": "mobile", "height": 900 }`。 |
| `viewport` | 可选。可写一个矩形作为 `default`，也可写一个以内容区名称为键的矩形对象。省略整个字段时，`default` 等于完整视窗。 |
| `background` | 可选。相对工程配置文件的 SVG 路径，绘制在页面后面。 |
| `safeArea` | 可选。用 `top`、`right`、`bottom`、`left` 表示距默认内容区四边的安全距离。自定义视窗未指定的边默认为 0。 |
| `radius` | 可选。屏幕圆角，用于预览裁剪。 |
| `overlay` | 可选。透明 SVG 路径相对于工程配置文件解析，覆盖完整画布，可绘制系统栏、手势条或固定控制区。 |

例如 Codex 对话侧窗的宿主外框为 1180 × 682，内容区为 `{ "x": 300, "y": 56, "width": 666, "height": 626 }`。设计稿中的 (0, 0) 对应视窗上的 (300, 56)。CLI、MCP 和 Gallery 以页面局部坐标渲染。

Design 按视窗背景、页面、视窗覆盖层、辅助线的顺序合成预览。页面在内容区内裁剪，显式页面尺寸始终按原比例绘制。SVG 背景找不到时，Design 显示诊断，页面仍可预览。视窗外观和辅助线独立于页面对象树。安全区只用于检查，页面仍可绘制到内容区边缘。

## 项目画布与诊断

- Design Web 以页面为行、视窗为列。同一页面和视窗的各内容区合成到一张画板。一个内容区重复声明时提示两处来源。
- 视窗筛选按清单顺序列出项目页面实际引用的视窗。预设和自定义视窗使用相同的筛选方式。页面筛选与视窗筛选取交集，用户自行对照画面。
- 工程视窗名未声明、内置预设找不到或宽高无效时，指出引用位置和对应配置项。缺少工程配置时，无法解析省略尺寸的页面，不能猜测默认视窗。其他可解析的页面仍可浏览。
- 迁移现有文件时，先把视窗名和原画布尺寸登记到清单，再移除视窗页面的尺寸。若旧文件同时写有视窗和宽高，建议提示迁移并显示两处尺寸，避免静默改变画面。没有视窗的页面和普通 Region 保留原有尺寸。
