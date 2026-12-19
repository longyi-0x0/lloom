# lloom Design Web

独立桌面 Agent 与插件的设计稿见 [Design](../design/README.md)。本目录记录浏览器编辑器的现有行为。

lloom 的独立浏览器编辑器负责选择与读取本地文件、管理未下载的修改和下载文档。Region、图层、状态和对象编辑由应用内编辑器提供。

从仓库根目录运行 `pnpm run build` 并启动静态服务器后（方式见[根 README](../../README.md#在浏览器预览)），打开 `/apps/design-web/` 进入示例工程。可通过 `?document=panel` 打开单文件编辑器，也可通过 `?document=design` 打开编辑器自身设计稿，或通过 `?document=gallery` 打开 [Gallery 设计稿](../gallery-web/README.md#设计稿)。

画板旋转交互和 SVG 图像使用 [lloom UI](../../packages/ui/README.md)。

## 画布视窗与条件选择

打开[画布示例](index.html?document=variants)，在画布上方将 `theme` 切换为「夜色」，再将 `corners` 切换为「直角」。每个[条件注解](../../docs/annotations.md#条件注解)名称生成一个下拉框。切到手机后保留已有选择和同名状态。示例中的桌面和手机来自同一 `@page` 的两个普通 `@viewport` 版本。切换预览不会修改源码。

## 应用总览

默认打开 Wave 示例工程，也可用 `?example=trails` 打开山野行迹。应用工作区的导航栏和画布左右分列。项目名旁的下拉菜单同步切换导航树和画布的分组方式。 [应用全景设计稿](docs/application.lloom)

| 操作 | 结果 |
| --- | --- |
| 选择「页面」或「Surface」 | 页面模式集中展示同一页面的各个 Surface。Surface 模式集中展示同一宿主空间的页面。 |
| 点击左侧页面或画板 | 选中对应画板。双击画板或点「设计」进入页面设计。 |
| 在属性栏选择 Surface、视口或状态 | 查看页面的相应版本。切换 Surface 和视口时优先保留同名状态。 |
| 点击「对照全部状态」或「图层」 | 对照同一画板的状态，或检查图层并进入编辑器。 |
| 点击「流程」或「运行」 | 查看 Surface 的页面跳转，或选择 Surface、起始页面和视口进行预览。 |
| 点击「新建页面」 | 在当前会话加入页面并下载新建的 .lloom 文件。 |
| 点击「打开工程…」或「编辑工程配置」 | 打开本地工程或修改当前配置。配置弹窗可应用或下载 JSON。 |

### Surface 与画布尺寸

工程根目录的 `lloom.design.json` 用 `surfaces` 声明宿主空间。页面通过 `@viewport("Surface 名")` 绑定整个空间或 `viewport` 指定的局部矩形。使用 `viewports` 时必须写 `@viewport("Surface 名/视口名")`。每个视口使用局部坐标绘制。详见[设计工程与视口](../../docs/design-project.md)。

VS Code 的项目画布入口见 [VS Code 宿主设计稿](docs/vscode.lloom)。

## 单文件视图

在应用稿选择 `SingleFile`，在工作区稿选择 `Editor`。这组 1200 × 736 的画面保留单文件查看、图层与对象编辑流程。

页面目录、项目入口和视窗版本的 `@page` / `@viewport` / `@entry` 写法见[注解与项目索引](../../docs/annotations.md)。

| 状态 | 界面 |
| --- | --- |
| `Overview` · 合成 | 侧栏依次显示 Region、当前状态和图层。右侧的按钮在合成和分层之间切换，侧栏并列提供对照和引用关系。 |
| `ObjectSelected` · 浏览对象 | 状态列表常驻。点击图层展开对象，选择对象时在原画布标出位置。 |
| `ContentOnly` · 仅发布面板 | 画布移除背景，图层列表同步标记隐藏的背景层。 |
| `PanelRight` · 面板靠右 | 从画布右上角的「···」选择「侧栏移至右侧」，再次打开菜单可移回左侧。 |
| `Extracted` · 抽出图层 | 在分层画布点击一层，抽出动画结束后直接编辑。画布和对象列表只显示这一层。 |
| `Layers` · 分层 | 管理图层顺序、名称和子 Region。 |
| `Tiles` · 状态对照 | 并列预览当前 Region 的所有状态。 |
| `TilesByView` · 视图对照 | 并列预览当前状态的合成、分层和各单层视图。 |
| `Edit` · 编辑 | 在抽出的图层中编辑 `checks`。按 Esc 或点击「返回分层」将修改后的图层放回原位。 |

打开设计稿后，可在侧栏切换 Region 和状态。[Design 设计稿入口](index.html?document=design)

也可以用 CLI 验证并导出默认画面。

```sh
node apps/cli/cli.cjs check apps/design-web/docs/lloom.lloom
node apps/cli/cli.cjs render apps/design-web/docs/lloom.lloom > lloom.svg
```

### 状态对照与图层检查

在 [工作区稿](../../packages/ui/docs/editor.lloom) 选择 `Review`，或在[应用稿](docs/lloom.lloom) 选择 `DesktopPage`、`PhonePage`。画面取自[山间漫步](../../examples/canvas-variants.lloom)的晨光、圆角版本。下面用桌面状态 ID 说明操作，手机对应的 ID 以 `Phone` 开头。

| 操作 | 目标画面 | 交互规则 |
| --- | --- | --- |
| 从 `DesktopStart` 点「状态对照」 | `DesktopStates` | 固定视窗和条件，按文档顺序并排展示全部状态。每张卡片标出图层数。灰色衬底仅用于辨认透明区域。 |
| 取消勾选「仅路线信息」 | `DesktopFiltered` | 只过滤卡片，不改变文档中的图层。至少保留一张，最后一项不可取消。 |
| 从对照或检查中切到手机 | `PhoneStates` | 回到新视窗全部状态的第一行，清空旧筛选和图层选择。保留仍可用的主题、圆角等条件。重复点当前视窗不重置。 |
| 点「仅路线信息」卡片 | `DesktopIsolated` | 放大画面，侧栏显示当前状态的图层。「底色」未包含，不可展开。缩略图按筛选结果排列，只剩一张时隐藏切换箭头。 |
| 展开「路线信息」，再按 ← | `DesktopIsolatedOpen` → `DesktopFullOpen` | 点缩略图或按左右键循环切换。按图层 ID 保留可用的展开项，刷新对象树、计数和选中缩略图。输入框内不拦截方向键。 |
| 按 Esc 或点「返回对照」 | `DesktopStates` | 恢复进入检查前的筛选、缩放、滚动位置和入口卡片焦点。切换缩略图不改变返回位置。 |
| 点「退出对照」 | `DesktopStart` | 回到当前视窗的单画面，优先保留进入对照前的状态 ID，不存在时使用视窗默认状态。 |

按视图对照仍用于查看合成、分层和单层。图层数量和「未包含」只说明状态的成员关系，无法判断颜色或像素是否一致。

## 来源

图层视图、引用图和对应样式来自 `longyi-0x0/frontend-components` 的 `e395ae93633551ca85ee8250a900e807e797892e`，原路径为 `components/fd-view/`。工具栏、表单和源码编辑界面来自 `longyi-0x0/obsidian` 的 `7253572c95b72a04f3c49dd38efc62106c67c2ca`，原路径为 `plugins/local-fd-view/`。经维护者授权按 MIT 发布。
