# @lonyi/lloom-renderer-canvas

使用 Canvas2D 绘制 lloom 的 DisplayList。

```js
import { createCanvasRenderer } from "@lonyi/lloom-renderer-canvas";

const renderer = createCanvasRenderer(document.querySelector("canvas"));
renderer.render(drawing, { width: 400, height: 160, pixelRatio: devicePixelRatio });
```

普通绘制使用同步的 `render`。带内嵌字体或 PNG 的绘制可调用 `await renderer.renderWithResources(drawing)`。新绘制会使等待中的旧任务失效。卸载时调用 `renderer.dispose()`。`drawToContext(context, drawing, options)` 供已有画布和资源管理的宿主使用。

同一画布连续移动矩形或圆时，渲染器在可计算的区域内重绘。取景变化或独立透明度合成使用整帧重绘。编辑器维护 CSS 尺寸、设备像素比和 DOM 交互。
