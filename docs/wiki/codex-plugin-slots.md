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
| 对话工作流 | `skills/<名称>/SKILL.md` | [lloom-document](../../skills/lloom-document/SKILL.md) 指导定位组件、检查、渲染和审阅修改。 |
| 工具调用与结果 | 根目录 `mcp.json` 声明随包分发的 MCP 服务 | [lloom MCP](../../apps/mcp/README.md) 可返回诊断、预览图和结构化数据。实际结果容器由客户端绘制。 |
| 已注册服务 | `apps` 指向 `./.app.json` 中的已注册 MCP 服务映射 | 复用已注册的服务。这个字段不能注册侧窗、文件编辑器或前端路由。 |
| 运行时事件 | `hooks` 指向钩子配置，默认位置为 `hooks/hooks.json` | 本地客户端可在用户审查并信任后运行钩子。钩子处理生命周期事件，没有绘图区域。见 [随包分发的服务与钩子](https://developers.openai.com/plugins/build/plugins#bundled-mcp-servers-and-lifecycle-hooks)。 |

## 交互界面能放在哪里

2026-12-20 对照 [MCP Apps UI 接入指南](https://developers.openai.com/plugins/build/chatgpt-ui)和[展示模式规范](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#display-modes)。工具用 `_meta.ui.resourceUri` 关联可渲染资源。内嵌工具卡片按 `inline` 设计，展示位置和可用模式取决于客户端。公开指南覆盖多个产品，具体 Codex 版本能否渲染卡片、加载资源和访问当前工作区需要实测。没有组件时仍应能查看图片和工具结果。

### 当前插件设计稿

[工程配置](../../apps/design/lloom.design.json)将 **Codex 下的四张画板按承载位置划分**。对话、画布、审阅和验收是任务名称。前者使用工具结果，后三项共用会话面板。文件和全局入口是打开设计的其他路径。所有窗口控件、会话文本、消息气泡、输入框、发送按钮和宿主导航都由 `surface.background` 表示，只有 `viewport` 部分由插件绘制。背景仅示意位置，非客户端截图。

| Codex 中拟使用的位置 | 设计稿 | 宿主背景与插件视口 |
| --- | --- | --- |
| 当前回复的工具 UI · `inline` | [InlinePreview](../../apps/design/docs/hosts/codex-inline.lloom) | [conversation.svg](../../apps/design/docs/hosts/frames/conversation.svg) · 712 × 404 |
| 打开 .lloom 文件 · `file` | [FileGallery](../../apps/design/docs/hosts/codex-desktop.lloom) | [file.svg](../../apps/design/docs/hosts/frames/file.svg) · 1100 × 720 |
| 当前会话旁的内容标签 · `thread` | [ThreadPanel](../../apps/design/docs/hosts/codex-desktop.lloom) 内的画布、[审阅](../../apps/design/docs/hosts/codex-review.lloom)和[验收](../../apps/design/docs/hosts/codex-acceptance.lloom) | [thread.svg](../../apps/design/docs/hosts/frames/thread.svg) · 1100 × 776 |
| 主侧栏打开的工程 · `global` | [GlobalDesign](../../apps/design/docs/hosts/codex-desktop.lloom) | [global.svg](../../apps/design/docs/hosts/frames/global.svg) · 1100 × 720 |

选区只交给当前草稿。拟使用 [`ui/message` 的目标和发送选项](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#prompt-target-and-send-behavior)，指定 `target: "active"` 和 `send: false`，由用户在宿主编辑、移除和发送。实际集成需处理不支持、拒绝和请求失败，不能仅凭点击显示成功。会话的批注、Git 视觉对比、工作树和验收报告都由插件在自身区域绘制。

**实现边界**。本次只验证 [Design 原型](../../apps/design/docs/guides/interaction.md#作为插件)。检查仓库的 [MCP 服务](../../apps/mcp/src/index.ts) 与 [工具包](../../packages/tools/src/index.ts)，尚未注册上述 UI 资源和入口。下文的桌面能力来自公开规范，未在目标 Codex 客户端装载 lloom 做端到端验证。

## lloom 如何使用这些能力

[Design 工程配置](../../apps/design/lloom.design.json)在「宿主示例」下另存四个内容样例和一个本地网页场景。表中尺寸用于排版和验收，Codex 决定实际布局。这四个空间使用清单字段、技能和工具内容。目录样式、输入框和发送按钮都由宿主绘制。

| 空间与画板 | 设计尺寸 | 对应能力与边界 |
| --- | --- | --- |
| 插件目录（四个具名视口） | 宿主 760 × 422 | `Directory` 展示品牌，`DirectoryDescription` 展示简介，`PreviewPrompt` 和 `CheckPrompt` 各展示一条建议。其余界面由[宿主背景](../../apps/design/docs/hosts/frames/directory.svg)提供。 |
| 输入候选 | 宿主 760 × 376 | `Invocation` 使用清单中的图标、名称和短描述，`SkillCandidate` 使用技能的名称和描述。输入框、菜单和选中状态由 Codex 提供。 |
| 图片附件 `Conversation` | 附件 712 × 404 | 展示可由 lloom 渲染的单图、视窗一览和方案对照图。聊天记录及操作由 Codex 提供。 |
| 工具结果 | 图片 248 × 512，数据 432 × 512 | `Result` 展示三状态拼图，`ResultData` 展示 [MCP 返回值](../../apps/mcp/src/index.ts)中的结构化数据或错误文本。 |
| 网页预览 [BrowserPreview](../../apps/design/docs/hosts/codex-browser.lloom) | 网页 1000 × 664 | 从对话进入本地网页的设计示例。浏览器外框仅示意，页面导航和报告由应用提供。 |

[Codex 设计稿](../../apps/design/docs/hosts/codex.lloom)从「宿主示例 → 插件目录」开始。[交互说明](../../apps/design/docs/guides/interaction.md#作为插件)列出了附件示例和工具结果状态。目录文案取自本机 lloom 0.1.0 清单。该版本没有配置 `onboardingSkill`，因此不展示设置入口。对话示例假定已接入 [lloom MCP](../../apps/mcp/README.md)。缺少 MCP 时，可按技能说明使用 CLI 检查和渲染，不能假定存在提案服务。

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

2026-12-20 回查本地「设计 Codex 插槽界面」最后一次交付，四个场景分别链接带宿主和仅内容两张 PNG。「头脑风暴 Lloom 与 Codex 交互」的 Wave 交付把 11 张状态截图嵌入 HTML，回复内展示 6 张。截图用于验稿和用户展示两个环节。[技能](../../skills/lloom-document/SKILL.md)优先推荐 PNG，[对话稿](../../apps/design/docs/hosts/codex.lloom)只画了图片附件。

[会话展示方案](codex-plugin.md#会话如何展示设计)同时覆盖直接编写源码、引用已有 Region 和临时组合，记录了现有工具边界与建议接口。

### 会话预览设计稿

[InlinePreview](../../apps/design/docs/hosts/codex-inline.lloom) 与原图附件分属「设计对话」空间的两个页面。复用同一背景可比较两种回复的可读性。按[走查路径](../../apps/design/docs/guides/interaction.md#会话预览)验证三种来源。已用仓库 CLI 渲染 13 个状态，并用 Design 原型运行器从各状态点击 47 个有效按钮位置，核对目标状态，并从默认页连续走完三种示例再返回试稿。Missing 需单独指定初态。尚未接入 Codex 或实现动态工具结果。

### P1 桌面协作原型

[桌面稿](../../apps/design/docs/hosts/codex-desktop.lloom) 用四个空间区分文件、会话、选区消息和全局工程。选区对话单列是为了同时检查附件和目标对象，不代表新增宿主扩展点。两个入口都指向同一 Playing 封面。详见[运行路径和模拟范围](../../apps/design/docs/guides/interaction.md#codex-桌面协作)。

四个空间共用单顶栏设计。宿主背景显示窗口和标签信息，内容区取消重复的 64 像素品牌栏。操作留在插件的侧栏或预览区，避免依赖宿主标题栏注入。

仓库 CLI 已渲染四个空间的 45 个状态。Design 工程索引无诊断，原型运行器通过坐标点击到达全部 45 个状态并核对 10 条跨页流程（含会话预览入口）。验证范围限于设计稿。原生文件订阅、发送消息、跨会话隔离和应用深链接仍待实测。

### P2 视觉审阅原型

[ReviewDesk](../../apps/design/docs/hosts/codex-review.lloom) 从会话试稿和回复进入独立的视觉审阅标签，保留单顶栏。四种封面选择共用同一组审阅操作，各自保留版本分支和确认路径。将完整稿在 Plugins 中重复展开四次会超过 Core 的 Region 展开上限，因此[总览](../../apps/design/docs/index.lloom)只实例化一次，按[走查说明](../../apps/design/docs/guides/interaction.md#codex-视觉审阅)切换阶段。

仓库 CLI 已渲染 ReviewDesk 的 94 个状态。Design 工程索引无诊断，原型运行器从 Options 可达全部状态。已从两个 P1 入口连续点击验证导入变化、权限重试、取消写入、分支对比、快照查看及恢复确认。分割位置固定为三档，高亮为对象范围。真实提案写入、Git 差异计算、快照持久化和 Codex 标签接入仍需实现。

### P3 验收与自动化原型

[Acceptance](../../apps/design/docs/hosts/codex-acceptance.lloom) 在单顶栏下用左栏切换七项任务。会话画布与写回成功页都打开同一黑胶样例，保证截图偏差、矩阵失败项和 Agent 定位指向同一封面。整套验收稿与现有 Plugins 合并展开会超过 Core 的 Region 规模上限，[总览](../../apps/design/docs/index.lloom)使用独立的 AcceptanceTour。

CLI 已渲染 40 个主状态。Design 工程索引无诊断，原型运行器从默认状态可达全部主状态。已验证两条入口、坐标修复的两个方向、断点重跑、暂存快照回查、附件选择、工作树冲突、取景恢复和六个独立偏好开关。结果只覆盖[预设走查路径](../../apps/design/docs/guides/interaction.md#codex-验收与自动化)，未接入真实采集、仓库、Agent 或宿主设置。

### 设计验证

2026-12-20 在本地 Chrome 中加载 Design 工程副本，从「设计 / 审阅」运行网页预览。通过点击走到全部 11 个状态，验证了三种播放状态的选区、主窗口定位、方案比较、Git 放大与返回、尺寸矩阵与异常定位。返回后的画面与进入前一致。选区复制、实际文件读写、Git 计算、运行截图采集与 Codex 集成均未实现。详见[走查路径](../../apps/design/docs/guides/interaction.md#网页预览)和[自建应用备忘](design-app-workflows.md)。
