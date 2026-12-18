# @lonyi/lloom-scene

将 lloom Document 编译成可序列化的场景快照。编译无需 DOM 或 SVG 渲染器。

```js
import { readDocument } from "@lonyi/lloom-core";
import { compileScene } from "@lonyi/lloom-scene";

const doc = readDocument("region Card (100, 40) { layer Base { rect bg (0, 0, 100%, 40) {} } }");
const scene = compileScene(doc, { width: 200 });
console.log(scene.children[0].children[0].bounds); // [0, 0, 200, 40]
```

`compileScene(document, options?)` 接收可选的 `width`、`height` 和 `state`。也可单独提供已布局的 `layers`，顺序沿用 Core 的顶层优先约定。输出的 `children` 和 `portals` 均按绘制顺序排列，先绘制普通内容，再绘制浮层。局部取景的 `bounds` 只指定初始范围，浮层仍会扩展它。

实例与浮层将局部 `clip` 映射到父空间的 `frame`。组通过 `offset` 平移。节点 `id` 包含实例路径，`source` 指向定义中的位置。消费方应将场景视为只读快照，编辑时更新源码并重新编译。数据结构尚未冻结为跨版本交换协议。
