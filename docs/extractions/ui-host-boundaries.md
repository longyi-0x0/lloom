# lloom 的共享预览与应用布局

以下记录当前的包边界与迁移状态。判断共享边界时，可以问一个问题：把 Web 的侧栏换成 VS Code 的下拉框，这段代码还能原样工作吗？

## 组件归属

| 位置 | 负责的组件和行为 | 不应依赖 |
| --- | --- | --- |
| packages/editor | 编辑会话、源码和 Region 导航、选区、图层修改与撤销重做 | DOM、文件保存、宿主布局 |
| packages/ui | 预览数据、SVG 图片、只读分层舞台、指针与键盘旋转、舞台局部 CSS | 路由、文件系统、工具栏、宿主主题和全局布局 |
| packages/ui 的 gallery-catalog 与 gallery | 项目导入解析、组件目录、分组树、搜索、组件卡片、状态对照、详情预览与源码页签、诊断页 | 文件系统、浏览器历史与宿主主题 |
| apps/gallery-web | 项目选择和重扫、目录遍历、文件读取、浏览器导航、离线入口 | VS Code 消息和活动文档 |
| vscode | 当前文件的 Region 和状态选择器、紧凑工具栏、预览区、可折叠诊断、跳到源码、主题适配 | Web 目录树、URL 和浏览器文件选择器 |
| apps/design-web | 文件栏、工作区、状态目录、图层树、编辑画布、检查器、引用图和源码对话框 | 只读画廊的导航和目录模型 |

Web 和离线 HTML 继续共用 Gallery 布局。两个预览宿主自行提供容器尺寸、按钮、文案、空状态和切换策略。例如 VS Code 可以跨状态保留分层偏好，Web 详情页可在切换时回到合成图。无分层数据时都显示合成图。切换或卸载前销毁旧舞台。

## 第一阶段：提取单个 Region 的预览数据

通过 @lonyi/lloom-ui 的子路径导入。/preview 提供无 DOM 的预览数据生成，/stage 提供 SVG 图片与分层舞台，/orbit 提供旋转交互。buildRegionPreview(source, region, document?, problem?) 返回 { component, diagnostics }。行号从 1 开始。无状态时生成组件预览，有状态时逐状态生成。文档解析失败时保留可用源码位置，单状态失败时保留其他预览。文件级错误由宿主记录一次。

输入的 Document 留在生成端。输出为可 JSON 序列化的普通对象，沿用 ComponentPreview 的 markup、尺寸及可选 stack，分层数据含宽高和按顺序排列的图层名称与 SVG。宿主补充 path、group 和诊断路径，保持离线 HTML 与 Webview 现有数据格式。重新扫描或文档更新后按有效 ID 恢复选择，失效时回退到首项。

保留各宿主的差异：

- Gallery 在 @lonyi/lloom-ui/gallery-catalog 解析项目导入，只收录带 @gallery 的 Region，重复注解或空路径段产生诊断。两个状态涉及 Portal 时生成共用视口的 comparison。
- VS Code 在 imports.cjs 处理本地和 npm 导入，catalog.mjs 列出当前文件全部 Region，注解仅提供可选分组。webview.js 通过消息请求跳转源码。

## Editor 编辑会话

@lonyi/lloom-editor 提供独立的 EditorSession。Design Web 通过原有的 LloomEditor 应用入口调用会话。会话负责源码、Region 导航栈、活动状态与图层、对象选区和补丁提交，沿用 core 的解析与修改能力。保留 setSource、openRegion、setActiveState、onChange 和 onError 的调用语义。外部替换源码后清理失效选区，失败的编辑保留上次有效内容。宿主负责持久化。

画布负责命中测试、拖动、缩放和坐标转换，向会话提交选区与编辑意图。工具栏、图层树和检查器订阅同一份选择。面板位置、弹窗和视图排列由工作区决定。保留 layer-view.ts 和 design-view.ts 的编辑交互，复用 mountOrbit。

## 迁移与验收

1. 先用同一组样例分别覆盖两端的无注解、无状态、多状态、导入失败、部分渲染失败和源码行号。记录预期差异。
2. 在 Gallery 接入共享数据函数，运行 test/gallery.test.cjs 并检查离线导出、Portal 对照和 JSON 往返。插件目前锁定 UI 0.1.2。待新版 UI 发布后升级插件依赖并接入 /preview 与 /stage，核对窄窗口、主题、源码跳转和文档更新。
3. 验证舞台重复挂载、键盘旋转、复位和销毁。保留 ui.css 与 editor.lloom、gallery.lloom、panel.lloom 导出。设计稿可作为组合示例，新增宿主在自己的 docs 中定义页面。
4. 独立迁移编辑会话，验证切换 Region、替换源码、编辑失败及左右换栏时的选区行为。

## 来源与维护

审阅基线为 longyi-0x0/lloom 的 f9d9252（packages/ui/src、apps/gallery-web/src、apps/design-web/src）和 longyi-0x0/lloom-vscode 的 82933f7 加本地未提交改动（.lib/lloom-plugin/vscode/src）。两处 LICENSE 均为 MIT。沿用 packages/ui/README.md 和 apps/design-web/README.md 中的上游归属记录。共享实现以主仓库为准，插件通过 npm 版本与锁文件同步，保留独立的宿主适配和回归用例。
