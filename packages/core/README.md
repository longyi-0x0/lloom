# @lonyi/lloom-core

lloom DSL、文档模型、对象查询和补丁提案。提供 ESM、CommonJS 和 TypeScript 声明。浏览器宿主需提供标准文本编码和 Web Crypto。

```js
import { readDocument, outline, revision, proposePatch } from "@lonyi/lloom-core";
import { renderPlan } from "@lonyi/lloom-renderer-svg";

const source = "region App (240, 100) { layer Main { rect box (0,0,40,20) } }";
const document = readDocument(source);

console.log(outline(document, {}));
const { markup } = renderPlan(document);
const proposal = await proposePatch({
  source,
  baseRevision: await revision(source),
  operations: [{ op: "update", target: "App.Main.box", dx: 10 }],
});
```

- `readDocument` 验证并解析 DSL，`writeDocument` 输出规范文本。
- 从 0.11.0 起，`region.events` 保存可选的[事件声明](../../docs/syntax/events.md)。`resolveEvents(region, stateId?)` 返回当前生效的绑定及对外名称 `name`。宿主负责派发事件并解释 `annotations`。
- 每个 Region 可声明一个 `default state`。省略显式状态时，`resolveStateId`、`resolveStateLayers` 和 `resolveEvents` 采用该默认状态。
- `layoutRegion(region, width, height)` 计算指定尺寸下的局部几何信息。`layoutInstance(definition, instance)` 根据实例宽高和 `scale` 选择局部画布。元素的 `coords` 保持数值数组，`coordRules` 记录[响应式坐标](../../docs/responsive-coordinates.md)以便重新布局和写回。
- 从 0.10.0 起，`Region.grid` 更名为 `Region.col`，新增 `Region.row`。两者都是可选的 `[数量, 单侧边距, 间距]`。源码中的 `grid` 声明改写为 `col`，`c` 和 `r` 分别对应 `CoordinateRule.kind` 的 `"column"` 和 `"row"`。
- `minSize` 和 `maxSize` 是可选的宽高二元组，未限制的轴在源码中写 `_`，在模型中为 `null`。`check(document, target, { width, height })` 可检查临时尺寸下的越界及嵌套实例，省略目标时使用入口 Region。
- `readDocuments` 解析导入并返回当前文件声明的全部 Region，每个结果都包含渲染所需的文档定义。`readSourceRegions` 只解析语法，返回本地 Region（含通用 `annotations` 列表）、状态和事件的原文偏移范围，供各 App 声明索引和源码展示使用。
- `outline`、`query`、`inspect`、`read`、`referenceMap`、`check` 提供结构、局部源码、引用和诊断。可用 `DocumentOptions.resolveImport` 由宿主解析具名导入（详见 [Extension API](../extension-api/README.md)）。
- `proposePatch` 校验原稿 revision 并返回修改后的正文和操作概要。宿主负责确认、写入和冲突检测，可传入同步 SVG 验证函数。

SVG 渲染请使用 [Renderer SVG](../renderer-svg/README.md)（`@lonyi/lloom-renderer-svg`）。

## 宿主提供画布尺寸

显式声明的宽高优先。对当前条件下选中且省略宽高的 Region，Core 同步调用 `resolveRegionSize(region, moduleId)`。宿主可以直接按 ID 取值，无需注解。

```js
import { readDocument, writeDocument } from "@lonyi/lloom-core";

const options = {
  id: "home.lloom",
  resolveRegionSize(region, moduleId) {
    if (moduleId === "home.lloom" && region.id === "Home") {
      return { width: 390, height: 844 };
    }
  },
};
const home = readDocument("region Home { layer Main {} }", undefined, options);
console.log(home.width, home.height); // 390 844
console.log(writeDocument(home, options)); // 保留 region Home { ... }
```

- `region` 提供声明时的 `id`、可选的 `name` 和 `description`，以及 `annotations` 数组。`moduleId` 为入口的 `options.id`（默认 `<入口>`）或 `resolveImport` 返回的模块 ID。导入重命名发生在此回调之后。
- 宽高都须为正的有限数值，并满足 `minSize` 和 `maxSize`。缺少回调、回调返回 `undefined`、返回无效宽高或抛出异常时，Core 报告行号与 Region ID。提供 `onRegionSizeError(error, moduleId)` 可收集这类错误并跳过对应声明。尺寸范围、引用等校验仍会执行。
- `readSourceRegions` 只读取语法，用 `inheritedSize: true` 标记省略尺寸的声明。编辑或生成补丁时沿用读取时的 `DocumentOptions`。对已解析的独立文档，`writeDocument` 未收到回调时会复用已有尺寸进行校验。

从 0.8 迁移时，将 `DocumentOptions.devices` 换成 `resolveRegionSize`，将 `onDeviceError` 换成 `onRegionSizeError`。原有的 `readDesignProject`、`DesignProject` 和 `ProjectDevice` 已移至[应用层](../../docs/design-project.md#宿主解析画布尺寸)，Core 0.9 不再导出这些接口。

文档模型、查询、渲染和补丁逻辑来自 longyi 的 Obsidian 仓库，基线提交为 `1ab8127b22b73e9e26891ecdc27d819580e3729c`，原路径为 `plugins/local-fd-view/`，经授权按 MIT 条款分发。

## 插槽与实例布局

[插槽语法](../../docs/syntax/region.md#插槽-slot)把填充保留在调用方，避免展开后丢失源码归属。`Region.slots` 记录默认 Region 或空值，`Element.slot` 标记放置位置，调用方实例的 `fills` 保存内联元素或具名 Region 及参数。`inspect` 返回声明的默认 Region 名称或空值，并将内联填充摘要为元素数。查看完整内容用 `read` 读取调用方实例。

遍历时先对放置点调用 `resolveSlot(region, item, fills)`，再用其 `inline` 或按 `type` 查到的定义调用 `layoutInstance`。内联内容没有独立的默认尺寸，百分比和锚点留到放置时在副本上求值。编辑时通过调用方实例替换内联块，当前定义路径不支持直接编辑内联块中的单个元素。独立 Region 仍可在原定义中编辑。

[名片示例](../../examples/11-slots.lloom)在 400 和 520 宽的入口上分别给正文 328 × 120 和 448 × 120 的空间，按钮宽度同步变化。两种宽度均已通过 CLI 渲染核对。见[插槽回归测试](../../test/slots.test.cjs)。
