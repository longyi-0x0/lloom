# @lonyi/lloom-tools

协议无关的 Lloom 工具契约与注册表，定义工具名称、描述、输入输出 JSON Schema 与执行接口。可在无平台依赖的环境中使用。

## 提供的工具定义（`toolDefinitions`）

`toolDefinitions` 导出 8 个标准工具的契约：

- `guide`：获取最小可运行 `.lloom` 模板、验证步骤与文档链接。
- `outline`：获取文档结构大纲、对象路径 `target` 与 `revision`。
- `inspect`：读取目标对象的属性与分段源码。
- `query`：按条件检索文档对象。
- `check`：检查当前文件或提案草稿的诊断问题。
- `render`：渲染当前文件或提案草稿（支持单状态、状态分页对照与图层过滤）。
- `propose`：提交 1 至 100 个有序 `Operation` 生成局部补丁提案。
- `apply`：在用户授权后将有效提案写回文件。

JSON Schema 描述工具边界的数据；补丁操作字段的具体语言含义仍由 `@lonyi/lloom-core` 的 `Operation` 与核心校验定义。

## 注册与调用（`ToolRegistry`）

```ts
type ToolHandler = (input: ToolObject) => ToolObject | Promise<ToolObject>;
```

- `registry.register(definition, handler)`：注册工具实现（拒绝重名注册）。
- `registry.get(name)` / `registry.list()`：发现已注册的工具契约。
- `await registry.invoke(name, input)`：分发调用（拒绝未知工具）。

直接调用注册表时由调用方和处理器负责校验；若通过 [MCP 包](../mcp/README.md) 暴露服务，MCP 适配层会自动按 Schema 校验输入与输出。
