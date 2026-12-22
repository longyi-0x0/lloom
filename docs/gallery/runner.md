# Preview Runner v1

一个实现工程通过 `lloom.package.json` 选择一个可执行程序。Host 负责解析设计、收集完整的应验范围、生成参考图和验收报告。Runner 在自己的运行环境构造组件，返回实际画面，按能力提供行为检查和实时窗口。实现 `describe`、`list`、`render` 和会话清理即可使用快照画廊。可参照 [Web Runner](../../packages/preview-web/src/web-provider.cjs)、[AppKit Runner](../../conformance/preview/swift/Runner.swift) 与[最小测试程序](../../test/preview-commands.test.cjs)。

## 工程配置

```json
{
  "version": 1,
  "name": "mobile-ui",
  "design": "../design",
  "runner": { "command": "./preview.sh", "args": ["--runner"] }
}
```

- 从当前目录或 `--package` 指定目录向上找最近的 `lloom.package.json`。配置所在目录是实现根，也是子进程工作目录。可选的 `version` 默认 1，`name` 默认取目录名。
- 必填的 `runner` 可以为 `"react"` 或 `{ "id": "react", "options": {} }`。按实现根向上寻找 `node_modules/.bin/lloom-preview-react`，再查 PATH。也可使用示例中的 command 和字符串数组 args，路径相对实现根。id 和 command 二选一。options 原样交给 Runner。Host 直接启动程序，无需拼接 Shell 命令。
- `design` 默认 `.`。本地目录用 `./`、`../` 或绝对路径表示。可省略设计工程配置，省略尺寸的 Region 仍需由最近的 [设计工程](../design-project.md) 提供视口。仅有设计工程时，在其目录执行 `lloom preview` 可浏览设计。
- 只有已信任的工程才能启动 Runner。列举实现也会启动进程。单纯打开 Design、读取设计输入或浏览离线报告不会启动 Runner。

### 设计包及地址

`design` 也可为已安装的包名，如 `@team/design`。从实现工程解析公开的 `@team/design/lloom.catalog.json`。在设计工程运行 `lloom design pack` 生成索引，可指定 `--output dist/lloom.catalog.json`。例如设计包可以这样公开索引。

```json
{
  "name": "@team/design",
  "version": "1.0.0",
  "files": ["components", "assets", "lloom.design.json", "dist/lloom.catalog.json"],
  "exports": { "./lloom.catalog.json": "./dist/lloom.catalog.json" }
}
```

索引形如 `{"version":1,"root":"..","files":["components/controls.lloom"]}`。root 相对索引文件所在目录，files 相对设计根。工具只生成索引，发布方需一并分发所列文件、导入、必要的配置和资源。索引限定可请求的文件。目录成员由 `@gallery` 决定，未收录的 Region 仍可通过明确地址检查。

Preview、CLI、MCP 和协议共用 `components/controls.lloom#Button`。文件部分始终相对设计根，使用正斜线，允许开头的 `./`，禁止绝对路径和 `..`。Region 使用声明 ID。分组、显示名、实现文件位置、组件导出名均不参与设计寻址。状态另传 ID，无状态为 null。条件、实际参数、尺寸、状态、依赖和参考图影响输入标识。

## 通信与生命周期

一轮命令使用一个子进程，批量处理多个状态。标准输入和输出为 UTF-8 的 JSON-RPC 2.0，每行一条完整消息。Host 发送整数 id，请求与响应按 id 关联。日志发 stderr。失败返回 `{"jsonrpc":"2.0","id":2,"error":{"code":-32000,"message":"Build failed"}}`。单个用例的错误保留在报告中。协议错误、超时或意外退出终止该连接。默认请求超时 10 秒，`--timeout` 可指定 1 到 60000 毫秒。

### 握手与索引

以下每对消息依次是 Host 请求和 Runner 响应。

```jsonl
{"jsonrpc":"2.0","id":1,"method":"describe","params":{"protocolVersion":1,"designRoot":"/work/design","options":{}}}
{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1,"id":"react","version":"0.3.0","capabilities":{"list":true,"render":true,"verify":true,"live":true}}}
{"jsonrpc":"2.0","id":2,"method":"list","params":{}}
{"jsonrpc":"2.0","id":2,"result":{"implementations":[{"id":"button","design":"controls.lloom#Button","states":["Disabled"],"source":{"file":"src/Button.lloom.tsx","line":4}}],"diagnostics":[]}}
```

- 每份实现 id 在本次索引内唯一，多个实现可指向同一设计。候选不唯一时指定 `--candidate`。source 可选，文件相对实现根。诊断包含 file、code、message 和可选 line。
- 显式 default state 和无状态组件可以直接使用基础实现。其他状态须列入 states。映射只说明具备运行入口，执行失败时不得退回默认态。
- Host 先确定设计范围，再按映射展开用例。删除实现或状态不会减少分母。

### 渲染与验证

```jsonl
{"jsonrpc":"2.0","id":3,"method":"render","params":{"implementation":"button","design":"controls.lloom#Button","snapshot":"v1","inputId":"sample","state":"Default","size":{"width":120,"height":40},"box":{"x":0,"y":0,"width":120,"height":40},"props":{"label":"确定"},"conditions":{},"events":[],"constraints":[],"output":"/tmp/preview-session","timeout":10000}}
{"jsonrpc":"2.0","id":3,"result":{"inputId":"sample","revision":"build-1","image":"button.png","environment":{"platform":"macOS"},"overflow":false}}
```

1. 按 `size` 布置实例，完成状态准备，等待画面稳定。按 `box` 采集白底 1× PNG，可能有负原点和浮层。例如 Modal 外框 120 × 40，展开时取景为 120 × 108。发生越界返回 overflow。image 是 output 内的相对文件名，Host 校验真实路径、PNG 格式和像素尺寸。图片在响应前写完。
2. 原样返回 inputId，并提供非空实现版本 revision。Host 使用同一设计快照、状态输入和参考图生成 inputId，拒绝过期结果。参考图由 Host 独立生成。可选 environment 记录平台、浏览器、设备倍率或操作方式。
3. 仅 `check`、`build` 在能力允许时追加 `verify`，参数与 render 相同。允许重新挂载，需复用同一版本和输入。示例响应如下。

```json
{
  "jsonrpc": "2.0",
  "id": 4,
  "result": {
    "inputId": "sample",
    "revision": "build-1",
    "events": ["submit"],
    "checks": [{ "assertion": "提交次数", "event": "submit", "expected": 1 }]
  }
}
```

events 只含验证阶段的回调。Host 重新计数。普通断言提供标量 observed 和 expected。可选 constraint 必须引用本次输入中的约束 ID。读取事件次数的 SDK 也可提供 eventReads，记录 phase、name 和 count。检查零次回调需要同一候选的正向事件证据。验收方依赖实现工程如实操作和报告事件。

### 实时预览和退出

`live` 接收 address、state、port、conditions、尺寸、参数以及 cases 数组。每项包括 implementation、design、state、size、props。返回本地地址 `{"url":"http://127.0.0.1:6100/"}` 或原生窗口信息 `{"type":"native"}`。进程保持运行。Host 结束时请求 `close`，Runner 释放资源、返回空对象并退出。输入流关闭也应退出。原生窗口关闭时可以主动退出。实时预览和验证各用独立会话，人工点击不会写入验收证据。
