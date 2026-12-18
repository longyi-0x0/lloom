# @lonyi/lloom-drawing

将 Scene Graph 编译为通用二维绘制指令。绘制指令带有明确的逻辑坐标、变换与样式，可直接用于 SVG、Canvas2D 或独立渲染器。

```js
import { readDocument } from "@lonyi/lloom-core";
import { planScene } from "@lonyi/lloom-scene";
import { compileDrawing, encodeDrawing } from "@lonyi/lloom-drawing";

const doc = readDocument("region Card (200, 80) { layer Main { rect bg (0,0,200,80) { fill: #5346aa } } }");
const { scene, box } = planScene(doc);
const drawing = compileDrawing(scene, box);
console.log(encodeDrawing(drawing));
```

用 `decodeDrawing(json)` 验证外部文件，用 `validateDrawing(value)` 验证内存中的数据。`createDrawingCompiler()` 为一组连续编译复用输入场景中的图元指令。场景和绘制指令按只读快照使用。

协议见 [Drawing Protocol v1](../../spec/drawing/v1/README.md)。
