# 设计说明与事件读取验证

2026-12-20 核对本地设计稿、Core、Design 和 MCP。

## 哪些信息会在交接时丢失

- 宿主边界。[会话面板](../../apps/design/docs/hosts/codex-desktop.lloom)原先用普通注释描述输入框归属和视图切换。现在由 ThreadPanel 的文档说明与约束分别记录，读取 Region 即可获得。
- 对象连续性。[交互审查](codex-interaction-review.md)曾复现组合方案写入后验收打开 A，取消返回后又能选择过期版本。现稿已修正。[ThreadPanel](../../apps/design/docs/hosts/codex-desktop.lloom) 区分了 `ReviewMix → VerifyMix` 和其他方案。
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

[交互稿](../../apps/design/docs/pages/events.lloom) 已画出 Graph、Connect 和 Edit，使用固定播放器示例。[原型运行器](../../apps/design/src/prototype.mts) 会执行事件。尚未见针对任意画板自动生成连线的界面。

加入状态机图入口前，用 `indexProject` 收集 [Design 工程](../../apps/design/lloom.design.json) 的画板，对每个具名或默认视口的根 Region 按状态调用 [resolveEvents](../../packages/core/src/events.cjs)。24 张已索引画板共 29 个视口根，18 个声明状态，6 个有生效的跨状态切换，2 个有 Region 文档说明。仅统计当前条件选择下的根，不计内嵌组件。[组合稿](../../apps/design/docs/index.lloom#L118)的 `CodexTour` 报展开规模超限，CLI 单独检查同样复现，该组合文件没有 `@page` 声明。数字仅代表成功索引的结果。

- [Design](../../apps/design/docs/pages/design.lloom) 有 22 个状态，根 Region 只有对外输出，没有局部状态切换。
- [Events](../../apps/design/docs/pages/events.lloom) 有 50 个状态、178 条带切换动作的事件声明。按来源状态展开得到 454 条有效绑定，含 15 条指回自身。此次没有逐条做运行时命中测试。

## 约束注解与设计稿走查

2026-12-20，按[书写约定](../annotations.md#约束注解)核对仓库内两份样例。

- [播放队列](../../examples/10-constraints.lloom)在 320、360、440 三种宽度下通过 CLI 检查，已对照列表和详情。Core 写回后，说明及 Region、图层、状态和事件注解保持一致。通过本地 MCP 注册表读取 `Queue` 源码能取得六种约束，默认事件对象保留 `closeTrack` 的三条注解。原型运行器点击 Orbit 和返回队列可完成 `List → Detail → List`。滚动、焦点、动画和真实播放数据不在该原型的验证范围内。
- [约束面板稿](../../apps/design/docs/pages/constraints.lloom)独立展示右栏交互，没有注册新页面。渲染 8 个状态，运行器按坐标走查 14 次点击，覆盖标记、条目、源码定位和返回。内容使用固定示例。为 [Wave](../../apps/design/docs/shared/wave.lloom) 的 Player 增加说明和约束后，6 个状态的 SVG 与修改前逐一相同。两份文件 CLI 检查只报独立入口未引用的共享定义。

## 技能与插件分发

本地按[任务与宿主](../skills.md)拆分技能。三个通用技能由主仓维护。Codex 同步工作流按目录镜像，保留插件自身的 `lloom-codex`。VS Code 构建复制通用技能并注册自己的 `lloom-vscode`。两个插件各含四个入口。[MCP guide](../../apps/mcp/src/guide.ts) 从 `lloom` 读取工程与组合，从 `lloom-design` 读取设计、编辑与验收，五个主题均打包参考全文。

2026-12-20 本地验证包括技能结构、两份插件构建、VSIX 包内容及 MCP 的参考全文测试。临时目录演练镜像步骤，三个目录与主仓逐文件一致，宿主技能保留。未验证远端工作流、客户端安装后的技能发现和自动选择。

## 仓库回归范围

2026-12-20 本地全量构建成功，91 项测试中 90 项通过。Core 和 MCP inspect 的定向测试、类型检查均通过，并覆盖说明、重复及未知注解和 `sourceOffset` 分段读取。[仓库绘制测试](../../test/repository-drawings.test.cjs)在 [GalleryPreview](../../apps/design/docs/hosts/vscode-gallery.lloom) 的内嵌 SVG 处失败，当前绘制路径需要 SVG 兼容渲染器。用修改前的仓库快照复现了这一错误和上文的 `CodexTour` 展开限制。按同一绘制测试的方法单独检查本次变更的四个设计文件，覆盖默认及具名状态、原宽及加宽 80 的 120 种组合，全部通过。

## 页面状态机图设计稿验证

[工作区设计稿](../../apps/design/docs/pages/events.lloom)把状态机图与画布并列。Wave 的固定示例区分页面局部转换、组件输出和跨页事件，避免把输出误画成状态。见[走查表](../../apps/design/docs/README.md#跨视图走查)。

本次检查在加入入口后索引到 25 张画板，确认全景、画布到状态机图及返回画布的三条工程流程。五份页面和共享组件稿通过 CLI 检查。组合稿仍有前述 CodexTour 超限，在未修改的 HEAD 快照复现。仅在临时副本排除该 Region 后，组合稿检查通过。StateMachine、Events.Graph 与 Editing.Machine 渲染至同宽 PNG 后逐字节一致。以上覆盖设计稿及工程索引，未验证应用运行时的自动推导和编辑。

提交前复核了 13 份设计稿和排除 CodexTour 的临时组合稿，共渲染 1,262 组 SVG，覆盖默认与具名状态、原宽与加宽 80。原型运行器按坐标验证了三条页面跳转和 12 次状态切换，覆盖播放节点预览、队列画布及流程视图往返。

## 组件约束迁移

[全局约定](../../apps/design/docs/README.md)汇总跨页面规则和走查入口。局部验收要求移入 13 份设计稿的 Region、图层、状态和事件声明。原有交互说明记录的 50 状态回放属于增加状态机图入口前的版本，当时已确认常驻热点下仍能触发 pause、play 和 openQueue。

迁移后 13 份稿件逐一通过 CLI 检查，仅有入口未引用警告。用迁移前后的同一版本设计分别编译默认及具名状态，按原宽和加宽 80 比较，1,158 组绘制结果完全一致。此项验证只检查画面，约束的执行仍需宿主验收。
