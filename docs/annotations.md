# 注解与应用约定

[注解（Annotation）](syntax/region.md#注解)写在 `region`、`layer`、`portal` 或 `state` 声明之前。支持无参数、单个字符串或单个 JSON 对象。Core 按原顺序保留注解，SVG 渲染忽略它们。

注解的语义由各个宿主解释。`readDocument` 将注解保存在对应对象的可选 `annotations` 字段中。普通图层和浮层都位于 `region.layers`。仓库中的应用约定包括以下用途。

- **应用页面索引**（`@page`、`@device`、`@entry`）：用于 Design 视角下的多页面、多设备版本组织。
- **组件画廊**（`@gallery`）：用于 [Gallery](../apps/gallery-web/README.md) 扫描与目录分组。
- **实现绑定**（`@implementation`、`@args`）：见 [Gallery 协议草案](gallery/protocol.md)。基础画廊在目录中保留这些数据，运行组件由语言宿主负责。

同一个 Region 可以同时声明多类应用注解或任意自定义注解。Region、图层与状态的写法见[核心语法](syntax/README.md)。

---

## 应用页面注解（`@page`、`@device`、`@entry`）

`@page`、`@device` 和 `@entry` 用于按分组组织应用页面、区分同一页面的多个设备版本，以及指定项目的默认入口页面。

### 从一个页面开始

```lloom
/// 用户进入商城时首先看到的页面。
@entry
@page("商城/首页")
region Home "首页" (1200, 744) {
  layer Content {
    text title (40, 64) "欢迎来到商城" { size: 28 weight: 700 }
  }
}
```

- `@page("商城/首页")`：将 Region 登记为页面。以 `/` 分隔路径（路径段不能为空），最后一段为页面名称，前面的各段为可嵌套分组。根目录页面可写为 `@page("首页")`。
- `@entry`：无参数，标记应用项目默认打开的入口页面。移除后页面仍在目录中。
- `@device("mobile")`：接受一个非空字符串，标识当前 Region 所属的设备版本（如 `"desktop"`、`"mobile"`、`"tablet"` 或 `"车载中控"`）。未声明时视为通用画布。

每种注解在同一个 Region 上最多写一次，多条连续书写时顺序不影响索引结果。

### 应用入口与文件入口

`@entry` 仅影响应用视角的默认选页；直接打开或渲染单个文件时，仍以文件中第一个 Region 作为默认入口（显式指定的页面或渲染目标优先）。

| 场景 | 建议行为 |
| --- | --- |
| 项目只有一个入口页面 | 默认打开该页面 |
| 项目有页面，未指定入口 | 展示页面目录，供用户选择 |
| 多个不同页面声明入口 | 列出冲突的页面与源码位置，保留目录浏览，不按扫描顺序任选其一 |
| `@entry` 所在 Region 没有 `@page` | 提示补充页面路径或移除入口标记 |
| 旧文件没有任何注解 | 继续使用原有单文件编辑和渲染方式 |

### 同一页面的多个设备版本

当多个 Region 共享同一条 `@page` 路径时，目录中只显示一个页面条目，由编辑器单独切换设备版本。`@entry` 标记写在任意一个版本上即可。

```lloom
@entry
@page("账户/登录")
@device("desktop")
region LoginDesktop "桌面登录" (1440, 900) {
  layer Form {
    text title (560, 280) "登录" { size: 28 }
  }
  layer Message {
    text error (560, 340) "密码错误" { color: #b3451a }
  }
  state Default "默认" { Form }
  state Error "登录失败" { Form Message }
}

@page("账户/登录")
@device("mobile")
region LoginMobile "移动登录" (390, 844) {
  layer Form {
    text title (24, 112) "登录" { size: 24 }
  }
  layer Message {
    text error (24, 156) "密码错误" { color: #b3451a }
  }
  state Default "默认" { Form }
  state Error "登录失败" { Form Message }
}
```

| 设备 | 默认 | 登录失败 |
| --- | --- | --- |
| `desktop` | `LoginDesktop.Default` | `LoginDesktop.Error` |
| `mobile` | `LoginMobile.Default` | `LoginMobile.Error` |

- 同一 `@page` 路径下的 `@device` 名称应唯一（通用版本也只能有一个），冲突时索引会报告两处定义位置。
- 画布尺寸直接取自 Region，设备标签本身不触发自动缩放或布局。
- 切换设备时建议按 State ID 保留状态选择；目标版本缺少该 ID 时回退到首个状态并提示。
- 单文件检查可能提示未被引用的设备版本「入口未引用」，而在应用视角中每个已登记页面版本都可独立打开，无需在桌面版中嵌入移动版。

### App 自行读取注解

Core 不内置特定注解的语义校验。TypeScript 的 `Annotation.argument` 已扩展为 `string | JsonObject | undefined`。旧稿继续有效。只接受字符串的宿主应先用 `typeof argument === "string"` 判断，再调用字符串方法。

---

## 画廊注解（`@gallery`）

`@gallery` 将 Region 加入 [Gallery](../apps/gallery-web/README.md) 的组件目录。

```lloom
@gallery("数据展示/图表")
region BuildTrend "构建趋势" (632, 156) {
  layer Details "标注" {
    text label (20, 28) "最近七天" { size: 14 }
  }
  layer Chart "趋势线" {
    path series "M20 100 L210 78 L420 92 L612 48" {
      fill: none stroke: #604bef strokeWidth: 3
    }
  }

  state Full "完整趋势" { Chart Details }
  state Summary "趋势摘要" { Chart }
}
```

| Region 前的标记 | 画廊中的位置 |
| --- | --- |
| 无注解 | 不单独列入画廊 |
| `@gallery` | 项目根目录 |
| `@gallery("数据展示/图表")` | 「数据展示」下的「图表」子分组 |

- 带参数时使用单个字符串，以 `/` 分隔分组（路径段不能为空），同一 Region 最多声明一次。
- 组件显示名称取 Region 的显示名称，省略时使用 Region ID。
- Gallery 按声明文件收集组件，跨文件导入仍指向原声明；不同文件中的相同分组路径会合并为一棵树，同一级目录可同时包含子分组与组件。

```text
数据展示
├── 图表
│   └── 构建趋势
│       ├── 完整趋势
│       └── 趋势摘要
└── 指标卡片
```

选中分组时显示组件列表；选中组件时列出所有状态的对照预览；选中单个状态时显示「预览」和「源码」；无状态组件直接显示默认预览。
