# Codex 插件插槽

核对日期为 2026-12-20。本文面向 Codex 插件作者，按公开插件清单、MCP 工具和宿主界面区分扩展能力。桌面端、CLI 和其他 MCP 客户端的展示方式可能不同。

**要让用户找到插件，配置 `interface`。要让 Codex 执行工作流，提供技能或 MCP 工具。要注册侧栏、会话标签或文件编辑器，使用 OpenAI MCP Extensions。** Design 工程里的空间尺寸是设计基准，不能直接写进插件清单注册。

## 公开扩展点

新插件在根目录使用 `plugin.json`。下表中以 `interface` 开头的字段以及 `apps`、`hooks`、`onboardingSkill` 都位于 `extensions["com.openai"]` 下。兼容格式使用 `.codex-plugin/plugin.json`。同时提供两者时，根清单中的 OpenAI 扩展对象优先，宿主不会合并两份设置。见 [OpenAI 插件打包指南](https://developers.openai.com/plugins/build/plugins#add-openai-specific-metadata)。

| 用户接触的位置 | 插件提供的内容 | lloom 用法 |
| --- | --- | --- |
| 插件目录、详情页 | `interface.displayName`、`shortDescription`、`longDescription`、`logo`、`brandColor` 等元数据 | 说明可以预览、检查和修改设计。宿主控制页面布局和安装按钮。 |
| 对话输入框 | `interface.composerIcon` 和插件名称 | 在支持的客户端输入 `@` 选择 lloom 或技能。CLI 可用 `/plugins` 浏览插件。见 [插件使用指南](https://learn.chatgpt.com/docs/plugins)。 |
| 建议提示词 | `interface.defaultPrompt` 字符串数组 | 提供「预览这个项目中的 .lloom 设计」「检查 .lloom 文件并定位问题」等任务入口。 |
| 安装后的设置入口 | `onboardingSkill` 指向包内的 `SKILL.md` | 用户主动运行设置时，可引导检查本地依赖及工作区。见 [上手技能](https://developers.openai.com/plugins/build/plugins#add-an-onboarding-skill)。 |
| 对话工作流 | `skills/<名称>/SKILL.md` | [三个通用技能](../skills.md)分别负责读稿、设计和按稿实现，`lloom-codex` 指导插件操作。 |
| 工具调用与结果 | 根目录 `mcp.json` 声明随包分发的 MCP 服务 | [lloom MCP](../../apps/mcp/README.md) 可返回诊断、预览图和结构化数据。实际结果容器由客户端绘制。 |
| 已注册服务 | `apps` 指向 `./.app.json` 中的已注册 MCP 服务映射 | 复用已注册的服务。这个字段不能注册侧窗、文件编辑器或前端路由。 |
| 运行时事件 | `hooks` 指向钩子配置，默认位置为 `hooks/hooks.json` | 本地客户端可在用户审查并信任后运行钩子。钩子处理生命周期事件，没有绘图区域。见 [随包分发的服务与钩子](https://developers.openai.com/plugins/build/plugins#bundled-mcp-servers-and-lifecycle-hooks)。 |

## 交互界面能放在哪里

2026-12-20 对照 [MCP Apps UI 接入指南](https://developers.openai.com/plugins/build/chatgpt-ui)和[展示模式规范](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#display-modes)。工具用 `_meta.ui.resourceUri` 关联可渲染资源。内嵌工具卡片按 `inline` 设计，展示位置和可用模式取决于客户端。公开指南覆盖多个产品，具体 Codex 版本能否渲染卡片、加载资源和访问当前工作区需要实测。没有组件时仍应能查看图片和工具结果。

### 对话卡片与等待回答

2026-12-20 核对 [OpenAI 扩展表单](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#openai-form-elicitation)、[资源选择](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#resource-selection)和 [MCP Apps UI](https://developers.openai.com/plugins/build/chatgpt-ui)。Codex Desktop 声明支持扩展表单。工具可请求用户选择带缩略图、预览的资源，收到回答后继续；表单布局由宿主提供。自绘内嵌 UI 可以调用工具，但返回 UI 本身不保证原调用等待答案。按连接协商的能力和协议版本选择机制。现有插件 workspace.mjs 在目录授权时使用普通 elicitInput，尚未实测当前连接的扩展图片选择。选择方案与授权写回是两个决定。

### 当前插件设计稿

[工程配置](../../apps/design/lloom.design.json)定义对话预览、全屏预览、文件查看器和全局入口四个空间。[对话卡片](../../apps/design/docs/codex/cards.lloom)在回复内完成选择、对照、写入确认和验收。Design 的「对话预览」空间按工程引用、独立试稿、组合预览和封面选案分四张画板，分别绑定同一个 712 × 404 的视口。运行原型时，「查看原稿」和「查看封面方案」通过画板流程互相跳转。点击封面图片直接进入全屏。组合预览可全屏查看整组播放器，或从「全屏看封面」直接打开两张封面的全屏对照。退出全屏后回到原卡片。文件和全局入口是打开设计的其他路径。所有窗口控件、会话文本、消息气泡、输入框、发送按钮和宿主导航都由 `surface.background` 表示，只有 `viewport` 部分由插件绘制。背景仅示意位置，非客户端截图。

拆分画板时逐一对照了 90 个状态，CLI 输出的 SVG 与拆分前一致。Design 工程索引测试核对四张画板的视口和流程，原型测试覆盖引用恢复、试稿复制与另存、组合对照及封面确认与验收。

| Codex 中拟使用的位置 | 设计稿 | 宿主背景与插件视口 |
| --- | --- | --- |
| 当前回复的工具 UI · `inline` | [工程引用、独立试稿、组合预览、封面选案](../../apps/design/docs/codex/inline.lloom) | [conversation.svg](../../apps/design/docs/codex/frames/conversation.svg) · 712 × 404 |
| 宿主确认全屏 · `fullscreen` | [四张全屏画板](../../apps/design/docs/codex/inline.lloom) | 独立画板 · 808 × 676 |
| 打开 .lloom 文件 · `file` | [四张文件查看器画板](../../apps/design/docs/codex/file.lloom) | [file.svg](../../apps/design/docs/codex/frames/file.svg) · 1100 × 720 |
| 主侧栏打开的工程 · `global` | [八张全局入口画板](../../apps/design/docs/codex/project.lloom) | [global.svg](../../apps/design/docs/codex/frames/global.svg) · 1100 × 720 |

选区只交给当前草稿。拟使用 [`ui/message` 的目标和发送选项](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#prompt-target-and-send-behavior)，指定 `target: "active"` 和 `send: false`，由用户在宿主编辑、移除和发送。实际集成需处理不支持、拒绝和请求失败，不能仅凭点击显示成功。会话的批注、Git 视觉对比、工作树和验收报告都由插件在自身区域绘制。

Design 工程为每个任务提供单独的入口画板；同空间内的入口共用宿主视口。原型的页面跳转和返回沿用共用组件的事件。目录选择、源码返回、引用反馈和播放变化仍可从所属任务内走查。

## 插件实现

2026-12-20 核对 Codex 插件 0.3.0。实现位于本地 `.lib/lloom-plugin/codex`（[独立插件仓库](https://github.com/longyi-0x0/lloom-codex)）。插件运行自己的本地 MCP 服务，通用 [lloom MCP](../../apps/mcp/README.md) 仍可独立使用。

插件仓库的技能同步在自身 `main` 收到推送、每天 UTC 03:17 或手动触发时运行。工作流从已推送的 lloom `main` 镜像技能目录，有差异时提交到插件仓库的 `main`。主仓的本地技能修改需要先进入远端 `main`，才能在同步后保留。[已核对的同步工作流](https://github.com/longyi-0x0/lloom-codex/blob/1f9b3921920494003851b0f81788695c46967059/.github/workflows/sync-lloom-skill.yml)

- `lloom.show` 为临时源码、文件引用和带相对导入的临时组合提供内嵌查看器及 PNG 回退。状态切换和原型事件在查看器里运行。
- `file` 仅注册 `.lloom`，由宿主提供当前文件的资源读订阅及本地解析路径。文件查看器可浏览 Region 和状态、选择图层、定位源码和核对草稿引用。复制和加入草稿分别调用浏览器与宿主能力。
- `thread` 共用画布、审阅及验收数据。提案和写回前基线包含导入，多个方案可在对象范围互不重叠时组合。当前会话的快照可生成恢复提案。Git 对照可读取工作区、暂存区、分支或提交，也可填写两棵已授权工作树的路径。截图对照使用工作区已有 PNG，尺寸矩阵和暂存检查分别保存报告。
- `global` 可打开工作区工程，浏览平台、空间、视口和页面，读取应用内深链接，运行已配置的流程并恢复进入前的画板。

旧版插件实现仍有独立入口。打开会话面板时，在 Codex 当前会话的内容标签入口选「lloom」。按 0.2.5 源码，面板默认显示「画布」，首次可在「打开会话画布」填入 `.lloom` 路径并点「打开画布」。例如在本仓库打开 [Wave](../../apps/design/docs/lib/wave.lloom)，然后选择 Region `Player` 和状态 `Playing`。桌面宿主的入口控件位置待实测。[会话标签规范](https://github.com/openai/mcp-extensions/blob/8ffe0f651cf6118f666f6c3e76904b1d98a86ae9/docs/spec.md#thread-entrypoint)

0.4.2 会话面板默认打开审阅，保留验收，移除了手输路径打开会话画布的入口。全局 Design 在前台每 1.5 秒检查工程文件和配置的保存，刷新全景缩略图和当前画板。文件查看器监听宿主更新，同时定期读取文件，补偿宿主遗漏的通知。评论和流程预演期间，全局 Design 保留当前画面，退出后继续检查。

0.2.2 按设计视口校对插件的画布比例、配色、栏位和控件。内嵌卡片显示前三个状态，更多状态按需展开。文件画廊依据 `@gallery("组名")` 分组，对照后在画板右侧检查图层与引用。Wave 的三个分组来自 [文件中的声明](../../apps/design/docs/lib/wave.lloom)。会话画布保留左侧来源和右侧属性，审阅方案和确认由右栏承载。验收用左栏切换截图、矩阵和流程，截图对照显示真实的「未采集」状态，流程预演读取工程跳转并记录实际经过的页面。

在 Chromium MCP Apps 夹具中使用 712 × 404、1100 × 720 和 1100 × 776 走查视图，与 CLI 渲染的设计状态对照。运行数据来自真实文件和工具，设计示例中的固定版本号、封面偏差数值及文案按实际数据替换。运行截图仍从工作区 PNG 读取。

0.2.3 补验全局入口的 `GlobalDesign.Recent`、`Empty` 和 `Picker`。首页显示带预览缩略图和继续入口的已打开工程，扫描到的工程及手动路径输入放在工作区选择器。最近记录保存在插件数据目录，读取时检查当前授权。Wave 的封面来自工程首页的方形实例。首次打开新版时，列表从实际打开记录开始。

0.2.4 修复工作区选择器。列表较长时，点击靠下的工程曾重建列表，滚动回顶部并把选中项移出视口。现在点击只更新选中样式，打开工程失败也保留选中项和滚动位置。已在 Chromium MCP Apps 夹具用四个工程验证选中、打开失败与重试。

Design 启动时优先打开深链接指定的工程，否则恢复最近打开的工程。没有记录时显示首页，恢复失败时在首页提供错误提示和重试入口。首页的「选择工作区…」通过本地 MCP 打开 Windows 或 macOS 的系统文件选择框，选中 `lloom.design.json` 后沿用工程授权与打开流程。无法提供系统选择框的平台在首页展开路径输入。

已渲染 `GlobalDesign.NoRecent` 和 `Recent`。Chromium 夹具验证了最近工程恢复、深链接优先、恢复失败、选择、取消后的焦点以及路径输入回退。Windows 已验证系统文件选择框打开和取消。

2026-12-21 Windows 实测中，文件选择成功后，全局 Design 的 `authorize_workspace` 调用在 60 秒后超时，界面未显示 Codex 授权表单。0.4.1 在 Windows 和 macOS 上使用本地系统对话框申请项目目录权限。用户拒绝或请求取消时不保存授权，已有权限时直接打开。没有可用系统对话框时沿用 MCP 表单。已在 Windows 桌面端确认授权并打开工程，重开和 macOS 桌面流程仍待实测。

2026-12-20 在 Codex Desktop 26.1215.41732 的本机日志中发现，打开 Design 工程时 `lloom.remember_project` 两次返回 `Transport closed`。时间均与 macOS 崩溃报告中 `resvgjs.darwin-arm64.node` 触发 Node 进程 `SIGABRT` 一致。宿主面板显示通用错误页，具体线索在桌面日志和系统崩溃报告中。0.2.5 将 PNG 渲染移到限时子进程。封面渲染失败时仍保存工程记录，首页显示默认图标。对话预览的交互结果与验收工具的错误反馈也能在渲染进程退出后正常返回。

### 0.3.0 设计同步

按主仓 `209d53c` 更新全局入口与内嵌卡片。全局文件树默认按平台，支持按页面去重、搜索与折叠。从底栏切换最近项目时恢复该项目最近浏览的页面和状态。取消打开项目回到原画板。工程设置显示项目名称和配置文件。点击「创建」后，空白 `.lloom` 页面绑定当前视口并独占写入工程目录。空工程使用首个视口，同一视口内的同名页面提示冲突。状态刻度按 Region 的声明生成，Wave 工程播放器有三个状态，设计稿共用样例有六个。画布左侧为刻度和点击区预留独立空间，缩小窗口或放大选区时在剩余预览区内取景。选区放大和流程退出可回到原画板状态。[全局入口设计稿](../../apps/design/docs/codex/project.lloom)

内嵌卡片移除品牌栏，工程来源在「查看引用」中核对。全屏使用 MCP Apps 的 `ui/request-display-mode`，按宿主回传的实际模式绘制。回到卡片时保留状态、组合取景和草稿反馈。核对日期为 2026-12-20，验证范围是 MCP Apps 夹具，Codex Desktop 的实际全屏承载待验证。[对话预览设计稿](../../apps/design/docs/codex/inline.lloom) · [显示模式规范](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)

2026-12-21 在 Windows 的会话记录中发现，重开的内嵌卡片可能收到包装为文本的工具结果，缺少用来绘制交互预览的 `_meta` 快照。0.6.1 收到原工具参数后，通过 `lloom.refresh` 重建预览。服务端令牌过期时沿用同一组参数，并重新检查工作区权限。用 Codex 保存的 `DomainAtlas` 结果在 Chromium MCP Apps 夹具中验证了两种通知顺序、恢复后的状态与尺寸，以及失败后手动重试。另用 MCP 测试了令牌过期、临时源码和目录授权限制。桌面端重开待实测。

全屏承载按宿主在当前会话报告的显示模式决定。支持时调用 `ui/request-display-mode`，以返回的 `mode: "fullscreen"` 为准。未提供或未授予全屏时，设计要求将同一预览交给右侧 `thread` 面板。2026-12-20 核对了[官方显示模式说明](https://github.com/openai/mcp-extensions/blob/main/docs/patterns.md)和[会话标签扩展](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#thread-entrypoint)。会话面板入口已有登记，从卡片自动打开它以及传递取景状态仍待真机验证。

已用 CLI 检查并渲染相关设计状态。在 Chromium MCP Apps 夹具验证了全局文件树、工程切换、同名页冲突、六个状态的选择、选区放大和返回、全屏接受与拒绝，以及 Wave 画廊的三个分组。状态刻度在 1100、760、520、420 px 下与预览区分开。MCP STDIO 测试确认同名并发创建只写入一次。

工作区范围包含宿主的 MCP Roots、已确认目录及可选预设。文件查看器可直接解析宿主已交付的自包含源码。相对导入、工程配置及通过路径发起的读取需要目录权限。缺少权限时使用 MCP 表单确认项目路径，接受后保存到插件数据目录，拒绝不改变授权范围。Codex 连接不支持确认时仍可使用手动预设。已用实际的 `Drift.lloom` 和带导入的 `Context.lloom` 验证拒绝、确认、重试及跨连接恢复，使用 STDIO 消息测试授权协议。

已通过 npm 构建、MCP STDIO 集成回归以及 Chromium 中的 MCP Apps 宿主夹具走查。夹具验证了状态切换、仅草稿交接、文件状态对照及工作区工程打开。已用 CLI 检查并渲染对应设计状态。真实桌面版的入口展示、文件授权与订阅、剪贴板和重新打开会话仍待实测。提案与历史快照随服务进程保存。运行截图的自动采集、Composer 提及、WebMCP Agent 操作和 PR 报告未接入。

本地 STDIO 启动配置依照 Codex 的 Agent Plugin 实现，`${PLUGIN_ROOT}` 可用于命令参数，缺省启动目录为安装目录。核对版本为 Codex 源码 `0519eb6b`，适用于该版本的便携插件清单。[启动配置](https://github.com/openai/codex/blob/0519eb6b04800c9cecbb94c262f9bb3e9b0c9b51/codex-rs/codex-mcp/src/agent_plugin_config.rs)

## lloom 如何使用这些能力

[Plugins](../../apps/design/docs/index.lloom)单独演示四个内容样例和一个本地网页场景，均不注册为平台或空间。表中尺寸用于排版和验收，Codex 决定实际布局。这四个样例使用清单字段、技能和工具内容。目录样式、输入框和发送按钮都由宿主绘制。

| 空间与画板 | 设计尺寸 | 对应能力与边界 |
| --- | --- | --- |
| 插件目录（四个字段） | 宿主 760 × 422 | `Directory` 展示品牌，`DirectoryDescription` 展示简介，`PreviewPrompt` 和 `CheckPrompt` 各展示一条建议。其余界面由[宿主背景](../../apps/design/docs/codex/frames/directory.svg)提供。 |
| 输入候选 | 宿主 760 × 376 | `Invocation` 使用清单中的图标、名称和短描述，`SkillCandidate` 使用技能的名称和描述。输入框、菜单和选中状态由 Codex 提供。 |
| 图片附件 `Conversation` | 附件 712 × 404 | 展示可由 lloom 渲染的单图、视窗一览和方案对照图。聊天记录及操作由 Codex 提供。 |
| 工具结果 | 图片 248 × 512，数据 432 × 512 | `Result` 展示三状态拼图，`ResultData` 展示 [MCP 返回值](../../apps/mcp/src/index.ts)中的结构化数据或错误文本。 |
| 网页预览 [BrowserPreview](../../apps/design/docs/codex/browser.lloom) | 网页 1000 × 664 | 从对话进入本地网页的设计示例。浏览器外框仅示意，页面导航和报告由应用提供。 |

[Codex 设计稿](../../apps/design/docs/codex/examples.lloom)从Directory开始。分别查看 Conversation、Result 和 ResultData 的附件与工具结果状态。目录文案取自本机 lloom 0.1.0 清单。该版本没有配置 `onboardingSkill`，因此不展示设置入口。对话示例假定已接入 [lloom MCP](../../apps/mcp/README.md)。缺少 MCP 时，可按技能说明使用 CLI 检查和渲染，不能假定存在提案服务。

## 桌面端扩展入口

2026-12-20 对照 [Plugin Extensions](https://developers.openai.com/plugins/build/extensions) 和 [OpenAI MCP Extensions 规范](https://github.com/openai/mcp-extensions/blob/8ffe0f651cf6118f666f6c3e76904b1d98a86ae9/docs/spec.md#platform-support)。以下为官方文档能力，尚未在本机用 lloom 插件验证。入口声明在 MCP 工具的 `_meta["openai/ui"].entrypoints`，由 `_meta.ui.resourceUri` 指向应用界面。插件清单和展示模式都不能完整描述这些入口。

| 入口或能力 | lloom 候选用途 |
| --- | --- |
| `global` 与应用深链接 | 从全局侧栏打开全屏 Design，定位页面。 |
| `thread` | 在会话旁打开 lloom 面板，插件内部切换画布、审阅、验收。 |
| [文件入口](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#file-extension-entrypoint) | 桌面端注册 `extensions: [".lloom"]`。用户手动打开时可允许一次或在当前宿主记住选择。支持读取、订阅和写回当前文件。本地 MCP 工具可根据宿主传入的路径解析相对导入。 |
| 模型上下文、批注和输入框提及 | 将选区、缩略图和评论附到对话，搜索设计对象。 |

文件扩展名按正式规范带点，概览页示例省略了点。规范未明确复合扩展名 `.design.json` 的匹配规则，也未提供精确文件名字段。需实测左侧文件树触发路径、工程文件匹配与默认查看器选择。避免注册全部 `.json`。在扩展规范和[代码审阅指南](https://learn.chatgpt.com/docs/code-review?surface=app)中未找到 Git Diff 自定义渲染入口。

2026-12-20 核对桌面端规范。[会话入口](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#thread-entrypoint)每个会话有独立实例。[应用内深链接](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#deep-links)定位全局入口内的页面。[网页深链接](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#deep-link-entrypoint)不匹配 localhost 或 IP 地址。

## 历史设计记录

以下为改稿前的阶段记录，旧入口、状态数与交互路径仅供追溯。当前走查以[插件位置](#当前插件设计稿)为准。完整清单见[插件功能规划](codex-plugin.md#功能与入口)，按[交付顺序](codex-plugin.md#建议交付顺序)列出验收条件。

### 会话直接展示 Region（提议）

2026-12-20 回查本地「设计 Codex 插槽界面」最后一次交付，四个场景分别链接带宿主和仅内容两张 PNG。「头脑风暴 Lloom 与 Codex 交互」的 Wave 交付把 11 张状态截图嵌入 HTML，回复内展示 6 张。截图用于验稿和用户展示两个环节。[设计技能](../../skills/lloom-design/SKILL.md)将 PNG 用于静态预览，[对话稿](../../apps/design/docs/codex/examples.lloom)只画了图片附件。

[会话展示方案](codex-plugin.md#会话如何展示设计)同时覆盖直接编写源码、引用已有 Region 和临时组合，记录了现有工具边界与建议接口。

### 会话预览设计稿

早期的 `InlinePreview` 将工程引用、独立试稿与组合预览放在同一张画板。图片附件另存为宿主示例。已用仓库 CLI 渲染 13 个状态，并用 Design 原型运行器从各状态点击 47 个有效按钮位置，核对目标状态，并从默认页连续走完三种示例再返回试稿。Missing 需单独指定初态。尚未接入 Codex 或实现动态工具结果。

### P1 桌面协作原型（历史验证）

早期桌面稿用四个空间区分文件、会话、选区消息和全局工程。选区对话单列是为了同时检查附件和目标对象，不代表新增宿主扩展点。两个入口都指向同一 Playing 封面。当前走查见[对话卡片](design-handoff.md#codex-对话卡片)。

四个空间共用单顶栏设计。宿主背景显示窗口和标签信息，内容区取消重复的 64 像素品牌栏。操作留在插件的侧栏或预览区，避免依赖宿主标题栏注入。

仓库 CLI 已渲染四个空间的 45 个状态。Design 工程索引无诊断，原型运行器通过坐标点击到达全部 45 个状态并核对 10 条跨页流程（含会话预览入口）。验证范围限于设计稿。原生文件订阅、发送消息、跨会话隔离和应用深链接仍待实测。

### P2 视觉审阅原型（历史验证）

[ReviewDesk](../../apps/design/docs/codex/review.lloom) 从会话试稿和回复进入独立的视觉审阅标签，保留单顶栏。四种封面选择共用同一组审阅操作，各自保留版本分支和确认路径。将完整稿在 Plugins 中重复展开四次会超过 Core 的 Region 展开上限，因此[总览](../../apps/design/docs/index.lloom)只实例化一次，按[走查说明](../../apps/design/docs/codex/review.lloom)切换阶段。

仓库 CLI 已渲染 ReviewDesk 的 94 个状态。Design 工程索引无诊断，原型运行器从 Options 可达全部状态。已从两个 P1 入口连续点击验证导入变化、权限重试、取消写入、分支对比、快照查看及恢复确认。分割位置固定为三档，高亮为对象范围。真实提案写入、Git 差异计算、快照持久化和 Codex 标签接入仍需实现。

### P3 验收与自动化原型（历史验证）

[Acceptance](../../apps/design/docs/codex/acceptance.lloom) 在单顶栏下用左栏切换七项任务。会话画布与写回成功页都打开同一黑胶样例，保证截图偏差、矩阵失败项和 Agent 定位指向同一封面。整套验收稿与现有 Plugins 合并展开会超过 Core 的 Region 规模上限，[总览](../../apps/design/docs/index.lloom)使用独立的 AcceptanceTour。

CLI 已渲染 40 个主状态。Design 工程索引无诊断，原型运行器从默认状态可达全部主状态。已验证两条入口、坐标修复的两个方向、断点重跑、暂存快照回查、附件选择、工作树冲突、取景恢复和六个独立偏好开关。结果只覆盖[预设走查路径](../../apps/design/docs/codex/acceptance.lloom)，未接入真实采集、仓库、Agent 或宿主设置。

### 设计验证

2026-12-20 在本地 Chrome 中加载 Design 工程副本，从「设计 / 审阅」运行网页预览。通过点击走到全部 11 个状态，验证了三种播放状态的选区、主窗口定位、方案比较、Git 放大与返回、尺寸矩阵与异常定位。返回后的画面与进入前一致。选区复制、实际文件读写、Git 计算、运行截图采集与 Codex 集成均未实现。详见[走查路径](../../apps/design/docs/codex/browser.lloom)和[自建应用备忘](design-app-workflows.md)。
