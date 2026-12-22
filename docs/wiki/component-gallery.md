# 组件画廊与实现对照现状

2026-12-22 在主仓 `2c89283` 核对。以下区分设计稿、已实现的入口和一次本地实测。

## 两种目录

[Design 工程索引](../../apps/design/src/project-data.ts)从当前工程读取文档，以 `@page` 建立画板。[工程视图](../../apps/design/src/project-view.ts)按页面或平台分组，支持流程和画板状态对照。[Codex 全局画廊设计稿](../../apps/design/docs/codex/gallery.lloom#L35)另有明确要求，列出工程内所有非页面组件，按 `@gallery` 分组，缺省归入未分组。这是该宿主的设计要求。

[Gallery Web](../../apps/design/gallery/README.md)可独立选择目录、重扫和导出单文件 HTML。[扫描入口](../../apps/design/src/gallery/project.js)按文件查找最近的工程配置来提供尺寸。[scanProject](../../packages/ui/src/gallery-catalog.ts)只收录带 `@gallery` 的 Region，允许同时声明 `@page`。现有 [gallery.view](../ui/slots.md) 在无状态或单状态详情可注册实现视图。基础应用没有注册实现运行器。

对 `git ls-files 'apps/design/**/*.lloom' apps/design/lloom.design.json` 的受控文件，以 `apps/design` 为根，用 Core 的 `readSourceRegions` 统计声明，再用 `scanDesignProject` 读取同一批文件。34 份稿件共 185 条 Region 声明。Gallery 返回 68 项，诊断为空。

| 声明 | 数量 | 按全局画廊设计稿收录 | Gallery Web 实际收录 |
| --- | ---: | --- | --- |
| 同时有 `@page` 和 `@gallery` | 32 | 否 | 是 |
| 仅有 `@gallery`，无 `@page` | 36 | 是 | 是 |
| 两者都没有 | 117 | 是 | 否 |

这些数量描述声明，不能直接当作需实现的组件数。比如 [桌面 Search](../../apps/design/docs/desktop/workspace.lloom) 和 [Wave Search](../../apps/design/docs/lib/wave.lloom) 同名且均有画廊标记。Wave 和 [发布面板](../../apps/design/docs/lib/panel.lloom) 还包含演示内容。仅按名称匹配会混淆来源。

## GalleryCard 运行实测

使用本机 Headless Chrome 159，视口 1200 × 760，DPR 1。CLI 检查 [gallery.lloom](../../packages/ui/docs/gallery.lloom) 无诊断。用以下命令生成设计图，在同一浏览器以原尺寸加载 SVG。

```sh
node apps/cli/cli.cjs render packages/ui/docs/gallery.lloom --target GalleryView --state Overview --viewport design > overview.svg
node apps/cli/cli.cjs outline packages/ui/docs/gallery.lloom --target ControlsRow.Content.card7
```

按 `panel.lloom`、`gallery.lloom` 顺序传给 [scanProject](../../packages/ui/README.md#组件画廊)，得到 9 项。加载 UI 包构建的 `ui.css` 和 `gallery.css`，在无外边距的 1200 × 760 容器调用 `mountGallery(container).update(catalog)`。用卡片链接的 `file=panel.lloom&region=Button` 识别目标。这里验证的是画廊卡片，按钮本身是 SVG 预览。

- [设计](../../packages/ui/docs/gallery.lloom#L437)中 `ControlsRow.Content.card7` 和按钮图形 `action` 是同层的两个实例。卡片在整张画板的外框为 (312, 543, 272, 184)。单独渲染 `GalleryCard` 会缺少按钮图形。
- 原始目录先列徽标再列按钮。按钮卡片实测 (604, 543, 272, 184)。仅在测试输入里交换这两项，外框与设计一致。前一次位置差异与目录顺序有关，不能由此判定网格间距有误。
- 对齐顺序后，[设计的缩略图底色和圆角](../../packages/ui/docs/gallery.lloom#L455)为 `#ddeaf7`、11，[实际样式](../../packages/ui/src/gallery.css#L120)为 `#e4dfff`、10px。点击[实际卡片](../../packages/ui/src/gallery.ts#L334)进入“按钮”详情，显示 Primary 和 Secondary。未验证按钮本身的业务交互、其他尺寸或完整应用。

![相同目录顺序下的按钮卡片对照](gallery-card.png)

## 网页端多空间索引验证

同日用 [indexProject](../../apps/design/src/project-data.ts) 做内存测试。网页端原空间命名为“工作台”，同步替换三处 `@viewport` 并给四条流程两端补齐空间名。第二个空间“画廊”使用 1200 × 760。把 [Gallery 应用入口稿](../../apps/design/docs/web/gallery.lloom) 绑定为该空间的 `工作区/画廊` 入口，由空间提供尺寸，加入从工作台全景打开画廊的手动流程。

索引无诊断。工作台保留登录、全景和画布三张 1440 × 900 画板，画廊画板保留 29 个状态，网页端解析出五条流程。测试把 UI 的 gallery 和 panel 两个模块作为虚拟相对导入放入工程文件集。当前索引只解析工程内的相对导入，直接移动入口文件会丢失外部依赖。这次测试只覆盖索引和跳转端点，未改磁盘上的工程配置，也未验证浏览器路由或运行时交接。

## 实现引用与插槽输入

代码核对确认，Core 只解析和保存[普通注解](../syntax/region.md#注解)。基础 Gallery 在目录里保留 Region 和 State 的注解，按 [Gallery 协议](../gallery/protocol.md)校验画廊收录。此前的实现路径和框架参数仅出现在约定、示例和测试中，没有产品运行器读取它们。移除专用约定不会改变通用注解的往返行为。

2026-12-22 用 [Profiles](../../examples/11-slots.lloom) 在内存中改变第一张名片的 Actions 填充。省略时调用处没有该项，显示默认“关注”。显式 `Actions {}` 保存为 `{ elements: [] }`，不显示默认内容。传入 `Actions: Action { label: "分享" }` 时保存具名 Region 和参数，显示“分享”。三次第二张卡片都显示“查看作品”，第一张的事件目标都是 `Main.first.Content.avatar`。对 400、480 两种宽度，Core 写回重读前后的 SVG 逐一相同。

插槽声明在 [Region.slots](../../packages/core/src/types.ts)，实际填充在调用处的 `Element.fills`。单看 [GalleryComponent](../../packages/ui/src/gallery-catalog.ts) 的状态和注解拿不到完整的实例输入。以上验证只覆盖设计侧，未挂载框架组件。

## 同稿双实现按钮走查

2026-12-22 使用[按钮稿](../../conformance/gallery/button/input.lloom.txt)和两份临时实现，在本机 Chrome 中用 Playwright 操作。实验在独立目录安装 React 与 React DOM 18.3.1、Vue 3.5.13。两份实现均指向同一份设计工程，把样例文件保存为 `input.lloom`。CLI 检查无诊断，两个状态在 Core 写回前后渲染结果一致。

实验脚本按指定入口打包两套实现，分别读取文案、状态参数和事件回调映射。React 的 Button 使用 children、disabled 和 onPress，Vue 的 Action 使用 caption、enabled 和 activate 事件。两者都渲染原生按钮。没有从稿件读取模块路径或框架参数。

| 场景 | React | Vue |
| --- | --- | --- |
| Default 各点击一次 | 提交 1 次 | 提交 1 次 |
| Disabled 各在按钮中心按下并释放鼠标 | 禁用，提交 0 次 | 禁用，提交 0 次 |
| 只删掉 Vue 的 Disabled 映射 | 保留禁用按钮 | 缺少映射，未挂载该状态 |
| 只把 Vue 的 Disabled 映射改为 enabled 为 true | 保持禁用 | 错误地可用，点击提交 1 次 |

![设计与两个实现。按钮右边为点击后的提交次数](gallery-button.png)

四个正常映射的按钮均为 120 × 40，显示“确定”。实验支持将框架参数与事件接线留在实现项目。状态映射只能构造输入，不能代替观察真实行为。本次仅实测指定文件、命名导出、参数、状态、回调和故障隔离。未测试 npm 包发现、自动匹配、跨框架插槽或像素级通过标准。实验脚本没有接入正式 Gallery、CLI 或 MCP。

## 跨包设计地址验证

2026-12-22 在 `apps/design` 下用 Node.js v25.6.1 验证已连接的工作区依赖。[UI 包](../../packages/ui/package.json)把 `./gallery.lloom` 公开映射到 `./docs/gallery.lloom`，发布文件列表含 `docs/*.lloom`。以下命令只读设计文件。

```sh
cd apps/design
node --input-type=module -e '
  import { readFileSync } from "node:fs"
  const ref = "@lonyi/lloom-ui/gallery.lloom#GalleryCard"
  const [file, id] = ref.split("#")
  const url = new URL(import.meta.resolve(file))
  console.log(url.pathname)
  console.log(readFileSync(url, "utf8").split("\n").find(line => line.startsWith("region " + id + " ")))
  try { import.meta.resolve(ref) } catch (error) { console.log(error.code) }
'
```

文件部分解析到 `packages/ui/docs/gallery.lloom`，读到 `region GalleryCard (272, 184) {`。传入整个引用时返回 `ERR_PACKAGE_PATH_NOT_EXPORTED`。因此需要由宿主分开处理包子路径与 Region ID。这里用字符串查找仅确认样本存在，未验证通用 Region 解析、发布包安装或浏览器加载。

同日核对 [Node.js 子路径导出](https://nodejs.org/api/packages.html#subpath-patterns) 与 [npm 发布文件规则](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#files)。前者决定包消费者能用哪个公开地址，后者决定实际分发哪些文件。工作区内解析成功不能证明发布物包含所有导入和资源。

## 组件 Preview

以 [按钮、Input、Switch 和 Modal](../../conformance/preview/controls.lloom)及 [GalleryCard](../../conformance/preview/gallery/gallery.lloom.tsx)作为 [Preview 回归样例](../../test/preview.test.cjs)。CLI 和 MCP 共用 [运行器](../../packages/preview-runner/src/index.cjs)。`list`、`inspect` 的静态索引不会加载实现模块。运行时按目标和状态隔离 Chromium 上下文，证据页用现有 Gallery 导航和 [验收视图稿](../../packages/preview-runner/docs/gallery.lloom)。命令和报告字段见[逐组件验收](../gallery/preview.md)。

- 同一份按钮设计在 React 和 Vue 中均能观察到默认态一次提交、禁用态零次提交。断开提交监听后，禁用态的负向断言失去正向证据，约束显示未验证。
- Modal 的独立外框为 120 × 40，展开时取景为 120 × 108。浮层下移 4 px 后，报告记录像素差异和超出取景范围。
- GalleryCard 在对齐目录顺序后，设计与实现的外框均为 `[312, 543, 272, 184]`。按实际链接定位并点击按钮卡片，局部外观仍由差异图单独报告。
- [Design 的独立画廊入口](../../apps/design/gallery/index.html)和[离线导出](../../apps/design/gallery/export.mjs)共用目录扫描代码。证据页支持切换目标、并排、叠加和差异。
- 已支持从原始 Preview 模块解析跨包公开子路径，包括仅 `import` 可见的入口。运行方显式选择实例或挂载真实父级。框架插槽自动构造仍在[后续计划](../plan/component-fidelity.md)中。

[Web 产品稿](../../apps/design/lloom.design.json)已使用具名「工作台／画廊」空间。Chromium 走查了深链和浏览器返回，以及从 Wave 已选画板打开画廊后恢复选择、焦点和 43% 缩放。可从组件总览进入验收页，按目标查看状态映射数和缺失项。

`preview pack` 生成可随实现包发布的静态索引和浏览器产物。测试将分开的设计包与实现包打包，安装到空项目，再从公开设计地址运行已安装的 Modal，完整采集 120 × 108 的展开画面。另用[名片插槽](../../conformance/preview-slots/cards.lloom)验证真实父级的默认、空、内联和具名内容。

离线报告打开组件时直接按状态并排展示两边，单状态可切换叠加和差异。旧版显式 Web 目标的浏览器采集在同一页面的左右画框完成，从同一次截图取出设计和实现证据。

### 各仓库独立运行与故障隔离

[公共索引](../../packages/preview/src/index.ts)负责设计目录与覆盖范围。TypeScript 源码发现和浏览器包校验位于 [Web 适配层](../../packages/preview-web/src/web-index.ts)。[本地服务](../../packages/preview-web/src/dev.cjs)按当前仓库启动。React 和 Vue 分开打开，逐状态挂载各自的真实按钮。两边独立点击时都观察到 `submit × 1`，禁用态不可用。切到设计稿或源码时 iframe 被移除。React 开关可由 `play` 进入开启态，再手动切回，准备操作没有计入手动事件。实时状态准备使用 DOM 模拟操作，严格 Web 验收通过 Chromium 采集。离线报告只读已生成的图片和断言。

[Swift 样例](../../conformance/preview/swift/preview.sh)从 [v1 交换文件](../gallery/preview.md#跨语言交换-v1)读取同一按钮设计。macOS 原生窗口两行分别显示设计图和 120 × 40 的 NSButton。通过 AppKit 的 `performClick` 观测到默认态一次提交、禁用态零次，未使用 Chromium。调整禁用底色后，严格像素差异分别为 7.52% 和 7.42%，仍待复核。原生样例验证了按钮和文件交换，未验证其他操作系统、浮层或设备输入。参考图在验收侧重新渲染，需固定字体环境。

[回归测试](../../test/preview.test.cjs)覆盖未返回的状态、重复证据、尺寸变化造成的过期输入、无效 PNG 和重复提交。CLI 与 MCP 均可导出设计输入，导入外部结果时不执行实现代码。

在按钮样例的临时副本中，仅将 Vue 的 `Action` 改为一次点击发出两次 `activate`，用 `compare` 重跑。四张实现截图各自与改动前逐字节相同。只有 Vue 默认态的行为断言失败，预期提交 1 次，实测 2 次。React 默认态仍提交 1 次，两个禁用态均为 0 次。仅凭截图无法发现这次错误。

## Preview 工程与 Runner v1

2026-12-22 在 macOS 上走查了 [React](../../conformance/preview/react/lloom.package.json)、[Vue](../../conformance/preview/vue/lloom.package.json) 和 [AppKit](../../conformance/preview/swift/lloom.package.json) 三个独立实现工程。原 apps/gallery-web 的设计浏览和导出入口已迁入 [Design](../../apps/design/gallery/README.md)。[通用快照画廊](../../packages/preview-runner/docs/gallery.lloom) 由 CLI 启动，按需采集真实组件的 PNG。离线画廊只读图片。实时页面或原生窗口由实现工程按能力打开。

[工程清单与通信协议](../gallery/runner.md)按设计根解析地址，Host 通过 resvg 为不同平台生成一致的参考图。三个工程的 `controls.lloom#Button` 在同一状态的 inputId 一致。以设计范围为分母，缺失实现、状态缺失、运行错误和输入过期均可单独识别。AI 可通过 [CLI 或 MCP](../gallery/preview.md) 获取实现图和对照图。截图只反映画面，行为验收另行执行 verify。

| 实现 | 默认态严格像素差异 | 禁用态严格像素差异 | 默认态 / 禁用态提交次数 |
| --- | ---: | ---: | ---: |
| React TSX | 7.65% | 99.06% | 1 / 0 |
| Vue 单文件组件 | 7.65% | 99.06% | 1 / 0 |
| Swift AppKit | 7.52% | 7.42% | 1 / 0 |

本次按钮行为验证通过，三端严格像素比较均待复核。Web 禁用态共 4,800 个像素，其中 4,755 个有差异，4,411 个只差一个色阶。参考与浏览器背景分别为 `#b0a6f7` 和 `#b0a5f7`。保留零容差并在报告中记录单色阶差异数。该结果仅适用于本次字体和渲染环境。

从打包产物在独立目录安装后，用 CLI 渲染三端按钮，禁用态 PNG 均为 120 × 40。在断网的 Chromium 中打开三个单文件画廊，默认态和禁用态的设计图与实现图均正常显示。在线画廊走查了重新采集、状态切换、叠加、差异以及打开 React 实时页面后点击提交。原生验证范围限于 macOS 按钮。回归用例见[工程接入](../../test/preview-package.test.cjs)与[命令和 MCP](../../test/preview-commands.test.cjs)。
