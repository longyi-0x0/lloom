# 注解与应用约定

[普通注解](syntax/region.md#注解)写在 `region`、`token`、`layer`、`portal`、`state` 或 [`on`](syntax/events.md) 声明之前。支持无参数、单个字符串或单个 JSON 对象。Core 按原顺序保留注解，SVG 渲染忽略普通注解。

宿主解释注解的应用含义。按[语言设计原则](language-design.md)，`@page`、`@viewport` 和 `@gallery` 都是应用元数据。在[设计工程](design-project.md#宿主解析画布尺寸)中，Design Web 和 CLI 根据页面与视口注解查询宽高，通过 `resolveRegionSize` 提供给 Core。

`readDocument` 将注解保存在对应对象的可选 `annotations` 字段中。普通图层和浮层都位于 `region.layers`。仓库中的应用约定包括以下用途。

- **应用页面索引**（`@page`、`@viewport`、`@entry`）：用于 Design 视角下的多页面、多视口版本组织。
- **组件画廊**（`@gallery`）：用于 [Gallery](../apps/design/gallery/README.md) 扫描与目录分组。
- **原型动作**（`@setState`）：Design 在[运行画板事件](design-project.md#运行画板事件)时切换声明该事件的实例状态。
- **[约束注解](#约束注解)**：设计师和实现者用普通注解记录画面无法充分表达的要求。

## 约束注解

一张静态图可以画出滚动条，却无法说明滚动时哪些区域保持原位。[播放队列示例](../examples/10-constraints.lloom)用三种方式交代同一段操作。

1. [文档注释 `///`](syntax/file.md#注释与说明文字) 解释用户为什么要查看详情，记录设计理由与可选建议。紧贴 Region 或其第一条注解。
2. 图层和状态画出列表与详情。`on` 和 `@setState` 声明打开、返回两条路径。
3. 约束注解补充实现应满足的要求。标题与播放栏固定，列表独立滚动，返回后恢复列表位置和焦点。

### 选择名称

| 写法 | 适用范围 | 可观察的结果 |
| --- | --- | --- |
| `@layout("仅曲目列表纵向滚动。")` | 布局、伸缩、溢出 | 列表移动时标题与底栏保持原位 |
| `@behavior("返回时恢复列表的滚动位置。")` | 操作结果与上下文 | 回到同一行和原来的视口偏移 |
| `@data("队列来自当前播放会话。")` | 数据来源、数量、边界情况 | 切换播放会话后显示对应队列 |
| `@motion("详情从右侧滑入。")` | 过渡方向、时长、缓动 | 进入时从画面右侧开始移动 |
| `@a11y("焦点回到打开详情的曲目。")` | 键盘、焦点、辅助技术 | 返回后可从原曲目继续键盘导航 |
| `@constraint("输入框由宿主提供。")` | 其余实现限制 | 嵌入宿主后只有一个输入框 |

### 一条注解对应一个验收项

**如果两个结果可以分别通过或失败，就写两条。** 每条使用一个非空字符串，同名约束直接换行重复，使用英文双引号，行尾无需续行符。以下四条都作用于同一个 Region。

```lloom
@layout("标题固定在顶部。")
@layout("播放栏固定在底部。")
@layout("曲目列表独立纵向滚动。")
@layout("内容不足一屏时隐藏滚动条。")
region Queue (360, 416) {
  layer Frame { text title (22, 40) "播放队列" }
}
```

这里省略了其余图层，完整稿见[播放队列](../examples/10-constraints.lloom)。最后一条的条件与结果需要一起验证。方向和时长可以分别验收，分别写两条 `@motion`。读取、展示和验收都保留声明顺序与每条原文，即使名称相同也不合并。

这是六种约束注解的书写约定。Core 能保留同名普通注解，不检查自然语言中有几项要求。其他注解遵循各自的宿主规则，例如一次事件绑定只使用一个 `@setState`。

### 声明位置与作用范围

优先写在最接近要求的声明前。只写已确定且会影响实现的要求。坐标、状态和事件已经表达的内容无需复述。

| 位置 | 约束适用范围 |
| --- | --- |
| `region` | 整个页面或组件。共享组件的通用要求适用于其各个实例 |
| `layer`、`portal` | 该层或浮层中的内容。只针对一个实例时在父层的约束中点名该实例 |
| `state`、`default state` | 当前 Region 处于该状态时的要求 |
| `on` | 对应该绑定的触发、过渡或后续结果，可与 `@setState` 并列 |

例如，以下声明来自播放队列的返回操作。

```lloom
@behavior("返回时恢复列表的滚动位置。")
@a11y("焦点回到打开详情的曲目。")
@setState("List")
on click Info.back in Detail -> closeTrack
```

图元、编组和组件实例前不能直接放置注解。Token 虽然支持普通注解，以上设计交接约定只用于表中声明。读取时合看页面、实例所在层、组件定义和当前有效的状态及事件。相同名称不表示覆盖，遇到矛盾应列出来源与受影响的行为，避免用位置或顺序猜测优先级。

### 能力边界

这些名称属于应用约定。Core 以普通注解解析和写回，允许宿主忽略。名称没有 `!` 前缀，不参与条件选择。其他参数形式仍按普通注解保留，不推断其设计要求。约束文本不会改变几何、派发事件、接入数据或执行脚本。`check` 通过也不能证明应用满足这些要求。

[设计技能](../skills/lloom-design/SKILL.md)负责记录约束，[实现技能](../skills/lloom-implement/SKILL.md)负责在真实宿主中验证。工具未展示约束时可[从源码读取](../apps/mcp/README.md#读取设计说明与约束)。旧稿可以逐步补充，缺少注解时结合已有行为和用户需求判断。

## 条件注解

条件注解 `@!name("选项")` 决定哪些 Token 和 Region 参与名称绑定。Core 负责解析、校验并根据宿主传入的选择和回退规则绑定名称。宿主决定 `name` 和选项的含义以及如何让用户选择。新增条件空间不需要修改 Core。

每条声明最多有一个条件注解，选项必须是非空字符串，可以和多个普通注解并用。

```lloom
@!theme("晨光") token Color = { paper: #fff9ed ink: #1e3440 }
@!theme("夜色") token Color = { paper: #182038 ink: #f2edff }

@!corners("圆角") token Radius = 20
@!corners("直角") token Radius = 0

@page("便笺")
@!variant("桌面")
region Note (640, 320) {
  layer Base { rect paper (0, 0, 640, 320) { fill: Color.paper radius: Radius } }
}

@page("便笺")
@!variant("手机")
region Note (320, 440) {
  layer Base { rect paper (0, 0, 320, 440) { fill: Color.paper radius: Radius } }
}
```

在同一模块内，注解名定义条件空间，参数定义互斥选项。每个选项必须提供相同的标识符集合和声明种类，顺序可以不同。例如给晨光添加 `token Shadow` 后，夜色也必须声明 `token Shadow`。如果希望阴影独立切换，给两份 Shadow 声明使用单独的 `@!shadow`。同一选项内、不同条件空间之间、与普通声明或导入之间的重名仍会报错。

上例中的两个 `Note` 只有一个参与绑定。普通 `@viewport` 用于页面索引，要求同一模块中的 Region 使用不同标识符。`@!variant` 由条件选择决定绑定到哪个声明。

Design 单文件编辑器从当前文件和导入中按名称收集选项，每个名称生成一个下拉框。上例中的 `theme`、`corners`、`window` 可独立切换。默认使用首次出现的选项，跨模块共享同名选择，某模块没有该选项时使用模块内的首项。切换只改变预览，下载保留所有声明。编辑器预览时还会按模块检查各选项的 Token 字段、嵌套结构和叶子类型是否一致，具体值可以不同。

```js
const doc = readDocument(source, "Note", {
  conditions: { theme: "夜色", corners: "直角", window: "手机" }
})
// doc.conditions 中每项包含 name、values、selected
```

一次 `readDocument` 或 `readDocuments` 调用为入口及其导入收集条件。同一入口的各 Region 可能返回相同的条件列表，即使某个 Region 没有引用对应声明。条件在状态合成之前绑定，`doc.conditions` 不记录某个状态或实例实际用到了哪些条件。独立读取的入口可由宿主传入不同选择。

Design 工程视图在侧栏「预览条件」合并画板入口及其导入的可选值。展开文件数可查看入口路径。同名选择应用于本次工程预览，跨页面、全景和运行生效。「按文件默认」不传该项，允许各入口保留各自的默认值。「恢复默认」后需点「应用」。条件名称没有内置业务含义，需独立切换时使用不同名称。

迁移旧的实验性主题时，将 `@theme("晨光")` 改为 `@!theme("晨光")`，并为每个选项补齐所有同名声明。未加 `!` 的注解不参与条件选择。

---

## 应用页面注解（`@page`、`@viewport`、`@entry`）

`@page`、`@viewport` 和 `@entry` 用于按分组组织应用页面、区分同一页面的多个视口版本，以及指定项目的默认入口页面。

下文的单文件示例显式声明尺寸。[设计工程](design-project.md)可以为绑定视口的页面提供尺寸。平台使用 `surface` 时写 `@viewport("平台名")`，使用 `surfaces` 时写 `@viewport("平台名/空间名")`。绑定具名视口时，在路径末尾加上 `/视口名`。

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
- `@viewport("移动端/主界面")` 将当前 Region 绑定到移动端的主界面。未声明时视为通用画布。

每种注解在同一个 Region 上最多写一次，多条连续书写时顺序不影响索引结果。

### 应用入口与文件入口

`@entry` 仅影响应用视角的默认选页；直接打开或渲染单个文件时，仍以文件中第一个 Region 作为默认入口（显式指定的页面或渲染目标优先）。

| 场景 | 建议行为 |
| --- | --- |
| 当前空间只有一个入口页面 | 默认打开该页面 |
| 当前空间有页面，未指定入口 | 展示页面目录，供用户选择 |
| 同一空间的多个不同页面声明入口 | 列出冲突的页面与源码位置，保留目录浏览，不按扫描顺序任选其一 |
| `@entry` 所在 Region 没有 `@page` | 提示补充页面路径或移除入口标记 |
| 旧文件没有任何注解 | 继续使用原有单文件编辑和渲染方式 |

### 同一页面的多个视口版本

当多个 Region 共享同一条 `@page` 路径时，目录中只显示一个页面条目，同一平台的同一空间可分别绑定多个视口。工程运行时按空间确定入口，同一画板只需在一个视口上标记 `@entry`。

```lloom
@entry
@page("账户/登录")
@viewport("桌面端/主窗口")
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
@viewport("移动端/主界面")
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

| 视口 | 默认 | 登录失败 |
| --- | --- | --- |
| `桌面端/主窗口` | `LoginDesktop.Default` | `LoginDesktop.Error` |
| `移动端/主界面` | `LoginMobile.Default` | `LoginMobile.Error` |

- 同一 `@page` 路径下的 `@viewport` 名称应唯一（通用版本也只能有一个），冲突时索引会报告两处定义位置。
- 当前单文件模式下，画布尺寸直接取自 Region，视口标签本身不触发自动缩放或布局。
- 切换视口时建议按 State ID 保留状态选择；目标版本缺少该 ID 时回退到首个状态并提示。
- 单文件检查可能提示未被引用的视口版本「入口未引用」，而在应用视角中每个已登记页面版本都可独立打开，无需在桌面版中嵌入移动版。

### App 自行读取注解

应用负责解释 `@page`、`@viewport`、`@entry` 和 `@gallery`。普通注解的 `Annotation.argument` 为 `string | JsonObject | undefined`，需要读取字符串的宿主可用 `typeof argument === "string"` 检查。条件注解带有 `conditional: true`。

---

## 画廊注解（`@gallery`）

`@gallery` 将 Region 加入 [Gallery](../apps/design/gallery/README.md) 的公开目录。左侧树的分组来自注解路径，组件节点来自 Region，状态子节点来自 State。路径只写分组，最后一段也属于分组。目录由设计稿独立生成，浏览设计无需安装组件实现。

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

分组和显示名只影响浏览。定位组件使用声明文件和 Region ID，定位状态再加 State ID。收录不代表承诺交付，未收录的内部组件也可作为独立验收对象。设计侧数据见 [Gallery 协议](gallery/protocol.md)，实现侧接入见 [Preview 方案](plan/component-preview.md)。
