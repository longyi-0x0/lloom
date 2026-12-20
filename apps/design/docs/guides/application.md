# Design 工作区

从 [index.lloom](../index.lloom) 选择走查场景。桌面和 Web 复用 [Window、Composer、Models](../shared/shell.lloom)，中间展示工程或画板，左侧保持工程导航与最近任务，右侧切换 Agent 和属性。桌面工程另有[交互](interaction.md#事件与交互设计)标签，用于编辑对象事件、查看状态连线和配置页面跳转。桌面标记「本地工程」，网页显示云端同步状态。切换模型不改变工程的存放位置。

## 登录和模型

- 桌面从 Home.Welcome 进入，可跳过 Login.Desktop。Design.PersonalModels 提供个人服务、本地模型和登录入口。Settings.Model 负责添加 API Key 或本机服务。登录后 Design.SignedModels 增加官方分组，保留已选的个人服务。退出登录时移除官方服务。
- Web 从 [Login.Web](../hosts/web.lloom) 进入。稿中以邮箱链接演示登录。成功后进入 CloudProject，退出后返回登录页。CloudCanvas.Models 只列出官方模型。示例账号、模型和任务仅用于走查。
- 在 CloudCanvas 依次选择 Selected、Models、Working、Review、Applied。关闭页面后任务继续执行，从最近任务恢复审阅。草稿通过确认和版本核对后写入云端工程。

## 全景和画布

- [Project](../pages/project.lloom) 的 Overview、Grouping 和 Platform 展示「按页面」与「按平台」两种分组。保留当前画板，双击进入画布。Flow 查看跳转，Run 选择起始页面和视口，Preview 预览播放流程。
- 在 [Design](../pages/design.lloom) 的 Compare 并排查看同一视口的播放中、暂停和缓冲中。选择播放中进入 Layers，单独查看封面。返回时恢复筛选和缩放。Inspect 在完整画板上编辑实例，保留选区发起任务。
- Review 对照原稿和唱片提案，States 检查草稿的三个状态，Diff 查看源码。确认应用后进入 Applied。版本变化进入 Conflict。
- VS Code 打开工程配置时进入[工程画布](../hosts/vscode.lloom)，打开单个设计文件时进入[画廊](../hosts/vscode-gallery.lloom)。

## 按平台浏览

[Navigation.Design](../index.lloom) 展示 Design 自身的四个平台。展开 Codex 可以直接定位「插件目录」里的「插件」，也可进入「文件画廊」「会话画布」「选区对话」「视觉审阅」「验收」及「全局 Design」。「设计对话」下有「迭代」和「会话预览」两页。「编辑器」只配置了 VS Code 一个空间，直接列出「全景」和「单文件」。按空间名搜索仍能找到这两张画板。[Navigation.Wave](../index.lloom) 展示单平台、多空间的产品。

[Settings.Platforms](../pages/start.lloom) 管理平台、空间和视口。选择一个空间后编辑其外框和视口。Settings.Viewports 演示将主窗口划为内容区和播放栏的草稿。两块区域各有局部原点，画板总数不变。配置预览见 [ProjectConfig.Ready 和 Invalid](../../../../packages/ui/docs/editor.lloom)，路径和组合规则见[应用模型](../../../../docs/design-project.md)。

## Wave 示例

[示例工程](../../../../examples/wave/lloom.design.json) 只收录音乐应用页面。完整 Wave 的三个空间都归入桌面端。新建向导另以移动端的四页草稿演示起步。设计稿中的 [Wave 组件](../shared/wave.lloom) 另含唱片提案，供各宿主共用。

| 桌面端的空间 | 示例视口 | 承载页面 | 默认起始页 |
| --- | --- | --- | --- |
| 主窗口 | 360 × 720 | 全部 8 页 | 发现 |
| 菜单栏弹窗 | 360 × 480 | 正在播放、播放队列 | 正在播放 |
| 桌面小组件 | 360 × 360 | 正在播放 | 正在播放 |
