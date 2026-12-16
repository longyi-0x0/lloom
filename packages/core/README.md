# @lonyi/lloom-core

Lloom DSL、文档模型、对象查询和补丁提案。提供 ESM、CommonJS 和 TypeScript 声明。浏览器宿主需提供标准文本编码和 Web Crypto。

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
- `readDocuments` 解析导入并返回当前文件声明的全部 Region，每个结果都包含渲染所需的文档定义。`readSourceRegions` 只解析语法，返回本地 Region（含通用 `annotations` 列表）和状态的原文偏移范围，供各 App 声明索引和源码展示使用。
- `outline`、`query`、`inspect`、`read`、`referenceMap`、`check` 提供结构、局部源码、引用和诊断。可用 `DocumentOptions.resolveImport` 由宿主解析具名导入（详见 [Extension API](../extension-api/README.md)）。
- `proposePatch` 校验原稿 revision 并返回修改后的正文和操作概要。宿主负责确认、写入和冲突检测，可传入同步 SVG 验证函数。

SVG 渲染请使用 [Renderer SVG](../renderer-svg/README.md)（`@lonyi/lloom-renderer-svg`）。

文档模型、查询、渲染和补丁逻辑来自 longyi 的 Obsidian 仓库，基线提交为 `1ab8127b22b73e9e26891ecdc27d819580e3729c`，原路径为 `plugins/local-fd-view/`，经授权按 MIT 条款分发。
