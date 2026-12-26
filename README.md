<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo.svg" alt="lloom" width="224">
  </picture>
</h1>

**lloom 是一门空间优先的 UI 设计语言，让人和 AI 在同一份设计稿上协作。**

现在从 [lloom-workspace](https://github.com/longyi-0x0/lloom-workspace) 检出和联调各模块。语言、引擎、SDK、共享 UI、宿主、工具和技能的维护位置见[仓库迁移记录](docs/wiki/repository-migration.md)。

你可以在画布上调整布局，也可以让 AI 直接编辑 `.lloom` 文本。先确定对象如何对齐、重叠，切换状态时哪些内容可见，再决定怎样拆分组件、用什么技术实现。

[快速开始](#快速开始) · [接入 AI](#接入-ai) · [在浏览器预览](#在浏览器预览) · [示例库](examples/README.md) · [语法手册](docs/syntax/README.md) · [开发文档](#文档导航)

[![发布面板中的构建趋势图分为两种状态。完整趋势显示时间范围和日期，趋势摘要保留同一条曲线，隐藏标注。](docs/readme/overview.svg)](docs/readme/overview.lloom)

这张[对照图](docs/readme/overview.lloom)用 lloom 绘制。左侧是[发布面板](packages/ui/docs/panel.lloom)，右侧是面板中同一张趋势图 `BuildTrend` 的两种状态。

## 为什么选择 lloom

### 01　空间优先于结构

看左边的三张指标卡。它们是同一图层里的平级对象，纵坐标都是 `96`，宽度都是 `200`，彼此相隔 `16` 个单位。位置和尺寸就能表达「等宽、对齐、等距」，无需为这排卡片预先设计一棵组件树。

再看右边的两张图。同一区域（`Region`）的普通图层（`Layer`）共享原点和尺寸。状态（`State`）按从底到顶的顺序列出可见图层。`Full` 在曲线层 `Chart` 上叠加标注层 `ChartDetails`，`Summary` 只显示 `Chart`。改一次曲线，两种状态都会更新。

### 02　局部优先于全局

`Region` 定义一块可复用的设计空间。面板把趋势图放在 `(24, 216)`。进入趋势图自己的 `632 × 156` 区域后，左上角又是 `(0, 0)`。移动整张图时，曲线和标注的内部坐标都不用改。

在图层内，`Group` 还能为一组对象建立局部原点。**任务拆得越细，AI 需要考虑的空间就越小。** 例如，AI 可以先定位到面板里的趋势图，再把编辑范围缩小到标注层里的一组日期。

### 03　设计优先于实现

HTML 和 SVG 也支持定位、分组和坐标变换。lloom 将**空间关系、局部坐标系和分层合成**作为设计语言的基本概念。人和 AI 共享一份设计中间表示（Design Representation），可以直接讨论和修改画面，无需先把设计意图翻译成 DOM 层级。

仓库提供[原生 SVG 渲染器](packages/renderer-svg/README.md)。开发者也可以读取同一份[设计模型](packages/core/README.md)，用 HTML、Canvas 或其他技术实现界面。

## 核心应用模型

**一个应用有一组页面，可以面向多个平台。页面描述用户能做什么，平台、界面空间和视口描述这些功能在哪里出现。**

以音乐应用的「正在播放」为例。按页面看，可以并排比较桌面端的主窗口、菜单栏弹窗和车载端的中控大屏。按平台看，可以展开桌面端，逐个查看主窗口和弹窗里有哪些页面。两种视图共享同一组页面。

**Platform → Surface → Viewport**

| 呈现层级 | 设计时要决定什么 | 示例 |
| --- | --- | --- |
| Platform 平台 | 为哪个端设计？由产品决定划分粒度 | 移动端、车载端、Codex |
| Surface 界面空间 | 在这个端以什么形式出现？ | Codex 的插件目录或设计对话 |
| Viewport 视口 | 在这个空间的哪一块区域绘制？ | 工具结果中展示预览图的区域 |

同一页面在同一平台的同一空间中形成一张画板。工具栏和内容区可以各有一个视口，一起组成这张画板。切换设备预设可以改变尺寸，页面身份保持不变。

Design、CLI、MCP 和 Gallery 共用这套工程配置。可打开 [Wave](examples/wave/lloom.design.json) 或[山野行迹](examples/design-project/lloom.design.json)查看运行示例。 [设计工程规范](docs/design-project.md) · [Design 走查稿](apps/design/docs/index.lloom)

## 快速开始

只需 Node.js 22 或更新版本，就能渲染一张精简版趋势图。将下面的内容保存为 UTF-8 文本 `trend.lloom`。

```lloom
@gallery
region BuildTrend (280, 96) {
  layer ChartDetails {
    group dates (16, 82) {
      text start (0, 0) "周一" { size: 12 color: #ddd4ed }
      text end (248, 0) "周日" { size: 12 color: #ddd4ed align: end }
    }
  }
  layer Chart {
    rect card (0, 0, 280, 96) { fill: #30243e radius: 12 }
    path line "M16 24 C80 58 112 14 160 36 S228 38 264 56" {
      fill: none stroke: #d7f59d strokeWidth: 3
    }
    circle latest (264, 56, 4) { fill: #d7f59d }
  }
  state Full { Chart ChartDetails }
  state Summary { Chart }
}
```

在文件所在目录运行以下命令。首次运行时，`npx` 会下载 [lloom CLI](apps/cli/README.md)。

```sh
npx -y @lonyi/lloom-cli check trend.lloom
npx -y @lonyi/lloom-cli render trend.lloom --state Full > full.svg
npx -y @lonyi/lloom-cli render trend.lloom --state Summary > summary.svg
```

`check` 返回 `"rows": []` 表示没有诊断。用浏览器打开两个 SVG，只有 `full.svg` 显示「周一」和「周日」。

## 接入 AI

可以安装独立的 Codex 插件，在对话中获得 lloom 设计工作流。[lloom for Codex](https://github.com/longyi-0x0/lloom-codex)

通过 [MCP 服务](apps/mcp/README.md)，AI 可以读取本地设计稿、定位对象、提出修改并渲染草稿。使用 Codex CLI 时，运行以下命令注册服务。

```sh
codex mcp add lloom -- npx -y @lonyi/lloom-mcp
```

在 `trend.lloom` 所在目录启动 Codex，试试这个请求。

> 用 lloom 把 `trend.lloom` 里的「周一」和「周日」一起上移 4 个单位，保持曲线不动。先给我看两种状态修改前后的对照图，等我确认再写回文件。

这次修改只需要把 `dates` 的原点从 `(16, 82)` 改为 `(16, 78)`。完整图的两个日期一起上移，摘要图保持原样。

AI 可以用 `outline` 定位 `BuildTrend.ChartDetails.dates`，用 `propose` 生成局部补丁，再用 `check` 和 `render` 验证草稿。确认后用 `apply` 写回。详见[其他客户端配置](apps/mcp/README.md#在-mcp-客户端安装)。

### 从设计稿到应用

读稿与分析用 [lloom](skills/lloom/SKILL.md)，创建和审阅设计稿用 [lloom-design](skills/lloom-design/SKILL.md)，按稿开发与验收用 [lloom-implement](skills/lloom-implement/SKILL.md)。VS Code 和 Codex 各有一个宿主技能，详见[技能选择与交接](docs/skills.md)。

以[播放队列](examples/10-constraints.lloom)为例，`///` 说明浏览目的，`@layout` 指明只有列表滚动，返回事件上的 `@behavior` 和 `@a11y` 要求恢复列表位置和焦点。这些[约束注解](docs/annotations.md#约束注解)指导实现。要确认滚动有效，还需在应用里滚到最后一首、打开详情并返回。

## 在浏览器预览

准备 Node.js 22+ 和 [package.json](package.json) 指定的 pnpm 版本。若已安装 Corepack，可用 `corepack enable` 启用 pnpm。以下示例用 Python 3 启动本地静态服务器。如果已克隆仓库，在仓库根目录从第三行开始执行。

```sh
git clone https://github.com/longyi-0x0/lloom.git
cd lloom
pnpm install --frozen-lockfile
pnpm run build
python -m http.server 4173 --bind 127.0.0.1
```

- 在 **[Design 单文件编辑器](http://127.0.0.1:4173/apps/design/?document=panel)** 中打开 `trend.lloom`，切换状态、编辑对象并下载设计稿。也可以打开[示例工程](http://127.0.0.1:4173/apps/design/)或[编辑器自身的设计稿](http://127.0.0.1:4173/apps/design/?document=design)。
- 在 **[Gallery 组件画廊](http://127.0.0.1:4173/apps/design/gallery/)** 中点「打开目录」，选择 `packages/ui/docs/`，进入「数据展示 → 图表 → 构建趋势」对照首页的两种状态。也可以选择 `trend.lloom` 所在目录，画廊会收录带有 `@gallery` 注解的 Region。

## 文档导航

| 想做什么 | 从这里开始 |
| --- | --- |
| 了解 Design 的桌面与 Web 方案 | [账号、模型与工程存储](apps/design/README.md#桌面与-web-的产品设计) · [交互](apps/design/docs/README.md) · [Tauri 架构](docs/plan/design-desktop.md) |
| 理解语言设计 | [语言设计原则](docs/language-design.md) · [响应式坐标](docs/responsive-coordinates.md) · [本周活动示例](examples/07-responsive.lloom) · [周末放映示例](examples/08-schedule.lloom) |
| 学习空间布局 | [按钮状态](examples/02-buttons.lloom) · [阅读卡片与编组](examples/03-reading-card.lloom) · [城市选择器与浮层](examples/05-selector.lloom) · [跨文件组合](examples/06-trip.lloom) |
| 组织设计项目 | [核心语法](docs/syntax/README.md) · [设计变量](docs/syntax/tokens.md) · [注解与应用约定](docs/annotations.md) · [应用模型与设计工程](docs/design-project.md) |
| 编辑与分享设计稿 | [Design](apps/design/README.md#运行浏览器编辑器) · [Gallery 与离线 HTML 导出](apps/design/gallery/README.md) · [命令行与局部补丁](apps/cli/README.md) |
| 设计与实现对照 | [逐组件验收](docs/gallery/preview.md) · [Runner v1](docs/gallery/runner.md) · [画廊协议](docs/gallery/protocol.md) · [后续计划](docs/plan/component-fidelity.md) |
| 在应用中嵌入 lloom | [核心模型](packages/core/README.md) · [场景图](packages/scene/README.md) · [绘制协议](spec/drawing/v1/README.md) · [Canvas 渲染器](packages/renderer-canvas/README.md) · [SVG 渲染器](packages/renderer-svg/README.md) · [预览与画廊组件](packages/ui/README.md) · [编辑会话](packages/editor/README.md) |
| 扩展工具与宿主 | [MCP](apps/mcp/README.md) · [工具注册表](packages/tools/README.md) · [宿主接口](packages/extension-api/README.md) · [画廊视图插槽](docs/ui/slots.md) |

参与开发请参阅[架构与开发指南](docs/architecture.md)。在仓库根目录运行 `pnpm test` 构建并测试所有工作区。

[MIT 许可证](LICENSE)
