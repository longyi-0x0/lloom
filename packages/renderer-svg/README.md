# @lonyi/lloom-renderer-svg

Lloom 的原生 SVG 渲染器，支持合成渲染、分层视图、状态对照以及裁剪取景。提供 ESM、CommonJS 与 TypeScript 声明。

## 用法

```js
import { readDocument } from "@lonyi/lloom-core";
import { renderPlan } from "@lonyi/lloom-renderer-svg";

const source = "region App (240, 100) { layer Main { rect box (0,0,40,20) } }";
const document = readDocument(source);

const { markup, width, height } = renderPlan(document);
```

## 主要导出

- `renderPlan(document, options?)`：按 `RenderOptions` 渲染合成、局部目标、指定状态或平铺对照视图，返回 `RenderResult`（含 `markup`、`width`、`height`，可选 `legend` 与 `hasPortals`）。
- `stackedFrames(document, options?)` / `stackedMarkup(document, options?)`：生成按图层拆分的堆叠视图帧数据与 SVG 标记。
- `NAMESPACE`：SVG 命名空间常量（`"http://www.w3.org/2000/svg"`）。

### `RenderOptions`

```ts
interface RenderOptions {
  viewport?: "visible" | "design";
  target?: string;
  area?: Rectangle;
  labels?: boolean;
  state?: string;
  states?: string[];
  statePage?: { offset: number; size: number };
  layers?: string[];
  tiles?: boolean;
}
```

> 安全提示：`renderPlan` 生成的 SVG 包含源文档中的内嵌 SVG 片段，浏览器宿主应使用隔离的图片上下文（如 `<img>` 或沙箱容器）展示。
