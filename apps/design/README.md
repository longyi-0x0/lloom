# lloom Design

lloom Design 把画布、手动编辑和 Agent 审阅放在同一个工作区。桌面版面向本地工程，网页版面向云端工程。两端共用编辑器和画布，工程存放的位置决定由谁运行工具和保存文件。

**当前进度**　仓库已提供[浏览器编辑器](#运行浏览器编辑器)和[产品设计稿](#产品设计稿)。本地开发预览仍可直接打开，修改后下载文件。Tauri 桌面应用、登录、官方模型网关、云端工程和独立 Agent 运行时均为规划中的能力。

## 桌面与 Web 的产品设计

| 能力 | 桌面版（Tauri 2） | 网页版 |
| --- | --- | --- |
| 账号 | 可选，未登录也能打开工程、编辑和配置模型 | 必须登录才能进入工作区 |
| 模型 | 自己的 API Key、本地模型，登录后增加官方模型 | 仅提供账号可用的官方模型 |
| 工程与历史 | 本机文件和本地版本记录 | 云端工程和版本记录 |
| Agent 与工具 | 在本机执行，桌面宿主负责读写 | 在服务端执行，云端工作区负责读写 |
| 画布 | 在 Tauri WebView 中渲染 | 在浏览器中按需渲染 |

### 登录后模型列表如何变化

桌面版在「我的模型」中保留用户配置的服务和本地模型。用户的 API Key 由系统凭据库保存，桌面应用直接调用所选服务。登录后，模型选择器增加「lloom 官方」分组。退出登录后移除官方选项，保留个人配置。登录和切换模型都不会迁移工程。

两端使用官方模型时，客户端用登录会话访问 lloom 服务。模型网关校验账号权限与额度，选择供应商并记录用量。供应商密钥只保存在服务端，用户无需领取或填写官方 API Key。桌面端调用远程模型前展示接收方和要发送的选区、源码片段或图片。需要完全离线时可选本地模型。

### 一次修改在哪里完成

以「把选中的封面改成黑胶唱片」为例，两端计划复用同一套 TypeScript Agent 内核和 [lloom 工具契约](../../packages/tools/README.md)。Agent 根据选区和版本生成草稿，检查受影响的状态，展示原稿与提案。用户确认后，负责保存的宿主重新核对版本。若期间有其他修改，先解决冲突。

- **桌面版**在本机读取工程、执行工具、渲染预览和写回磁盘。即使选择官方模型，网关也只负责推理请求，文件写入权始终由桌面宿主管理。
- **网页版**按需取得当前画板及其依赖，在浏览器中渲染和交互。手动修改同步到云端。Agent 直接在云端工程上生成独立草稿，浏览器接收进度和差异，无需下载整个工程或手动上传修改。关闭页面后任务可以继续，重新打开后可接着审阅。只有确认应用后，服务端才将提案写入工程。

## 运行浏览器编辑器

从仓库根目录运行 `pnpm run build` 并按[根 README](../../README.md#在浏览器预览)启动静态服务器。打开 [Design](http://127.0.0.1:4173/apps/design/) 即可查看 Wave。也可打开[单文件编辑器](index.html?document=panel)、[编辑器设计稿](index.html?document=design)或 [Gallery 设计稿](index.html?document=gallery)。

| 工程 | 目录 | 用途 |
| --- | --- | --- |
| [Design](lloom.design.json) | `apps/design/` | 产品走查、桌面与插件设计稿 |
| [Wave](../../examples/wave/lloom.design.json) | `examples/wave/` | 浏览器默认示例，包含音乐应用的页面、空间和流程 |

## 产品设计稿

从 `docs/index.lloom` 开始走查。修改页面看 `pages/`，共享组件看 `shared/`，Web、VS Code 和插件适配看 `hosts/`，交互与架构说明在 `guides/`。

**[打开产品走查稿](docs/index.lloom)** · [交互说明](docs/guides/interaction.md) · [桌面与插件架构](docs/guides/architecture.md)

在 Wave 工程中选中正在播放页的方形封面，要求“试试黑胶唱片的效果。保留橙色，不要动歌名和底部控件。”设计师先看原稿和唱片版，再看三个播放状态，最后决定是否应用。整个过程在一个窗口内完成。

| 查看内容 | 打开稿件 | 建议切换的 Region 或状态 |
| --- | --- | --- |
| 启动、从零创作、模型与工程设置 | [start.lloom](docs/pages/start.lloom) | Home、Settings |
| 页面和平台全景、流程、运行、历史 | [project.lloom](docs/pages/project.lloom) | Project、Preview、History |
| 选区、执行、提案、批注、手动编辑与异常恢复 | [design.lloom](docs/pages/design.lloom) | Design 的 Selected → Working → Review → States → Applied |
| 设计说明、图层约束与源码定位 | [constraints.lloom](docs/pages/constraints.lloom) | [Constraints 的标注与返回路径](docs/guides/interaction.md#设计说明与约束) |
| 事件、状态图和页面跳转 | [events.lloom](docs/pages/events.lloom) | [Events 的 Graph、Connect 与 Flow](docs/guides/interaction.md#事件与交互设计) |
| 紧凑桌面、授权、搜索、单文件 | [workspace.lloom](docs/pages/workspace.lloom) | Compact、Guard、Search、FileView |
| Codex 对话预览 | [codex-inline.lloom](docs/hosts/codex-inline.lloom) | [工程引用、会话试稿和临时组合](docs/guides/interaction.md#会话预览) |
| Codex 文件、会话与全局入口 | [codex-desktop.lloom](docs/hosts/codex-desktop.lloom) | [FileGallery、ThreadPanel、GlobalDesign](docs/guides/interaction.md#codex-桌面协作) |
| 会话面板 → 审阅 | [codex-review.lloom](docs/hosts/codex-review.lloom) | [提案、Git、历史与工作树](docs/guides/interaction.md#codex-视觉审阅) |
| 会话面板 → 验收 | [codex-acceptance.lloom](docs/hosts/codex-acceptance.lloom) | [核对快照、尺寸矩阵和流程预演](docs/guides/interaction.md#codex-验收与自动化) |
| Codex 打开的本地网页设想 | [codex-browser.lloom](docs/hosts/codex-browser.lloom) | [BrowserPreview 的 12 个状态](docs/guides/interaction.md#网页预览) |
| Codex 的插件目录、输入候选、图片附件、工具结果 | [codex.lloom](docs/hosts/codex.lloom) | Directory、DirectoryDescription、PreviewPrompt、CheckPrompt、Invocation、SkillCandidate、Conversation、Result、ResultData |
| VS Code 工程画布 | [vscode.lloom](docs/hosts/vscode.lloom) | Overview、Platform、Flow、Design、Layers、Config |
| VS Code 单文件画廊 | [vscode-gallery.lloom](docs/hosts/vscode-gallery.lloom) | GalleryPreview、SplitPreview |

[走查入口](docs/index.lloom)按场景分为八个 Region。打开工程请选择本目录，保留 docs 内部相对路径。

| Region | 走查路径 |
| --- | --- |
| Tour | 首页、工程全景、Agent 审阅、运行预览和紧凑桌面 |
| CodexTour | 单独核对对话卡片、文件查看器、会话面板和全局入口的插件内容 |
| Plugins | 查看宿主示例、VS Code 工程画布、单文件画廊与窄屏预览 |
| Navigation | 对照 Design 和 Wave 的按平台导航 |
| Inspector | 查看宿主、内容区和状态导航的关系 |
| Editing | 切换分组 → 对照原稿 → 检查封面图层 → 编辑实例 |
| Account | 查看个人模型 → 可选登录 → 官方与个人模型并列 |
| Browser | 强制登录 → 云端工程 → 选择模型 → 后台任务 → 审阅 → 同步 |

[Web 入口](docs/hosts/web.lloom)与桌面共用 Project、Design 和 Window。详细状态见[工作区说明](docs/guides/application.md)。

[theme.lloom](docs/shared/theme.lloom) 定义色板与品牌图形，[shell.lloom](docs/shared/shell.lloom) 提供窗口、输入框、任务进度和应用操作。[wave.lloom](docs/shared/wave.lloom) 封装示例，不注册为 Design 的产品页面。主窗口采用 macOS 外观示意，其他平台使用原生窗口控件。

### 宿主和插槽

[工程模型](../../docs/design-project.md)将页面和呈现空间分开。按页面对比同一功能的画板，按平台查看各空间里的页面。平台由产品划分，设备预设只提供几何和外观。紧凑桌面是主窗口的布局样例。

| 平台 | 界面空间 |
| --- | --- |
| 桌面端 | 主窗口 |
| 网页端 | 主页面 |
| Codex | 对话预览、文件查看器、会话面板、全局入口。宿主操作与插件内容按 [插槽说明](../../docs/wiki/codex-plugin-slots.md)分开，实际接入待验证。 |
| 宿主示例 | 插件目录、输入候选、图片附件、网页预览、工具结果 |
| 编辑器 | VS Code（全景、单文件） |

从 [index.lloom](docs/index.lloom) 的 Navigation.Design 查看多平台导航，Tour.Project_Platform 查看完整工作区，Tour.Settings_Platforms 查看配置。单个空间中的多个视口合成同一页画板。审阅、只读等行为在画板内切换状态。

在 Design 打开 `apps/design/`，选择「按平台」，使用「显示宿主」查看完整外框，切换「仅看内容」检查插件区域。直接渲染单个 Region 只显示局部内容。[插槽定义与交互](docs/guides/interaction.md#作为插件)

### 检查产品设计稿

在已构建的仓库根目录执行。入口按走查场景组织。CLI 按首个 Region 检查可达性，独立走查和独立画板可能提示“入口未引用”。

```sh
node apps/cli/cli.cjs check apps/design/docs/index.lloom
node apps/cli/cli.cjs render apps/design/docs/pages/design.lloom --target Design --state Review > /tmp/design-review.svg
node apps/cli/cli.cjs render apps/design/docs/hosts/codex.lloom --target Conversation --state Options > /tmp/design-options.svg
```

新状态在所属源文件中维护。跨宿主共用的交互先定义在桌面稿，再给空间受限或权限不同的宿主补稿。搭建窗口时遵循 [lloom 语言设计原则](../../docs/language-design.md)，应用功能留在宿主层。

## 浏览器编辑器操作

以下描述当前开发预览。统一设计稿中的账号、工作区布局和 Agent 状态用于后续实现。

画板旋转交互和 SVG 图像使用 [lloom UI](../../packages/ui/README.md)。

### 画布视窗与条件选择

打开[画布示例](index.html?document=variants)，在画布上方将 `theme` 切换为「夜色」，再将 `corners` 切换为「直角」。每个[条件注解](../../docs/annotations.md#条件注解)名称生成一个下拉框。切到手机后保留已有选择和同名状态。示例中的桌面和手机来自同一 `@page` 的两个普通 `@viewport` 版本。切换预览不会修改源码。

### 应用总览

默认打开 Wave 示例工程，也可用 `?example=trails` 打开山野行迹。应用工作区的导航栏和画布左右分列。项目名旁的下拉菜单同步切换导航树和画布的分组方式。 [目标工作区设计稿](docs/pages/project.lloom)

| 操作 | 结果 |
| --- | --- |
| 选择「按页面」或「按平台」 | 按页面查看各空间的版本，或按平台浏览画板。仅有一个空间的平台直接列出页面。 |
| 点击左侧页面或画板 | 选中对应画板。双击画板或点「设计」进入页面设计。 |
| 在属性栏选择平台与空间、视口或状态 | 查看页面的相应版本。切换空间和视口时优先保留同名状态。 |
| 点击「对照全部状态」或「图层」 | 对照同一画板的状态，或检查图层并进入编辑器。 |
| 点击「流程」或「运行」 | 查看当前平台的跳转，或选择平台与空间、起始页面和视口进行预览。 |
| 点击「新建页面」 | 在当前会话加入页面并下载新建的 .lloom 文件。 |
| 点击「打开工程…」或「编辑工程配置」 | 打开本地工程或修改当前配置。配置弹窗可应用或下载 JSON。 |

### 当前预览的画布尺寸

工程根目录的 `lloom.design.json` 在每个平台下定义空间。平台使用 `surface` 时，页面写 `@viewport("平台名")`。平台使用 `surfaces` 时，页面写 `@viewport("平台名/空间名")`。使用 `viewports` 时，在路径末尾加上 `/视口名`。每个视口使用局部坐标绘制。 [配置视口](../../docs/design-project.md#配置视口)

浏览器可直接打开 VS Code 的[工程画布稿](index.html?document=vscode)和[单文件画廊稿](index.html?document=vscode-gallery)。画廊样例取自 [panel.lloom](../../packages/ui/docs/panel.lloom)，在工程内保留[独立副本](docs/shared/panel.lloom)。

### 单文件视图

在[工作区稿](../../packages/ui/docs/editor.lloom)选择 `Editor`。这组 1200 × 736 的画面保留单文件查看、图层与对象编辑流程。

页面目录、项目入口和视窗版本的 `@page` / `@viewport` / `@entry` 写法见[注解与项目索引](../../docs/annotations.md)。

| 状态 | 界面 |
| --- | --- |
| `Overview` · 合成 | 侧栏依次显示 Region、当前状态和图层。右侧的按钮在合成和分层之间切换，侧栏并列提供对照和引用关系。 |
| `ObjectSelected` · 浏览对象 | 状态列表常驻。点击图层展开对象，选择对象时在原画布标出位置。 |
| `ContentOnly` · 仅发布面板 | 画布移除背景，图层列表同步标记隐藏的背景层。 |
| `PanelRight` · 面板靠右 | 从画布右上角的「···」选择「侧栏移至右侧」，再次打开菜单可移回左侧。 |
| `Extracted` · 抽出图层 | 在分层画布点击一层，抽出动画结束后直接编辑。画布和对象列表只显示这一层。 |
| `Layers` · 分层 | 管理图层顺序、名称和子 Region。 |
| `Tiles` · 状态对照 | 并列预览当前 Region 的所有状态。 |
| `TilesByView` · 视图对照 | 并列预览当前状态的合成、分层和各单层视图。 |
| `Edit` · 编辑 | 在抽出的图层中编辑 `checks`。按 Esc 或点击「返回分层」将修改后的图层放回原位。 |

打开设计稿后，可在侧栏切换 Region 和状态。[Design 设计稿入口](index.html?document=design)

也可以用 CLI 验证并导出默认画面。

```sh
node apps/cli/cli.cjs check apps/design/docs/index.lloom
node apps/cli/cli.cjs render apps/design/docs/index.lloom > lloom.svg
```

### 状态对照与图层检查

在 [工作区稿](../../packages/ui/docs/editor.lloom) 选择 `Review`。画面取自[山间漫步](../../examples/canvas-variants.lloom)的晨光、圆角版本。下面用桌面状态 ID 说明操作，手机对应的 ID 以 `Phone` 开头。

| 操作 | 目标画面 | 交互规则 |
| --- | --- | --- |
| 从 `DesktopStart` 点「状态对照」 | `DesktopStates` | 固定视窗和条件，按文档顺序并排展示全部状态。每张卡片标出图层数。灰色衬底仅用于辨认透明区域。 |
| 取消勾选「仅路线信息」 | `DesktopFiltered` | 只过滤卡片，不改变文档中的图层。至少保留一张，最后一项不可取消。 |
| 从对照或检查中切到手机 | `PhoneStates` | 回到新视窗全部状态的第一行，清空旧筛选和图层选择。保留仍可用的主题、圆角等条件。重复点当前视窗不重置。 |
| 点「仅路线信息」卡片 | `DesktopIsolated` | 放大画面，侧栏显示当前状态的图层。「底色」未包含，不可展开。缩略图按筛选结果排列，只剩一张时隐藏切换箭头。 |
| 展开「路线信息」，再按 ← | `DesktopIsolatedOpen` → `DesktopFullOpen` | 点缩略图或按左右键循环切换。按图层 ID 保留可用的展开项，刷新对象树、计数和选中缩略图。输入框内不拦截方向键。 |
| 按 Esc 或点「返回对照」 | `DesktopStates` | 恢复进入检查前的筛选、缩放、滚动位置和入口卡片焦点。切换缩略图不改变返回位置。 |
| 点「退出对照」 | `DesktopStart` | 回到当前视窗的单画面，优先保留进入对照前的状态 ID，不存在时使用视窗默认状态。 |

按视图对照仍用于查看合成、分层和单层。图层数量和「未包含」只说明状态的成员关系，无法判断颜色或像素是否一致。

## 来源

图层视图、引用图和对应样式来自 `longyi-0x0/frontend-components` 的 `e395ae93633551ca85ee8250a900e807e797892e`，原路径为 `components/fd-view/`。工具栏、表单和源码编辑界面来自 `longyi-0x0/obsidian` 的 `7253572c95b72a04f3c49dd38efc62106c67c2ca`，原路径为 `plugins/local-fd-view/`。经维护者授权按 MIT 发布。
