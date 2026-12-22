# 组件 Preview 接入规范

本文保留 Web 接入方案的设计依据。当前工程配置和跨语言通信见 [Runner v1](../gallery/runner.md)，命令和验收流程见[逐组件验收](../gallery/preview.md)。下文的 TypeScript 导出、npm 包解析、DOM 操作和浏览器打包仅适用于 Web 接入。原生实现可参考 [AppKit 样例](../../conformance/preview/swift/Runner.swift)。

| 谁维护 | 写在哪里 | 决定什么 |
| --- | --- | --- |
| 设计者 | `*.lloom` | 用 `@gallery` 收录、分组，用 Region 和 State 命名节点，定义预期画面、事件和约束 |
| Web 实现者 | `*.lloom.ts`、`*.lloom.tsx` | 每个具名导出声明设计地址、真实组件、参数、操作和检查 |
| 验收方 | CLI、MCP 共用设计索引和结果比较 | 选择设计范围和实现目标，生成待验收项，分别报告缺失、差异和证据 |

`lloom.design.json` 继续定义[设计工程](../design-project.md)。实现工程的 `lloom.package.json` 选择设计来源和 Runner。Web 包在 `package.json` 中管理依赖，在 Preview 中声明设计地址和框架参数。Core 继续按普通注解保留未知名称。

## 从一个按钮开始

把仓库的[按钮样例](../../conformance/gallery/button/input.lloom.txt)作为 `controls.lloom`。它在「基础控件 / 操作」分组下声明了按钮 `Button`，默认文案“确定”，有默认和禁用两个状态。假设 `Badge` 是另一个文件中的无状态组件。下面一个模块提供两个独立的入口。

```tsx
// src/controls.lloom.tsx
import { definePreview } from '@lonyi/lloom-react'
import { Button, Badge } from './controls'

export const ButtonPreview = definePreview({
  design: './controls.lloom#Button',
  args: { disabled: false },
  render: ({ props, args, emit }) => (
    <Button disabled={args.disabled} onPress={() => emit('submit')}>
      {props.label}
    </Button>
  ),
  states: {
    Default: {
      async verify({ canvas, user, events, expect }) {
        await user.click(canvas.getByRole('button'))
        expect(events.count('submit')).toBe(1)
      },
    },
    Disabled: {
      args: { disabled: true },
      async verify({ canvas, user, events, expect }) {
        const button = canvas.getByRole('button')
        expect(button).toBeDisabled()
        await user.click(button)
        expect(events.count('submit')).toBe(0)
      },
    },
  },
})

export const BadgePreview = definePreview({
  design: './status.lloom#Badge',
  component: Badge,
})
```

`BadgePreview` 展示最短路径。按钮的 `Default` 可以用基础渲染，这里显式列出它是为了检查点击。删掉 `Disabled` 后，左侧仍有「禁用」，该目标的状态映射覆盖变为 1/2。删掉整个 `ButtonPreview` 后，按钮仍在目录里，显示缺实现。改分组或中文显示名不会破坏关联。

## 同包、分包与多技术栈

| 组织方式 | Preview 的 `design` | 解析基准 |
| --- | --- | --- |
| 同包或本地文件 | `./controls.lloom#Button` 或 `../docs/controls.lloom#Button` | 声明 Preview 的源文件所在目录 |
| 工作区依赖或已发布的设计包 | `@team/design/controls.lloom#Button` | 从该源文件所在包解析已安装依赖的公开子路径 |
| React、Vue 分别维护 | 两边写同一设计地址 | 各自解析依赖，比较前核对实际设计版本和内容 |

设计包可以只发布设计，也可以同时提供组件代码。下面是独立包的 `package.json` 示例。将相对导入、图片和字体等实际资源一并纳入发布内容。

```json
{
  "name": "@team/design",
  "version": "1.0.0",
  "files": ["lloom.design.json", "components", "assets"],
  "exports": {
    "./lloom.design.json": "./lloom.design.json",
    "./*.lloom": "./components/*.lloom"
  }
}
```

