# lloom Design

lloom 的独立浏览器编辑器负责选择与读取本地文件、管理未下载的修改和下载文档。Region、图层、状态和对象编辑由应用内编辑器提供。

从仓库根目录运行 `pnpm run build` 并启动静态服务器后（方式见[根 README](../../README.md#在浏览器预览)），打开 `/apps/design-web/`。可通过 `?document=design` 打开编辑器自身设计稿，或通过 `?document=gallery` 打开 [Gallery 设计稿](../gallery-web/README.md#设计稿)。

画板旋转交互和 SVG 图像使用 [lloom UI](../../packages/ui/README.md)。

## 编辑器自身设计稿

[应用入口稿](docs/lloom.lloom) 将浏览器文件栏和 [编辑器工作区](../../packages/ui/docs/editor.lloom) 组合成 1200 × 744 的页面。深色的 `SamplePanel` 是工作区里用来演示界面的发布示例。

页面目录、项目入口和设备版本的 `@page` / `@device` / `@entry` 写法见[注解与项目索引](../../docs/annotations.md)。

| 状态 | 界面 |
| --- | --- |
| `Overview` · 合成 | 中央画布显示当前状态的合成效果，右侧切换视图和缩放。 |
| `StatesOpen` · 状态目录 | 从画布侧边展开状态列表，可选择已定义状态或「全部图层」。 |
| `PanelRight` · 面板靠右 | 在顶栏切换图层面板的位置。 |
| `Layers` · 分层 | 将发布面板和画布背景分开，展示叠放顺序。 |
| `Tiles` · 状态对照 | 并列预览当前 Region 的所有状态。 |
| `TilesByView` · 视图对照 | 并列预览当前状态的合成、分层和各单层视图。 |
| `Edit` · 编辑 | 左侧按图层列出对象，中间画布框选 `checks`，右侧显示同一实例的位置与尺寸。 |

打开 [Design 设计稿入口](index.html?document=design)，从画布侧边状态目录切换设计画面，或点击「对照」并列查看各状态。文件栏在应用入口稿中编辑，共享工作区在 Design UI 的设计稿中编辑。也可以用 CLI 验证并导出默认画面：

```sh
node apps/cli/cli.cjs check apps/design-web/docs/lloom.lloom
node apps/cli/cli.cjs render apps/design-web/docs/lloom.lloom > lloom.svg
```

## 来源

图层视图、引用图和对应样式来自 `longyi-0x0/frontend-components` 的 `e395ae93633551ca85ee8250a900e807e797892e`，原路径为 `components/fd-view/`。工具栏、表单和源码编辑界面来自 `longyi-0x0/obsidian` 的 `7253572c95b72a04f3c49dd38efc62106c67c2ca`，原路径为 `plugins/local-fd-view/`。经维护者授权按 MIT 发布。
