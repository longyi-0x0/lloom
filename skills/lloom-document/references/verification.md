# 渲染验收

```sh
lloom check panel.lloom
lloom render panel.lloom > panel.svg
lloom render panel.lloom --target Panel.Dashboard.trend > trend.svg
```

读取 `check` 输出的 `rows`，其中会报告入口未引用的定义、越界对象、超出适用尺寸范围的实例和非等比缩放。检查响应式布局时，给 `check` 和 `render` 传入相同的 `--width` 或 `--height`。渲染实例用实际参数并裁到实例矩形，渲染父 Region 则能检查实例与周边的间距和遮挡。

用 `@lonyi/lloom-renderer-svg` 的 JavaScript API 选取状态、矩形或图层。

```js
import { readDocument } from "@lonyi/lloom-core";
import { renderPlan } from "@lonyi/lloom-renderer-svg";

const document = readDocument(source);
const comparison = renderPlan(document, { target: "Panel", states: ["Full", "DashboardOnly", "BackgroundOnly"] });
const crop = renderPlan(document, { target: "Panel", area: [24, 96, 632, 104], labels: true });
```

这两个调用使用发布面板示例的状态和坐标。用返回值的 `markup` 预览 SVG。单个状态用 `state`，图层选择用从顶到底的 `layers`。用 `states` 对照多个状态，或用 `tiles: true` 平铺图层，一次最多 16 项。对照和平铺分别调用，裁剪、编号和单实例渲染需要另行调用。编号最多 60 个，与返回的 `legend` 一一对应。

对照原稿和草稿，检查文字截断、遮挡、描边裁剪、对齐和状态是否清晰。区域检查用圆的包围盒和文本锚点，路径与嵌入式 SVG 没有自动边界。视觉结果以实际渲染为准。展示含内嵌 SVG 的文档时，使用隔离的图片上下文。
