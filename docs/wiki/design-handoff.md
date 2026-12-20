# 设计说明与事件读取验证

2026-12-20 核对本地设计稿、Core、Design 和 MCP。

## 哪些信息会在交接时丢失

- 宿主边界。[补充意见卡片](../../apps/design/docs/codex/cards.lloom)在约束中标明输入框和发送动作属于宿主。
- 对象连续性。[交互审查](codex-interaction-review.md)曾复现组合方案写入后验收打开 A，取消返回后又能选择过期版本。现稿已修正。[InlinePreview](../../apps/design/docs/codex/inline.lloom) 区分了 `ConfirmMix → ResultMix` 和其他方案。
- 连续行为。画面里的滑块可能表示实际可滚动、只读位置提示或宿主自带控件。静态图无法区分。此次用滚动作为用户报告的场景，未定位到具体产品故障。

## 已验证的读取路径

用 [Core](../../packages/core/src/objects.cjs) 读取包含下列声明的两状态样例。CLI 检查通过。经 `writeDocument` 再读，Region 的 `description`、Region 和图层的 `annotations` 均保留。移除说明和布局注解后，两状态的 SVG 分别与原稿一致。

```lloom
/// 从队列查看曲目详情，返回时能接着浏览。
@layout("标题固定在顶部。")
@layout("播放栏固定在底部。")
region Queue (360, 640) {
  @layout("曲目列表独立纵向滚动。")
  @layout("滚动到底时末项完整可见。")
  layer Tracks { rect first (0, 52, 360, 48) }
  layer Info { rect back (8, 8, 40, 40) }
  default state List { Tracks }
  state Detail { Info }
  @setState("Detail")
  on click Tracks.first in List -> open
  @setState("List")
  on click Info.back in Detail -> close
}
```

这是验证元数据和事件的最小样例，两个矩形仅供绑定。没有绘制完整列表，也不会产生滚动。

