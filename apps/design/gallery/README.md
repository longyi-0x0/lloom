# lloom 组件画廊

Design 的画廊空间支持工程内浏览和独立打开目录。浏览器和离线版共用 [lloom UI 的画廊组件](../../../packages/ui/README.md#组件画廊)。应用负责目录遍历、读取文件和浏览器导航，UI 包负责生成组件目录、诊断和预览，并渲染画廊。

## 本地浏览

1. 在仓库根目录执行 `pnpm run build`，然后启动静态服务器（方式见[根 README](../../../README.md#在浏览器预览)）。
2. 打开 [Gallery](http://127.0.0.1:4173/apps/design/gallery/)，点「打开目录」选择本地项目的根目录。画廊在所选目录中递归读取 `.lloom` 文件，跳过 `.git` 和 `node_modules`，按项目内的相对路径解析导入。
3. 保存本地修改后点「重新扫描」。支持目录访问 API 的浏览器会直接重读先前选择的目录，其他浏览器会提示重新选择。使用复制的链接时，选择同一目录即可定位对应组件。

点击组件可以比较状态，点击单个状态可以查看预览和原始源码。搜索覆盖分组、组件名称与 ID，以及状态名称与 ID。扫描遇到问题时，可打开「扫描诊断」查看受影响的文件。

## 导出静态 HTML

在仓库根目录构建工作区，然后执行导出命令，将项目目录替换为实际路径。

```sh
pnpm run build
node apps/design/gallery/export.mjs <项目目录> <输出.html>
```

生成一个可离线打开的单文件 HTML，内含目录、搜索、预览、源码与诊断。

## 设计稿

[应用入口稿](../docs/web/gallery.lloom) 导入 [画廊组件设计稿](../../../packages/ui/docs/gallery.lloom)，加上本地项目操作和扫描提示，组成 30 个 1200 × 760 的静态界面状态，包含从工作台进入工程画廊。图中九个组件使用真实的 Region 定义和 [`@gallery` 注解](../../../docs/annotations.md#画廊注解)。

可通过[状态选择器](http://127.0.0.1:4173/apps/design/gallery/design-preview.html)查看设计稿，也可以[在 Design 中打开](../index.html?document=gallery)。浏览器预览和 CLI 会解析两层设计稿及示例的具名导入。在 Gallery 中扫描设计稿时，选择仓库根目录，让扫描同时包含应用、包和 [发布面板示例](../../../packages/ui/docs/panel.lloom)。

### 组件目录示例

| 注解 | 画面中的组件 | 定义位置 |
| --- | --- | --- |
| `@gallery` | 发布面板、面板标题、操作栏 | [panel.lloom](../../../packages/ui/docs/panel.lloom) |
| `@gallery("数据展示/图表")` | 构建趋势 | [panel.lloom](../../../packages/ui/docs/panel.lloom) |
| `@gallery("数据展示")` | 指标卡片、Signal | [panel.lloom](../../../packages/ui/docs/panel.lloom) |
| `@gallery("基础控件")` | 按钮、徽标 | [panel.lloom](../../../packages/ui/docs/panel.lloom) |
| `@gallery("基础控件")` | 城市选择器 | [画廊组件设计稿](../../../packages/ui/docs/gallery.lloom) |

「未分组」汇总根目录组件，路径中没有这一段。粉色文件夹表示子分组，淡紫色空心菱形表示组件，书签表示状态。

### 设计稿状态列表

| 状态 | 画面 |
| --- | --- |
| `Overview`、`StaticHTML`、`WorkbenchOverview` | 本地目录、离线目录和工作台内的画廊。 |
| `RootComponents`、`Group`、`BasicGroup` | 根目录、数据展示、基础控件的组件列表。 |
| `Collapsed`、`Nested` | 收起或选中「图表」文件夹。 |
| `Component` | 构建趋势的说明、ID、尺寸和两个状态的同尺寸预览。 |
| `Preview`、`Summary` | 完整趋势、趋势摘要的单状态预览。 |
| `ExtensionPreview`、`ExtensionView`、`ExtensionError` | [视图插槽](../../../docs/ui/slots.md)的入口、实现示例和挂载失败。基础应用默认不注册扩展。 |
| `Natural`、`Layered` | 完整趋势的原始尺寸和分层预览。分层状态展示图表、标注和重置视角控件。 |
| `Source`、`SummarySource` | 展示文档注释、画廊路径和显示名，高亮对应的状态声明。 |
| `Stateless`、`MetricSource` | 指标卡片的默认预览和源码。 |
| `PortalComparison` | 左右对照选择器的收起和展开状态，两侧触发框等大并对齐。 |
| `PortalClosed`、`PortalPreview`、`PortalSource` | 选择器始终为 240 × 40，展开时可见范围为 240 × 176。菜单使用真实的 [Portal 浮层](../../../docs/syntax/region.md#浮层-portal)。 |
| `Search`、`NoResults` | 搜索「趋势」匹配一个组件和两个状态。搜索「Tabs」无结果时保留右侧预览。 |
| `Loading`、`Empty` | 扫描项目与尚未声明画廊组件时的提示。 |
| `Broken`、`Diagnostics` | 演示导入失败、Token 循环引用和语法错误。文件和行号为示意。 |

在仓库根目录检查设计稿并导出单张预览图：

```sh
node apps/cli/cli.cjs check apps/design/docs/web/gallery.lloom
node apps/cli/cli.cjs render apps/design/docs/web/gallery.lloom --state PortalComparison > comparison.svg
```
