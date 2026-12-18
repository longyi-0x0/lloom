# lloom 设计工程与设备

工程用根目录的 `lloom.design.json` 定义可用设备。同时标注 `@page` 和 `@device("工程设备名")` 的页面可省略尺寸，继承工程设备的宽高。普通 Region 和没有指定设备的页面仍须声明宽高。

Design Web 可以打开带配置和设计稿的工程目录。CLI 和 MCP 从输入文件所在目录向上查找最近的 `lloom.design.json`。Gallery Web 和离线画廊导出为每个设计文件查找所选目录范围内最近的配置。可运行示例见[山野行迹](../examples/design-project/trails.lloom)。

VS Code 的 lloom 扩展提供 `lloom: Open Design Project` 命令，也可在资源管理器中右键打开 `lloom.design.json`。项目画布随工作区文件更新，在图层检查中可跳转到画板的源码声明。[VS Code 宿主设计稿](../apps/design-web/docs/vscode.lloom)

## 宿主解析画布尺寸

Design Web、CLI、MCP 和 Gallery Web 共用[工程配置和尺寸解析逻辑](../apps/design-project.cjs)。它们读取配置、展开设备预设，并通过 `DocumentOptions.resolveRegionSize` 向 Core 提供宽高。

- Region 显式声明宽高时，Core 直接使用该值。Design Web 仍会检查设备标记。要让工程页面脱离设备配置独立使用，可以补上相同的宽高。
- Region 省略宽高时，应用检查普通注解 `@page` 和 `@device`，再按设备名查找宽高。保存时保留省略形式，下一次读取可以应用新的工程配置。
- 缺少注解或找不到设备时，CLI 报错。Design Web 通过 `onRegionSizeError` 收集诊断，继续展示可解析的画板。

其他宿主可以自行决定[如何提供画布尺寸](../packages/core/README.md#宿主提供画布尺寸)。Core 无需了解工程文件、设备名或注解含义。

## 一份工程配置

```json
{
  "name": "山野行迹",
  "devices": {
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

`devices` 是工程唯一的设备清单。键是页面引用和画布展示使用的名字。值有两种写法。

| 配置值 | 含义 |
| --- | --- |
| 字符串 | 引用内置的通用预设（如 `mobile`、`tablet`、`desktop`）或具体设备型号。型号名称仅示意，支持范围以预设目录为准。 |
| 对象 | 在工程中定义设备。直接填写宽高，或用 `preset` 引用内置预设并覆盖部分参数。 |

例如，`"手机": "mobile"` 让页面使用 `@device("手机")`。直接写 `@device("mobile")` 会报错，除非清单中也有名为 `mobile` 的键。要让所有「手机」页面换用另一型号，只需修改该键的值。未列入清单的内置预设不会自动加入工程。

## 页面和普通 Region

下面的两个页面版本共享 `@page` 路径，各自从设备取得完整画布尺寸。它们引用的 `RouteTitle` 是普通组件，必须自己声明宽高。

```lloom
@page("导航/路线地图")
@device("手机")
region MapPhone {
  layer Content {
    RouteTitle title (24, 72, 240, 48)
  }
}

@page("导航/路线地图")
@device("车载中控")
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
| 同时有 `@page` 和 `@device` | 从工程设备继承，Region 声明省略尺寸。上例中 `MapCar` 的画布是 1920 × 720。 |
| 只有 `@page` 的通用页面 | 页面显式声明 `(宽, 高)`。 |
| 普通 Region，包括子组件 | 自己显式声明预览用的 `(宽, 高)`。普通实例按调用给出的宽高计算内部坐标。 |

只有普通页面注解 `@device` 参与设备查找。`@!device` 是[条件注解](annotations.md#条件注解)，不提供画布尺寸。设备切换或预设更新后，[响应式坐标](responsive-coordinates.md)按新的画布尺寸计算，固定坐标保持原值。

## 自定义设备与预览

| 字段 | 约定 |
| --- | --- |
| `width`、`height` | 使用画布逻辑单位，解析后都必须为正数。无预设时两项必填。 |
| `preset` | 可选。先加载内置预设，再应用工程中的显式覆盖值。例如 `"加长手机": { "preset": "mobile", "height": 900 }`。 |
| `safeArea` | 可选。用 `top`、`right`、`bottom`、`left` 表示距画布四边的安全距离。自定义设备未指定的边默认为 0。 |
| `radius` | 可选。屏幕圆角，用于预览裁剪。 |
| `overlay` | 可选。透明 SVG 路径相对于工程配置文件解析，覆盖完整画布，可绘制系统栏、手势条或固定控制区。 |

Design 负责合成设备预览。系统界面覆盖在页面上，硬件遮挡位于系统界面之上，安全区辅助线可单独显示。设备外观和辅助线不进入页面的对象树。安全区不改变原点或可用的绘制坐标。例如车载中控的画布仍为 1920 × 720，安全区从 `(96, 0)` 到 `(1920, 640)`，背景仍可铺满屏幕。

## 项目画布与诊断

- 按完整的 `@page` 路径分区，同一页的各设备版本在区内并排展示。每个页面与设备的组合最多对应一张画板。设备清单不会为页面自动生成缺少的版本。
- 设备筛选按清单顺序列出项目页面实际引用的设备。预设和自定义设备使用相同的筛选方式。页面筛选与设备筛选取交集，用户自行对照画面。
- 工程设备名未声明、内置预设找不到或宽高无效时，指出引用位置和对应配置项。缺少工程配置时，无法解析省略尺寸的页面，不能猜测默认设备。其他可解析的页面仍可浏览。
- 迁移现有文件时，先把设备名和原画布尺寸登记到清单，再移除设备页面的尺寸。若旧文件同时写有设备和宽高，建议提示迁移并显示两处尺寸，避免静默改变画面。没有设备的页面和普通 Region 保留原有尺寸。
