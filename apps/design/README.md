# Design

Design 是以画布为工作面的独立设计 Agent。设计师给它一个目标、一张参考图或画布选区，它在本地工程中定位对象、生成草稿、检查关联画面，再把可比较的结果交给设计师决定。桌面应用采用 Tauri 2。插件在宿主内复现同一套操作，保留宿主已有的会话和文件入口。

本目录交付产品设计与实现约定。桌面运行时和插件接入尚未实现。现有 [Design Web](../design-web/README.md) 仍可用于查看工程。

**[打开产品走查稿](docs/index.lloom)** · [交互说明](docs/interaction.md) · [Tauri 与宿主架构](docs/architecture.md) · [设计工程](lloom.design.json)

## 从一次设计任务看产品

在 Wave 工程中选中正在播放页的方形封面，要求“试试黑胶唱片的效果。保留橙色，不要动歌名和底部控件。”设计师先看原稿和唱片版，再看三个播放状态，最后决定是否应用。整个过程在一个窗口内完成。

| 查看内容 | 打开稿件 | 建议切换的 Region 或状态 |
| --- | --- | --- |
| 启动、从零创作、模型与工程设置 | [start.lloom](docs/start.lloom) | Home、Settings |
| 页面和空间全景、流程、运行、历史 | [project.lloom](docs/project.lloom) | Project、Preview、History |
| 选区、执行、提案、批注、手动编辑与异常恢复 | [design.lloom](docs/design.lloom) | Design 的 Selected → Working → Review → States → Applied |
| 紧凑桌面、授权、搜索、单文件 | [workspace.lloom](docs/workspace.lloom) | Compact、Guard、Search、FileView |
| Codex 风格的侧窗、独立窗口、对话消息、工具结果及编辑器面板 | [plugins.lloom](docs/plugins.lloom) | Inline → Side → Detached，或 Result、EditorHost |

[走查入口](docs/index.lloom) 选取每张画板的代表画面，共 15 个状态。查看所有 44 个画面时，在对应源文件内切换状态，或在工程视图中切换页面、空间和状态。打开工程请选择本目录，保留 docs 内部相对路径。

[theme.lloom](docs/theme.lloom) 定义色板与品牌图形，[shell.lloom](docs/shell.lloom) 提供窗口、输入框、任务进度和应用操作。[wave.lloom](docs/wave.lloom) 封装示例，不注册为 Design 的产品页面。主窗口采用 macOS 外观示意，其他平台使用原生窗口控件。

## 在仓库中检查

在已构建的仓库根目录执行。入口引用全部画板，适合检查跨文件引用。单独检查组成文件时，CLI 会把其他独立画板或组件列为“入口未引用”。

```sh
node apps/cli/cli.cjs check apps/design/docs/index.lloom
node apps/cli/cli.cjs render apps/design/docs/design.lloom --target Design --state Review > /tmp/design-review.svg
node apps/cli/cli.cjs render apps/design/docs/plugins.lloom --target Side --state Review > /tmp/design-side.svg
```

新状态在所属源文件中维护。跨宿主共用的交互先定义在桌面稿，再给空间受限或权限不同的宿主补稿。搭建窗口时遵循 [lloom 语言设计原则](../../docs/language-design.md)，应用功能留在宿主层。
