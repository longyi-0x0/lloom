# Design 全局约定

从[设计稿索引](../README.md#产品设计稿)找组件。画面和状态切换见对应的 `.lloom`，操作结果、布局和数据要求见声明旁的[约束注解](../../../docs/annotations.md#约束注解)。以下是跨页面的设计约定。实际实现范围见[验证记录](../../../docs/wiki/design-handoff.md)。

## 工作区

- 工程顶栏用「全景 / 画布 / 流程」导航。打开页面后，在画布右上角切换「俯瞰 / 3D」，或按「状态机」查看当前页面的状态缩略图和转换连线。三种画面都沿用当前页面、平台、空间与视口。
- 俯瞰与 3D 共用左侧状态刻度、图层树和右侧预览状态。选择刻度保留当前视图，并同步更新图层栈和右侧状态。点状态机节点进入该状态的俯瞰。状态机标出初态，也显示没有转换的状态。没有具名状态的页面用一条刻度表示普通图层合成结果。
- 桌面基准为 1440 × 900。宿主按可用空间选择[紧凑布局](pages/workspace.lloom)，保持设计内容的尺寸与状态。所有画布操作提供菜单或键盘入口，焦点可见，关闭弹窗后焦点回到触发点。按钮标明动作，状态同时用文字与图形区分。
- 导出时明确版本、状态、尺寸、格式和路径。导出不应用草稿。移动或删除页面、修改引用前先展示受影响的页面和流程。
- [Wave 示例工程](../../../examples/wave/lloom.design.json)的 8 页在桌面端三个空间组成 11 张画板。新建向导用四页起步稿，[共享组件](shared/wave.lloom)另有审阅用的唱片提案。

## 任务与版本

- 明确区分工程原稿、待审阅草稿和历史快照。多个任务可读取同一版本。新任务默认从原稿开始，继续修改从当前草稿开始，保留上一版。写入成功后，其他读取了相关文件的任务标记版本变化。
- 同一任务只有一个执行者和一个写入方。应用前核对用户确认、目标和依赖版本。切换宿主时核对工程、权限、选区、草稿和基线，无法交接时提供文件和任务摘要。账号与存储边界见[桌面与 Web 方案](../README.md#桌面与-web-的产品设计)。
- 关闭最后一个桌面窗口时，运行中任务可停止并保留草稿或取消关闭。未保存编辑可保存、放弃或返回。离线时保留本地查看、编辑、检查、历史与导出。

## 跨视图走查

| 起点 | 路径 |
| --- | --- |
| [约束面板](pages/constraints.lloom) | Constraints 的 Page → Annotated → Artwork → ArtworkSource → Artwork。另从 Page 和 Annotated 分别打开源码再返回。 |
| [页面画布](pages/design.lloom) | 工程「工作区/画布」打开 PageCanvas。先用左侧刻度切换状态，再切到 3D，用刻度改选暂停，打开状态机，点缓冲中的俯瞰图。切到播放队列，检查普通图层的单条刻度、3D 和无转换的状态机。 |
| [事件与运行](pages/events.lloom) | 从画布「交互」进入 Bindings，再走 Graph → Connect → Edit。另走 ComponentGraph 往返、Output → Flow → Choices 和 Run → Paused → Resumed → Queue。热点看 FlashRun、AltRun、PinnedRun、TracePaused。 |
| [任务](pages/design.lloom) | Selected → Working → Review → States → Applied。另查 Stopped、Offline、Error 和 Conflict。 |

图与面板使用固定样例。点击连接点模拟拖动，第二次点击空白模拟淡出，点击 Alt 键帽模拟按下和松开。运行器能识别键盘事件类型，声明里无法区分具体按键。自动发现热点、计时、表单写回和日志采集需在真实宿主验收。

## 宿主与插件

[工程配置](../lloom.design.json)定义视口和背景。切换「显示宿主」与「仅看内容」核对边界，宿主背景不响应操作。VS Code 打开工程配置看[工程画布](hosts/vscode.lloom)，单文件看[画廊](hosts/vscode-gallery.lloom)。

桌面、Web 与 Codex 全局入口共用 [Events 页面工作区](pages/events.lloom) 和 [Project 工程全景](pages/project.lloom)。页面状态、状态刻度、图层与属性、封面放大、俯瞰、3D、状态机、绑定编辑、流程和运行沿用同一套声明。改动这些能力时，从三个入口走查同一条路径。

| 入口 | 宿主提供 |
| --- | --- |
| [桌面 PageCanvas](pages/design.lloom) | 本地工程入口、窗口控件与本地设计任务。 |
| [Web CloudCanvas](hosts/web.lloom) | 登录、云端工程与账号状态、云端设计任务。 |
| [Codex GlobalDesign](hosts/codex-desktop.lloom) | 全局工程树、工程切换、宿主视口与会话交接。画布和工程全景按视口等比嵌入。 |

Codex 的[对话预览](hosts/codex-inline.lloom)分别从 Playing、Sketch、Compare 开始。[桌面稿](hosts/codex-desktop.lloom)的文件查看器、会话面板和全局入口独立走查。只有同一次运行中的会话面板共享画布、[审阅](hosts/codex-review.lloom)和[验收](hosts/codex-acceptance.lloom)上下文。用组合方案走 ReviewMix → VerifyMix，检查写入与验收是否对应同一快照。

[宿主示例](hosts/codex.lloom)中的清单、技能描述和结果由插件提供，布局由宿主控制。图片附件不可交互。[网页预览](hosts/codex-browser.lloom)单独走查。预设状态不代表已接入消息发送、文件授权、剪贴板、Git 或截图服务。能力依据和验证范围见[插槽记录](../../../docs/wiki/codex-plugin-slots.md)。
