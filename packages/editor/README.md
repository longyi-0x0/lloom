# @lonyi/lloom-editor

供浏览器、插件和其他宿主组合使用的无 DOM 编辑会话。

```ts
import { EditorSession } from "@lonyi/lloom-editor";

const session = new EditorSession(source, {
  onChange: next => updateSource(next),
}, {});
const { document, layers } = session.resolveDocument();
```

- `openRegion` 与 `setActiveState` 更新导航状态，宿主调用 `resolveDocument` 取得活动文档和图层。
- `selection` 和 `selectionTarget` 记录选区并生成补丁目标地址。
- `editLayers` 应用当前状态的图层修改。`createHistory` 执行补丁并提供撤销与重做。外部源码变化后，旧历史失效。
- `onChange` 把提交交给宿主处理。`setSource` 同步外部源码并清空选区。

Design Web 用会话连接画布、图层面板和属性检查器。持久化、界面布局与 DOM 生命周期由各宿主负责。
