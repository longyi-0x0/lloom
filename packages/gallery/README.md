# @lonyi/lloom-gallery

可嵌入的 lloom 组件画廊。宿主提供组件目录、SVG 预览、源码和诊断，画廊负责分组、搜索、详情、状态对照和源码高亮。

仓库中的[画廊设计稿](docs/gallery.lloom)包含目录、详情、搜索和诊断等界面。Gallery Web 的[页面设计稿](../../apps/gallery-web/docs/gallery.lloom)导入画廊并加上本地项目操作。

## 在其他项目中引用设计稿

npm 包公开 `@lonyi/lloom-gallery/gallery.lloom`，也提供 `@lonyi/lloom-gallery/examples/panel.lloom` 等示例。JavaScript 宿主可以用 `require.resolve()` 或 `import.meta.resolve()` 定位这些文件。

如果你的 `.lloom` 页面位于项目根目录，可直接使用相对路径导入。设计稿在安装包里保留了原有目录结构，以便继续解析它对 `panel.lloom` 的引用。

```lloom
import { Catalog, Browse } from "./node_modules/@lonyi/lloom-gallery/dist/lloom/packages/gallery/docs/gallery.lloom"
```

## 嵌入画廊

```ts
import { mountGallery, type GalleryCatalog } from "@lonyi/lloom-gallery";
import "@lonyi/lloom-gallery/ui.css";

const catalog: GalleryCatalog = {
  components: [{
    id: "Dot",
    name: "圆点",
    path: "dot.lloom",
    group: ["基础组件"],
    width: 16,
    height: 16,
    line: 1,
    source: "region Dot (16, 16) { layer Main { circle dot (8, 8, 6) } }",
    preview: {
      width: 16,
      height: 16,
      markup: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="6"/></svg>',
    },
    states: [],
  }],
  diagnostics: [],
};

const gallery = mountGallery(container);
gallery.update(catalog);
// 宿主卸载画廊时调用 gallery.destroy()。
```

`path` 与 `id` 一起标识组件。`group` 按从外到内的顺序列出分组，空数组表示未分组。`line` 与状态的 `firstLine` / `lastLine` 使用文件中的行号，从 1 开始。预览可由宿主使用 [SVG Renderer](../renderer-svg/README.md) 生成。

默认导航保存在画廊实例里。宿主可通过 `GalleryOptions.navigation` 的 `read`、`go` 与 `subscribe` 接入自己的路由。适配器读写 `#` 开头的路由片段，`go(hash, true)` 替换当前历史条目，`subscribe` 返回取消订阅函数。可选的 `shareUrl` 让详情显示复制链接，`scroll` 可在宿主路由变化时定位内容区。`footer`、`emptyMessage` 和 `gallery.showMessage()` 可接入宿主操作及加载状态。

包提供 ESM、CommonJS、TypeScript 声明与 `ui.css` 子路径。画廊使用浏览器 DOM，无 UI 框架依赖。可通过 `--lloom-gallery-height` 设置画廊的桌面高度。仓库内通过 `workspace:*` 使用，独立项目可安装 npm 发布版本或本地构建的归档。
