# @lonyi/lloom-ui

供浏览器和 VS Code Webview 组合使用的 lloom 预览组件。包提供 ESM、CommonJS、TypeScript 类型和 `@lonyi/lloom-ui/ui.css`。

```sh
npm install @lonyi/lloom-ui
```

```ts
import { renderComponentPreview } from "@lonyi/lloom-ui/preview";
import { createSvgImage, mountLayerStack } from "@lonyi/lloom-ui/stage";
import "@lonyi/lloom-ui/ui.css";

const preview = renderComponentPreview(documentModel, stateId);
if (preview.stack) {
  const view = mountLayerStack(container, preview.stack, "图层预览");
  // 宿主切换文档或卸载时调用 view.destroy()。
} else {
  container.append(createSvgImage(container.ownerDocument, preview.markup, "合成预览"));
}
```

- `renderComponentPreview(document, state?)` 生成合成 SVG。状态有多个可见图层时，还会返回共享视口的分层 SVG。返回值可用 JSON 序列化，适用于离线画廊和 Webview 消息。渲染错误由宿主捕获并显示。
- `mountLayerStack(container, stack, label)` 挂载只读分层预览。拖动或使用方向键旋转，调用 `reset()` 复位，调用 `destroy()` 卸载。容器由宿主提供可用尺寸。
- `createSvgImage(document, markup, label?)` 返回用于展示 SVG 的图片元素。
- `mountOrbit(stage, options)` 为已有画板提供指针旋转和键盘控制，通过 CSS 自定义属性输出角度。宿主负责视图切换、布局、按钮和配色。

## 按需导入

- `@lonyi/lloom-ui/preview` 提供无 DOM 的 `renderComponentPreview` 和 `buildRegionPreview(source, region, document?, problem?)`。后者返回组件与状态的预览、源码行号和诊断。
- `@lonyi/lloom-ui/stage` 提供 `createSvgImage` 和 `mountLayerStack`。
- `@lonyi/lloom-ui/orbit` 提供 `mountOrbit`。

## lloom 设计稿

在支持 npm 子路径导入的 lloom 宿主里，可以引用包内的编辑器、画廊和发布面板设计稿。应用的页面入口和运行时布局由各宿主维护。

```lloom
import { Editor } from "@lonyi/lloom-ui/editor.lloom"
import { Browse, Catalog } from "@lonyi/lloom-ui/gallery.lloom"
import { Panel } from "@lonyi/lloom-ui/panel.lloom"
```

JavaScript 宿主可以用 `import.meta.resolve()` 或 `require.resolve()` 定位该文件。

MIT。旋转交互沿用 lloom 原 Design 画板的实现，图层视图的上游来源为 `longyi-0x0/frontend-components` 的 `e395ae93633551ca85ee8250a900e807e797892e`，原路径为 `components/fd-view/`。
