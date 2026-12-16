# Lloom Design

Lloom 的浏览器设计编辑器与可嵌入 UI 组件。

从仓库根目录运行 `pnpm run build` 并启动静态服务器后（方式见[根 README](../../README.md#在浏览器预览)），打开 `/apps/design/`。可通过 `?document=design` 打开编辑器自身设计稿，或通过 `?document=gallery` 打开 [Gallery 设计稿](../gallery/README.md#设计稿)。

## 嵌入编辑器

```js
import { LloomEditor } from "@lonyi/lloom-design";
import "@lonyi/lloom-design/ui.css";

const editor = new LloomEditor(container, source, {
  onChange(nextSource) { source = nextSource; },
  onError(error) { console.error(error); },
});
```

为容器设置可用高度。编辑器提供 Region 导航、状态目录、合成和分层画布、状态和视图对照、对象编辑、引用图、子 Region 表单和源码编辑。宿主通过 `onChange` 接收完整 DSL 文本并管理文件读写。外部文件更新调用 `editor.setSource(source)`，卸载时调用 `editor.destroy()`。UI 样式允许宿主提供主题色。

## 编辑器自身设计稿

[docs/lloom.lloom](docs/lloom.lloom) 用 Lloom 的 Region、图层和状态描述编辑器本身。桌面设计采用 1200 × 744 的画布：浅紫色工作台承载浮动图层、属性面板和底部工具栏，深色的 `SamplePanel` 是为演示界面而简化的发布示例。

页面目录、项目入口和设备版本的 `@page` / `@device` / `@entry` 写法见[注解与项目索引](../../docs/annotations.md)。

| 状态 | 界面 |
| --- | --- |
| `Overview` · 合成 | 中央画布显示当前状态的合成效果，右侧切换视图和缩放。 |
| `StatesOpen` · 状态目录 | 从画布侧边展开状态列表。 |
| `PanelRight` · 面板靠右 | 在顶栏切换图层面板的位置。 |
| `Layers` · 分层 | 将发布面板和画布背景分开，展示叠放顺序。 |
| `Tiles` · 状态对照 | 并列预览当前 Region 的所有状态。 |
| `TilesByView` · 视图对照 | 并列预览当前状态的合成、分层和各单层视图。 |
| `Edit` · 编辑 | 左侧按图层列出对象，中间画布框选 `checks`，右侧显示同一实例的位置与尺寸。 |

打开 [Design 设计稿入口](index.html?document=design)，从画布侧边状态目录切换设计画面；点击「对照」可并列查看各状态，点击「编辑 Region」可修改设计稿中的对象。也可以用 CLI 验证并导出默认画面：

```sh
node packages/cli/cli.cjs check apps/design/docs/lloom.lloom
node packages/cli/cli.cjs render apps/design/docs/lloom.lloom > lloom.svg
```

---

共享 UI 经维护者授权按 MIT 发布。图层视图、引用图和对应样式来自 `longyi-0x0/frontend-components` 的 `e395ae93633551ca85ee8250a900e807e797892e`，原路径为 `components/fd-view/`。工具栏、表单和源码编辑界面来自 `longyi-0x0/obsidian` 的 `7253572c95b72a04f3c49dd38efc62106c67c2ca`，原路径为 `plugins/local-fd-view/`。