2026-12-20 补测同一图层前的两条 `@layout`。经 `readDocument → writeDocument → readDocument` 后，两条记录及顺序均保留。空字符串、纯空白和包含多个句子的字符串也能往返。Core 不判断文字里有几项要求，非空和一条一个验收项的要求来自[书写约定](../annotations.md#约束注解)。字符串定界符要用英文双引号，中文弯引号会触发解析错误。

对[四条同名布局约束](../annotations.md#一条注解对应一个验收项)的示例执行 CLI 检查和 Core 读写往返，四条原文和顺序均保留。

[Gallery](../../packages/ui/src/gallery.ts#L485) 已展示说明。[Design 工程索引](../../apps/design/src/project-data.ts) 保留画板文档，当前画布没有相应的说明视图。[MCP inspect](../../apps/mcp/src/local-tools.ts#L153) 现在和 Core 一样返回 Region 的 `description`、Region 以及 layer、portal 的 `annotations`，保留重复和未知注解的原始次序。`sourceOffset` 仍可从 0 开始按 `nextOffset` 读取规范化源码。约束分类和展示继续由宿主解释，普通 `//` 注释仍需读取原文件。

## Design 工程中的状态与事件

[交互稿](../../apps/design/docs/lib/events.lloom) 已画出 Graph、Connect 和 Edit，使用固定播放器示例。[原型运行器](../../apps/design/src/prototype.mts) 会执行事件。尚未见针对任意画板自动生成连线的界面。

加入状态机图入口前，用 `indexProject` 收集 [Design 工程](../../apps/design/lloom.design.json) 的画板，对每个具名或默认视口的根 Region 按状态调用 [resolveEvents](../../packages/core/src/events.cjs)。24 张已索引画板共 29 个视口根，18 个声明状态，6 个有生效的跨状态切换，2 个有 Region 文档说明。仅统计当前条件选择下的根，不计内嵌组件。[组合稿](../../apps/design/docs/index.lloom#L118)的 `CodexTour` 报展开规模超限，CLI 单独检查同样复现，该组合文件没有 `@page` 声明。数字仅代表成功索引的结果。

- [Design](../../apps/design/docs/lib/design.lloom) 有 22 个状态，根 Region 只有对外输出，没有局部状态切换。
- [Events](../../apps/design/docs/lib/events.lloom) 有 50 个状态、178 条带切换动作的事件声明。按来源状态展开得到 454 条有效绑定，含 15 条指回自身。此次没有逐条做运行时命中测试。

## 约束注解与设计稿走查

2026-12-20，按[书写约定](../annotations.md#约束注解)核对仓库内两份样例。

- [播放队列](../../examples/10-constraints.lloom)在 320、360、440 三种宽度下通过 CLI 检查，已对照列表和详情。Core 写回后，说明及 Region、图层、状态和事件注解保持一致。通过本地 MCP 注册表读取 `Queue` 源码能取得六种约束，默认事件对象保留 `closeTrack` 的三条注解。原型运行器点击 Orbit 和返回队列可完成 `List → Detail → List`。滚动、焦点、动画和真实播放数据不在该原型的验证范围内。
- [约束面板稿](../../apps/design/docs/lib/constraints.lloom)独立展示右栏交互，没有注册新页面。渲染 8 个状态，运行器按坐标走查 14 次点击，覆盖标记、条目、源码定位和返回。内容使用固定示例。为 [Wave](../../apps/design/docs/lib/wave.lloom) 的 Player 增加说明和约束后，6 个状态的 SVG 与修改前逐一相同。两份文件 CLI 检查只报独立入口未引用的共享定义。

## 页面与状态的划分

按独立任务划分页面，同一任务里保留上下文的视图切换和操作阶段用状态。检查时同时看工程树和根状态列表，避免独立功能藏在状态里，也避免连续步骤重复占用页面入口。参见[设计示例](../../skills/lloom-design/references/design.md#页面与状态的边界)和[画板定位规则](../design-project.md#页面与呈现空间)。

## 技能与插件分发

本地按[任务与宿主](../skills.md)拆分技能。三个通用技能由主仓维护。Codex 同步工作流按目录镜像，保留插件自身的 `lloom-codex`。VS Code 构建复制通用技能并注册自己的 `lloom-vscode`。两个插件各含四个入口。[MCP guide](../../apps/mcp/src/guide.ts) 从 `lloom` 读取工程与组合，从 `lloom-design` 读取设计、编辑与验收，五个主题均打包参考全文。

2026-12-20 本地验证包括技能结构、两份插件构建、VSIX 包内容及 MCP 的参考全文测试。临时目录演练镜像步骤，三个目录与主仓逐文件一致，宿主技能保留。未验证远端工作流、客户端安装后的技能发现和自动选择。

## 仓库回归范围

2026-12-20 本地全量构建成功，91 项测试中 90 项通过。Core 和 MCP inspect 的定向测试、类型检查均通过，并覆盖说明、重复及未知注解和 `sourceOffset` 分段读取。[仓库绘制测试](../../test/repository-drawings.test.cjs)在 [GalleryPreview](../../apps/design/docs/vscode/file.lloom) 的内嵌 SVG 处失败，当前绘制路径需要 SVG 兼容渲染器。用修改前的仓库快照复现了这一错误和上文的 `CodexTour` 展开限制。按同一绘制测试的方法单独检查本次变更的四个设计文件，覆盖默认及具名状态、原宽及加宽 80 的 120 种组合，全部通过。

## 早期独立状态机图验证

早期稿把状态机图单列为工程画板。Wave 示例区分页面局部转换、组件输出和跨页事件。下列结果记录当时的验证范围。

本次检查在加入入口后索引到 25 张画板，确认全景、画布到状态机图及返回画布的三条工程流程。五份页面和共享组件稿通过 CLI 检查。组合稿仍有前述 CodexTour 超限，在未修改的 HEAD 快照复现。仅在临时副本排除该 Region 后，组合稿检查通过。StateMachine、Events.Graph 与 Editing.Machine 渲染至同宽 PNG 后逐字节一致。以上覆盖设计稿及工程索引，未验证应用运行时的自动推导和编辑。

提交前复核了 13 份设计稿和排除 CodexTour 的临时组合稿，共渲染 1,262 组 SVG，覆盖默认与具名状态、原宽与加宽 80。原型运行器按坐标验证了三条页面跳转和 12 次状态切换，覆盖播放节点预览、队列画布及流程视图往返。

## 组件约束迁移

[全局约定](../../apps/design/docs/README.md)汇总跨页面规则和走查入口。局部验收要求移入 13 份设计稿的 Region、图层、状态和事件声明。原有交互说明记录的 50 状态回放属于增加状态机图入口前的版本，当时已确认常驻热点下仍能触发 pause、play 和 openQueue。

迁移后 13 份稿件逐一通过 CLI 检查，仅有入口未引用警告。用迁移前后的同一版本设计分别编译默认及具名状态，按原宽和加宽 80 比较，1,158 组绘制结果完全一致。此项验证只检查画面，约束的执行仍需宿主验收。

## 页面画布内的俯瞰、3D 与状态机

[PageCanvas](../../apps/design/docs/desktop/design.lloom)把三种观察方式和对象交互放在同一张工程画板。页面预览状态驱动俯瞰与 3D 的可见层，状态机用俯瞰缩略图展示全部状态，通过事件连线表现局部转换。跨页跳转仍由工程流程管理。[走查路径](../../apps/design/docs/README.md#跨视图走查)

工程索引包含 23 张画板。原型按坐标验证 30 次点击，覆盖全景与画布往返、三种播放状态的俯瞰和 3D 切换、状态机节点与组件输出、绑定编辑、普通图层与任务返回。3D 使用固定的图层投影，真实旋转、选区联动和按源码自动生成仍需宿主实现。

俯瞰与 3D 复用从 Codex 全局画布提取的[状态刻度组件](../../apps/design/docs/lib/shell.lloom)，沿用其尺寸、悬停标签、点击区和选中标记。每个具名状态对应一条刻度，播放队列用单条刻度表示普通图层。另按坐标验证了三种播放状态在两个视图中的六次刻度切换。

桌面、Web 和 Codex 全局入口引用同一份页面工作区和工程全景。封面检查合并到共享工作区，Codex 保留自己的工程树、工程切换和会话交接，Web 保留云端任务入口。以 Wave 播放页在三个宿主的设计原型中验证封面放大和返回、3D、状态机、逐状态俯瞰、绑定编辑、流程与全景往返。Codex 的任务入口验证到宿主事件，实际会话接入仍待实现。[宿主分工](../../apps/design/docs/README.md#宿主与插件)

### Codex 全局工作区实现验证

改动位于 [Codex 插件仓库](https://github.com/longyi-0x0/lloom-codex)的本地工作树。全局入口从已授权的工程读取全景和画布数据。俯瞰、可旋转的 3D 和只读状态机共用预览状态与有效选区。状态机和插件运行器共用 `@setState` 动作解析，组件输出单独显示。Wave 播放控件作为组件发出 `press`，页面在播放和暂停之间切换，缓冲中可直接预览。[Wave 样例](../../examples/wave/application.lloom) · [首期计划](../plan/design-implementation.md#首期实施与验收)

在 1100 × 720 的 Chromium 宿主夹具中加载 Wave 的 11 张画板，走查全景、3D 旋转和层距、三个播放状态、组件输出、队列普通图层、视口隔离和页面返回。运行器在播放控件坐标解析到两条局部边。草稿夹具验证过期修订和宿主拒绝时的反馈，以及成功时的页面、视口、状态、修订和选区路径。走查前后 Wave 源文件一致。插件构建、受影响设计状态渲染和 26 项定向测试通过。

桌面自动化无法访问 Codex 应用。真机待核对插件入口、工程授权和当前草稿路由。安装构建后的插件，从全局入口打开 Wave，再用两个会话验证草稿仅进入活动会话。保留宿主当前草稿，由用户决定是否发送。

视觉回归按 1100 × 720 对照全景、俯瞰、暂停的 3D 和状态机。全景按页面并排展示各空间，俯瞰画板约为 261 × 522，图层树位于画布左侧，状态与事件分别在右栏展示。3D 投影使用实际图层，工程右栏使用可操作的工程摘要。另在 700 像素宽的夹具验证画布无整页横向溢出，并复查双击开画板、页面流程与选区草稿。Codex Desktop 真机的视口和字体表现待核对。

### Design Web 与 VS Code 实现

2026-12-20 按[页面画布设计稿](../../apps/design/docs/lib/events.lloom)将工程画布接入 `apps/design`。左侧状态刻度、图层树和右侧选区属性随页面和预览状态更新。3D 视图按实际绘制层生成深度投影。状态机按 Core 的有效事件与运行器的状态动作规则生成节点和转换，组件图按实例路径定位，并展示父级接收。事件检查显示声明文本，页面输出显示匹配的工程流程目标。

在 1440 × 900 浏览器中对照俯瞰、暂停的 3D 和状态机。Wave 播放页以 360 × 720 显示，放大封面并返回后恢复同一画板尺寸和位置。实测方向键切换预览状态、3D 旋转与层距、事件声明、组件输出、普通图层与返回全景。640 像素宽度检查未出现整页横向溢出。在 VS Code 扩展开发宿主打开 Wave 工程，走通全景、状态机、暂停俯瞰、3D 与返回全景。

### Codex 页面评论

2026-12-20 在 [Codex 插件工作树](https://github.com/longyi-0x0/lloom-codex)按 [ReviewBoard](../../apps/design/docs/codex/project.lloom)接入页面评论。评论按工程、页面、视口、状态及源码修订存于当前插件实例。框选以页面逻辑像素记录位置，确认后显示编号，原来编号可再次打开编辑。附件包含编号整页 PNG、逐条标注 PNG、评论与页面定位 JSON。

1100 × 720 Chromium 夹具对照编辑稿，并验证真实拖动、标注、保存、回编、退出后恢复和 ZIP 下载。抽查 JSON 中的矩形为 `25, 115, 310, 317`，对应 360 × 720 画板。640 像素宽度无整页横向溢出。真实 Codex Desktop 中的下载、草稿路由与授权待实测。

## 五端工程浏览

[设计稿](../../apps/design/docs/index.lloom)的 Tour 从播放页开始，原桌面任务走查在 Tasks。将页面选择和播放预览下沉到 [studio.lloom](../../apps/design/docs/lib/studio.lloom)，让移动端可以单独布置入口和返回动作。Web 与桌面分别组合云端和本地操作。完整的 Codex 会话和全局入口同时嵌入走查稿会超过展开上限，因此对照稿只嵌入 CodexBrowse。涉及最近工程、切换工程的操作使用 GlobalDesign。

CLI 已检查各文件并渲染五端浏览区、主窗口全景和播放状态。[原型回归](../../test/design-prototype.test.cjs)覆盖宽屏全景选页、列表返回播放页、各宿主动作和手机分屏导航。检查中的独立入口提示以及嵌入式工作区在左侧裁去 220 像素的提示仍保留。宿主授权、真实文件和云端操作未在这次改稿中验证。

## 封面试稿验证

[Proof](../../apps/design/docs/lib/proof.lloom)统一四个宽屏入口的编辑和对照。移动端复用偏移报告与截图样例，Codex 会话复用选框、尺寸字段和偏差细节。全局试稿修改三个状态，会话方案仅替换播放中。验收的 16 px 来自样例 Y 124 → 140，不能用于判断真实实现是否通过。

使用 Design 的 createPrototype 和 SVG 渲染器在浏览器点击检查过编辑、撤销、对照、放大和返回路径。按对象 ID 触发不会发现热点几何错位。顶栏文字的 end(210) 是基线点，宽 108 的命中矩形使用 end(156) 才能居中。[回归测试](../../test/design-prototype.test.cjs)对四个宽屏入口按文字坐标触发宿主动作，包含 Codex 的缩放。尚未验证实际写回、截图采集或各宿主原生控件。

## 条件选择与可见范围

2026-12-21 在本地 [Core 绑定](../../packages/core/src/document.cjs)、[Design 工程索引](../../apps/design/src/project-data.ts) 与浏览器核对。一次读取的条件列表覆盖入口及导入。两个页面共用一个源文件，只有一个页面的隐藏层引用条件 Token 时，两页仍返回同一列表。工程预览按名称共享显式选择，按入口路径去重，文件数无法推导出当前状态的可见影响。见[条件注解](../annotations.md#条件注解)及[多入口回归](../../test/design-project.test.cjs)。

[Wave](../../examples/wave/application.lloom) 在全景切换 cover 后，发现、专辑与播放页同步变色。进入设计并运行到专辑仍保留选择，恢复默认后留在原页面。[桌面走查](../../apps/design/docs/index.lloom) 选择 desktop 时切换窗口控件，Web 状态渲染结果相同。窗口按钮为宿主示意，未验证原生窗口行为。

## 五端工程树与页面归并

2026-12-20 核对 [Design 配置](../../apps/design/lloom.design.json)和[页面分工](../../apps/design/docs/README.md#页面与空间)。按产品宿主保留五个平台，按用户任务归并为九条页面路径，共十七张画板。宿主清单等示例只用于内容走查，搜索和授权保留在任务样例里。

[共用导航](../../apps/design/docs/lib/navigation.lloom)将标题、分组、行和菜单拆开。完整交互树按需组合，静态窗口只引用可见分支，避免多次嵌套整棵状态树导致 Core 展开超限。桌面、VS Code 和 Codex 的平台分组渲染对照确认行位置一致。原型回归覆盖分组切换、选择菜单栏弹窗、播放页与队列往返。

29 份设计稿通过 CLI 检查。VS Code 单文件分层示意改用路径和水平文字后，早期 GalleryPreview 内嵌 SVG 导出问题已消除。Design 工程、原型和仓库绘制共 15 项测试通过。验证范围限于设计稿与原型，未在各真实宿主中验收。

## 工作区顶部导航

2026-12-20 移除全景、设计、流程的常驻标签，页面分组统一放在左侧。全景双击画板或聚焦后按回车进入设计，运行旁的「查看流程」打开流程，两者通过「‹ 全景」返回。设计原型用单击播放页模拟打开。Web 示例在 Chromium 1440 和 640 像素宽度走查上述路径，窄屏操作区换行。构建、类型检查和 15 项测试通过，VS Code 仅核对设计渲染。

## 两端登录入口

桌面登录最初只作为 Web 稿的状态出现，工程索引无法将它列在桌面端。现在两端分别声明 `开始/登录`，共用 [LoginForm](../../apps/design/docs/lib/login.lloom)。2026-12-20 用 indexProject 核对桌面首页和 Web 登录为各自入口，索引无诊断。原型验证桌面首页进入登录、两端发送链接后等待、桌面跳过返回首页。验证成功由手动流程模拟，未接入认证服务。

## Codex 对话卡片

2026-12-20 重新走查 [InlinePreview](../../apps/design/docs/codex/inline.lloom)。Codex 保留对话预览、文件查看器和全局入口。会话移除独立画布，默认展示[选案卡片](../../apps/design/docs/codex/cards.lloom)。每个决定留在 712 × 404 的回复内，只有放大图片使用 808 × 676 的全屏浮层。

Design 原型按坐标验证四种方案。选择和放大都不会发出写入事件。重新选择、取消、补充意见后返回、写入、验收与完成后回看均核对方案身份。A 展示预设的 16 px 偏差，其余方案先等待采集，再模拟收到匹配结果。输入由宿主提供。卡片使用固定数据和原型状态，没有实际调用模型、写入文件或采集截图。客户端是否支持等待用户回答的自定义卡片需另行实测，见[能力边界](codex-plugin-slots.md#对话卡片与等待回答)。
