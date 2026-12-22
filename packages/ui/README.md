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

## 组件画廊

`@lonyi/lloom-ui/gallery-catalog` 可在 Node 和浏览器中使用。宿主读取文件并提供以项目根目录为基准、用 `/` 分隔的路径。扫描器只处理 .lloom 文件，解析相对导入，并收集带 @gallery 的 Region。文件读取错误可通过第二个参数传入，与解析诊断一起返回。

~~~ts
import { scanProject } from "@lonyi/lloom-ui/gallery-catalog";
import { mountGallery } from "@lonyi/lloom-ui/gallery";
import "@lonyi/lloom-ui/gallery.css";
import "@lonyi/lloom-ui/ui.css";

const catalog = scanProject([
  { path: "demo.lloom", source: "@gallery\nregion Demo (80, 40) { layer Base { rect bg (0, 0, 80, 40) } }" },
]);
const view = mountGallery(document.querySelector<HTMLElement>("#gallery")!);
view.update(catalog);
~~~

目录数据可序列化为 JSON，供离线页面直接调用 `view.update(catalog)`。宿主可通过 `navigation` 接入 URL 与历史记录，通过 `footer` 放置项目操作。重新扫描时可调用 `view.showMessage({ title: "正在扫描组件…", busy: true })`，随后调用 `view.update(catalog, { resetMissingSelection: true })`。卸载时调用 `view.destroy()` 释放导航订阅和分层舞台。

### 注册扩展视图

通过 `views` 注册[画廊视图插槽](../../docs/ui/slots.md)。例如下面的视图按声明文件和 Region ID 查找宿主提供的实现位置。

~~~ts
import type { GalleryExtensionView, GallerySelection } from "@lonyi/lloom-ui/gallery";

const bindings = new Map([["input.lloom#Button", "./src/Button.tsx"]]);
const lookup = ({ component }: GallerySelection) =>
  bindings.get(component.path + "#" + component.id);

const implementation: GalleryExtensionView = {
  id: "implementation",
  label: "实现位置",
  available: selection => lookup(selection) !== undefined,
  mount(container, selection) {
    const code = container.ownerDocument.createElement("code");
    code.textContent = lookup(selection) ?? "";
    container.append(code);
    return () => code.remove();
  },
};

// 初始化时传入 mountGallery(container, { views: [implementation] })。
~~~

异步扩展可以使用 `mount` 的第三个参数 `AbortSignal` 取消请求。清理函数应同步返回。切换选择或更新目录时，画廊会取消信号、调用清理函数并移除容器。

## lloom 设计稿

在支持 npm 子路径导入的 lloom 宿主里，可以引用包内的编辑器、画廊和发布面板设计稿。应用的页面入口和运行时布局由各宿主维护。

```lloom
import { Editor } from "@lonyi/lloom-ui/editor.lloom"
import { Browse, Catalog } from "@lonyi/lloom-ui/gallery.lloom"
import { Panel } from "@lonyi/lloom-ui/panel.lloom"
```

JavaScript 宿主可以用 `import.meta.resolve()` 或 `require.resolve()` 定位该文件。

MIT。旋转交互沿用 lloom 原 Design 画板的实现，图层视图的上游来源为 `longyi-0x0/frontend-components` 的 `e395ae93633551ca85ee8250a900e807e797892e`，原路径为 `components/fd-view/`。
