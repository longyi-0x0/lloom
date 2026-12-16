# @lonyi/lloom-design

可嵌入的 lloom 编辑器，提供 Region 导航、图层管理、合成和分层画布、对象编辑、状态对照、引用图与源码编辑。

仓库中的[编辑器工作区设计稿](docs/editor.lloom)包含合成、分层、对照和编辑状态。Design Web 的[页面设计稿](../../apps/design-web/docs/lloom.lloom)导入工作区并加上文件栏。

npm 包公开 `@lonyi/lloom-design/editor.lloom`。其他项目可用 `require.resolve()` 或 `import.meta.resolve()` 定位文件。项目根目录中的 `.lloom` 页面可以通过 `./node_modules/@lonyi/lloom-design/dist/lloom/packages/design/docs/editor.lloom` 导入 `Editor`。

## 嵌入编辑器

为容器设置可用高度，并通过包的公开入口导入 JavaScript 和样式。

```ts
import { LloomEditor, type EditorOptions } from "@lonyi/lloom-design";
import "@lonyi/lloom-design/ui.css";

const options: EditorOptions = {
  onChange(nextSource) { source = nextSource; },
  onError(error) { console.error(error); },
};
const editor = new LloomEditor(container, source, options);
```

宿主提供初始文档，并通过 `onChange` 接收完整 DSL 文本，自行处理持久化。通过 `documentOptions.resolveImport` 为相对导入提供源文本。外部数据更新时调用 `editor.setSource(source)`，卸载时调用 `editor.destroy()`。

包提供 ESM、CommonJS、TypeScript 声明与 `ui.css` 子路径。编辑器使用浏览器 DOM，无 UI 框架依赖。仓库内通过 `workspace:*` 使用，独立项目可安装 npm 发布版本或本地构建的归档。

## 来源

共享 UI 经维护者授权按 MIT 发布。图层视图、引用图和对应样式来自 `longyi-0x0/frontend-components` 的 `e395ae93633551ca85ee8250a900e807e797892e`，原路径为 `components/fd-view/`。工具栏、表单和源码编辑界面来自 `longyi-0x0/obsidian` 的 `7253572c95b72a04f3c49dd38efc62106c67c2ca`，原路径为 `plugins/local-fd-view/`。