实现包只在开发验收时用到设计包，可将它列为开发依赖。使用工作区依赖或安装发布版本均可。分发预览时，构建工具按需生成独立索引和预览产物，另行验证下游能取得设计资源。生产组件入口不导入 Preview。

Vue 模块可独立选择组件、属性名、默认插槽和事件名。下面用同一份按钮设计，展示与 React 相反的布尔输入。此例只提供状态和事件接线，行为检查仍待执行。

```ts
// src/actions.lloom.ts
import { definePreview } from '@lonyi/lloom-vue'
import { h } from 'vue'
import { Action } from './actions'

export const Confirm = definePreview({
  design: '@team/design/controls.lloom#Button',
  args: { enabled: true },
  render: ({ props, args, emit }) =>
    h(Action, { enabled: args.enabled, onActivate: () => emit('submit') },
      { default: () => props.label }),
  states: { Disabled: { args: { enabled: false } } },
})
```

### 地址解析与身份

1. 要求 `design` 是含文件和 Region ID 的静态字符串。先分离 `#Button`，只将文件部分交给路径或包解析器。读取文件后用 Core 定位 Region。不要对整串地址执行 JS 导入。见[工作区实测](../wiki/component-gallery.md#跨包设计地址验证)。
2. 相对路径基于原始模块，打包后仍须保留原来源。包路径遵循公开导出，解析后按实际声明文件归一化。找不到文件、未公开子路径、缺 Region 或条件无法确定时，报告原地址和导出位置。不能按文件名、同名导出或唯一依赖猜测。v1 先限定为一个未转义的 `#` 分隔符，含歧义的地址给出诊断。
3. 设计身份由工程或所选设计根、声明文件相对路径、Region ID 组成。条件、实例路径、外框和状态属于本次输入。组件导入别名追溯到原声明。设计快照记录实际包版本和内容摘要，包含影响结果的依赖。
4. 实现身份由实现根、Preview 模块相对路径和具名导出组成，另记版本或工作区摘要。框架名仅用于选择适配器。一个目标可选择多个实现包，同一框架也可有多个目标。
5. 同一设计允许多个 Preview。保留所有候选，按导出区分。验收范围明确指定的候选分别检查。需要唯一实现却未选定时列出候选，不能按扫描顺序选择。缺少对应设计输入的变体可浏览，不计入通过数。切换实现时若解析出的设计版本或内容不同，分开展示并提示基准差异。

## SDK 约定

每个框架 SDK 暴露 `definePreview`、`defineSetup` 和 `Preview` 类型。以下是作者侧字段约定。框架适配器负责具体组件类型、属性推导、原生节点和挂载方式。

| 字段 | 使用规则 |
| --- | --- |
| `design` | 必填。只定位 Region，状态单独映射 |
| `component` | 与顶层 `render` 二选一。直接用合并后的 `args` 挂载真实组件 |
| `render` | 自定义渲染，接收 `{ props, slots, args, state, emit }`。把设计值接到实际组件 API |
| `args` | 实现侧参数，按属性名浅合并，状态值优先。不能改写设计基准 |
| `states` | 以设计 State ID 为键。每项允许 `args`、`render`、`play`、`verify` |
| `play` | 截图前执行真实操作，使实现进入目标状态 |
| `verify` | 截图后验证行为，保留断言和事件证据 |

建议首版状态级 `render` 替换基础渲染，`play` 和 `verify` 各自优先用状态级函数，缺省才用同名顶层函数。操作上下文提供 `canvas`、`user`、`events` 和 `expect`。不隐式叠加两次操作。共用步骤可以抽成普通函数。

### 状态与实例

- 无状态时运行一次基础 Preview，状态记为 `null`。只有显式 [default state](../syntax/region.md#默认状态) 能自动使用基础 Preview。名为 `Default` 的普通状态不享有此规则。有状态但没有默认声明时，每个命名状态都需映射。
- 其余状态需要显式条目，`{}` 表示明确复用基础渲染。缺少条目报告未覆盖，多余键诊断到导出和状态。映射存在只说明可以尝试执行，无法达到状态时禁止回退截图。
- 状态由设计选择图层和浮层。实现可通过参数、真实操作或自定义渲染进入对应画面。悬停可用 `play: async ({ user, canvas }) => user.hover(canvas.getByRole('button'))`。直接设置展开属性无法证明点击展开和焦点恢复已通过。
- 文案、主题、尺寸和插槽属于输入。先复用设计定义或调用处的实际值，避免将「带图标」「长文案」再造为设计状态。尺寸改变不隐式切换状态。
- `props` 和 `slots` 分别承载解析后的设计参数和真实框架内容。保留插槽的省略、显式空、内联和具名填充语义。首版由实现方显式提供真实内容，无法还原时报告依赖缺失或未验证。禁止用设计 SVG 代替真实子组件。详见[跨技术栈插槽](component-bindings.md#插槽如何跨技术栈)。

### 可选的全局环境

在实现根的 `lloom.setup.tsx` 引入全局样式、主题、路由或 Provider。无此文件使用默认环境。它不注册组件或维护目录。

```tsx
import { defineSetup } from '@lonyi/lloom-react'
import { ThemeProvider } from './src/theme'
import './src/global.css'

export default defineSetup({
  wrap: children => <ThemeProvider>{children}</ThemeProvider>,
})
```

## 索引与运行器

从 Design 打开时，以当前设计工程为目录来源，只浏览设计。从实现包启动时，通过显式地址找到关联设计，按设计工程分别列出完整目录。若没有可解析的引用，仍可手动打开设计根检查缺失。设计包不反向扫描依赖它的项目。

以下是宿主与适配器的职责边界，具体方法签名由首版原型验证。作者无需手写中间格式。

| 阶段 | 输入和输出 |
| --- | --- |
| 建设计目录 | 对选定的设计根独立扫描。生成公开树、声明索引、状态和诊断。先确定验收范围，包括预期存在但未连接的实现目标 |
| 建实现索引 | 只在选定的实现根扫描 `**/*.lloom.ts` 和 `**/*.lloom.tsx`，排除依赖、版本库和构建输出。静态识别 SDK 的 `definePreview` 具名导出，提取来源、设计地址、适配器和状态键。动态不可判定项给诊断，禁止执行模块来生成目录 |
| 关联 | 按声明身份将候选挂到设计节点，再展开目标、实例和状态。未收录的 Region 可直接定位或纳入任务。缺实现、缺状态、地址失效和多候选分别处理 |
| 挂载 | 只在已连接的可信实现环境中加载所选模块和可选 setup。框架适配器按导出挂载，提供取景范围、事件观测、取消和销毁能力 |
| 采集 | 两侧采用同一外框、条件和资源。执行 `play`，等待字体、资源、数据和渲染稳定，确认目标状态可采集，记录设计图和实现图。浮层纳入取景 |
| 验证与清理 | 截图后执行 `verify`。区分准备阶段和验证阶段的事件。无论成功、失败、取消或超时都卸载并释放资源，切换选区后丢弃旧响应 |
| 比较 | 独立比较器读取同一基准和采集证据，生成[验收报告](component-fidelity.md#验收报告)。真实组件运行、图像比较与行为断言分别记结果 |

每个状态重新挂载。事件必须来自真实组件的回调或可观测输出，`emit` 用于接线。验证「没有提交」前要确认监听有效、目标正确且确实尝试过操作，例如同一接线下先有默认态点击的正向证据。没有监听时零条记录不能判通过。真实操作造成的后续状态另行采集，不能覆盖操作前截图。

只浏览设计、打开分享链接或离线 HTML 时不加载实现代码。索引器允许 React 和 Vue 共用 TypeScript 解析，挂载和卸载由各框架分别处理。其他语言使用自身工具链，以设计输入 ID 关联采集证据。
