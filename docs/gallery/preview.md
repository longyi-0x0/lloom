# 逐组件验收

设计工程用 `@gallery` 组织导航，用 Region、状态、事件和约束给出验收范围。实现工程配置一个 [Preview Runner](runner.md)，负责真实组件的渲染、交互与采集。lloom 用同一份设计生成参考图和输入标识，提供通用快照画廊和逐状态报告。

## 在实现仓库打开画廊

在仓库根执行 `pnpm install` 和 `pnpm build`。Web 快照还需 `pnpm exec playwright install chromium`。Swift 样例需要 macOS、AppKit 和 Swift 编译器。以下命令中的 react 可替换为 vue 或 swift。

```sh
cd conformance/preview/react
node ../../../apps/cli/cli.cjs preview --open
```

[React](../../conformance/preview/react/controls.lloom.tsx)、[Vue](../../conformance/preview/vue/actions.lloom.ts) 和 [Swift](../../conformance/preview/swift/Runner.swift) 使用同一[按钮设计](../../conformance/preview/controls.lloom)。React 工程的 `lloom.package.json` 只需 `{"design":"..","runner":"react"}`。独立项目安装 CLI 及对应 SDK，或按[启动协议](runner.md)配置自己的可执行程序。只在可信项目中执行命令。

| 命令 | 用途 |
| --- | --- |
| `lloom preview` | 打印本机快照画廊地址，选中组件后才采集实际图片。加 `--open` 打开浏览器 |
| `lloom preview list --missing` | 发现缺少的实现或状态。用 `--group` 限定分组 |
| `lloom preview inspect 'controls.lloom#Button'` | 查看设计源码、尺寸、约束、状态和候选实现位置 |
| `lloom preview render 'controls.lloom#Button' --state Disabled --format png > button.png` | 只输出真实实现的 PNG。用 `--all-states --output shots` 生成状态图与清单 |
| `lloom preview compare 'controls.lloom#Button' --output comparison.png` | 生成各状态的设计、实现、差异三栏图。指定目录可同时取得原图、报告和 HTML。无可对比的截图时返回非零，使用 `--json` 查看原因 |
| `lloom preview check --json` | 检查整个公开目录，支持直接指定组件。任一必验项缺失、失败或待复核时返回非零 |
| `lloom preview live 'controls.lloom#Button' --open` | 启动真实组件。React 和 Vue 使用独立页面，Swift 使用原生窗口 |
| `lloom preview build` | 在 dist/lloom 下生成 index.html、目录、图片和报告。加 `--single-file --output gallery.html` 交付单个离线文件 |

各命令可通过 `--package ./path/to/implementation` 选择工程。设计地址相对设计根，与实现源码所在目录无关。使用 `--width`、`--height`、`--condition theme=dark` 或 `--props '{"label":"保存"}'` 复现组件输入。prop 必须在设计中声明并匹配类型。未选状态时，render 取显式默认态或无状态入口，compare 展开全部状态。单独检查禁用态可能缺少同一实现提交成功的证据，建议对整个按钮运行 check。

快照画廊的实现一栏显示图片。组件状态之间复用已采集结果，点「重新采集」更新当前组件，刷新网页重新扫描目录。支持文件监听的本地工程在设计稿或常见源码文件变化后重载。实时预览需要 Runner 支持 live。自动验收时 Web Runner 使用浏览器操作，实时页面中的状态准备使用 DOM 模拟操作。

`render`、`compare` 仅执行状态准备和截图。支持 verify 的 Runner 在 check 和 build 时另行验证。build 的退出码表示能否生成产物，CI 的验收条件使用 check。报告的 visual.diffRatio 是超过设定容差的像素占比，maxChannelDelta 是最大的单通道色差，oneLevelPixels 统计最大通道差为 1 的像素数。后两项独立于阈值。声明非零容差时同时记录 `--tolerance-reason`。

MCP 提供 `lloom.preview.list`、`lloom.preview.inspect`、`lloom.preview.render`、`lloom.preview.compare` 和 `lloom.preview.check`。指定 package 和 address，用户授权在实现工程运行程序后传 `trustImplementation: true`。render 和 compare 成功时直接附带 PNG 图片，另有完整结构化报告。未提供图片时查看 cases 中的 mapping、execution 和 error。

## 跨语言交换 v1

由验收方导出设计输入，实现仓库用自己的程序读取 JSON、挂载组件并返回证据。下面以 macOS 为例。其他语言只需替换中间的编译和采集步骤。

```sh
node apps/cli/cli.cjs preview export './controls.lloom#Button' --root conformance/preview > design.json
swiftc conformance/preview/swift/{Button,NativePreview,main}.swift -o /tmp/button-preview
/tmp/button-preview local-build-1 < design.json > evidence.json
node apps/cli/cli.cjs preview check './controls.lloom#Button' --root conformance/preview --evidence evidence.json
```

省略地址可导出整个公开目录。设计 JSON 中的 `schemaVersion` 为 1，`components` 是分组、名称及状态目录，`cases` 按设计声明展开。每项包含设计地址 `design`、摘要 `snapshot`、状态 ID `state`（无状态为 null）、`size`、取景 `box`、参数、条件、事件、约束、白底 1× 参考图 `png` 和 `inputId`。图片为不带前缀的 Base64 PNG。取景包含可见浮层，原点可为负数。按 `size` 布置组件，按 `box` 采集。下面以占位值说明结果结构。

```json
{
  "schemaVersion": 1,
  "target": "macOS",
  "revision": "local-build-1",
  "environment": { "platform": "macOS" },
  "cases": [{
    "design": "./controls.lloom#Button",
    "state": "Default",
    "inputId": "原样返回该项的 inputId",
    "png": "实现截图的 Base64",
    "events": ["submit"],
    "checks": [
      { "assertion": "提交次数", "constraint": "state/Default:0", "event": "submit", "expected": 1 }
    ]
  }]
}
```

- 每次提交一个实现目标和版本。每个设计地址和状态最多一项。挂载失败可返回 `error`。实现溢出取景时报告 `overflow: true`。没有返回的组件或状态保留在验收分母中。
- 截图后执行操作。`events` 按回调发生顺序记录事件名。`checks` 中的事件次数由验收方重新计数，普通断言传入标量 `observed` 和 `expected`。可用 `constraint` 对应设计约束 ID。没有正向监听证据的零次事件检查保持未验证。验收方依赖实现仓库如实采集事件和执行断言。
- 验收方用相同设计根、范围、条件和尺寸复算参考图及输入 ID，再比较像素。字体或渲染环境变化也可能使参考图失效。建议在相同环境导出和复核，原生仓库可以在另一台设备上运行。重复项、过期输入、图片尺寸不一致都不能通过。原生路径目前面向独立组件，父级实例定位由 Web 适配器支持。
- `--evidence` 和 `--target` 互斥。前者只读取结果，后者启动 Web 实现。两条路径都生成 `report.json` 和离线 HTML。HTML 仅展示采集时的图片和断言，多个 Web 目标一起运行时可在报告中切换。

## Web 实现接入

在实现根内添加 `*.lloom.ts` 或 `*.lloom.tsx`。用 `@lonyi/lloom-react` 或 `@lonyi/lloom-vue` 的 `definePreview` 导出一个或多个具名对象。

```tsx
import { definePreview } from "@lonyi/lloom-react";
import { Button } from "./Button";

export const ButtonPreview = definePreview({
  design: "./controls.lloom#Button",
  args: { disabled: false },
  render: ({ args, props, emit }) => (
    <Button disabled={args.disabled} onPress={() => emit("submit")}>{props.label}</Button>
  ),
  states: {
    Disabled: {
      args: { disabled: true },
      async verify({ canvas, user, events, expect }) {
        const button = canvas.getByRole("button");
        await expect(button).toBeDisabled();
        await user.click(button);
        expect(events.count("submit")).toBe(0);
      },
    },
  },
});
```

- 工程模式下始终以设计根为基准。旧的显式 Web 目标模式下，以 `./` 或 `../` 开头的地址相对声明 Preview 的文件，分包地址可写成 `@team/design/controls.lloom#Button`，文件部分须列在设计包的公开 `exports`，并随设计导入和资源一起发布。
- `design` 和 `states` 的键供静态索引使用。用字符串字面量和对象字面量，在同一个模块中直接通过 SDK 的具名导入声明 Preview。
- 只有无状态 Region 和显式 `default state` 可以直接使用基础 Preview。其余状态用同名条目映射。空对象表示复用基础参数和渲染。
- `component` 用合并后的实现参数挂载真实组件。`render` 可以使用设计参数并连接回调。实现根的 `lloom.setup.ts(x)` 可导入全局样式、主题和 Provider。
- `play` 在截图前执行，适用于打开浮层、移动指针等准备操作。`verify` 在截图后执行。推荐等待每项浏览器操作和 DOM 断言。
- 在 `inspect` 输出中查约束 ID。用 `await checkConstraint(id, async () => { … })` 绑定对应操作和断言。直接调用 `verify` 记录行为结果。约束通过需要单独的断言证据。禁用等负向事件断言需要同一 Preview 的正向监听证据，通常用 `compare` 一起运行默认态和禁用态。

Vue 支持 TypeScript 组件和 [Vue 单文件组件](../../conformance/preview/vue/Action.vue) 的内联模板、script setup 与 scoped CSS。样例工具不加载项目的 Vite 插件或预处理器。自定义构建环境可提供独立 Runner。

## 显式目标与文件交换命令

旧入口适合离线证据、同次验收多个 Web 目标或定位父级实例。直接使用 Web 目标需安装 `@lonyi/lloom-preview-web`。

| 操作 | 用途 |
| --- | --- |
| `dev` | 从当前 Web 仓库启动实时画廊，仅 CLI 提供 |
| `export` | 输出与语言无关的设计目录、逐状态输入和参考 PNG |
| `list` | 列出 `@gallery` 目录、目标、映射和缺项。无需安装浏览器 |
| `inspect <地址>` | 读取一个 Region 的源码、状态、参数、事件、约束、版本和候选。地址可以指向未收录的组件 |
| `run <地址>` | 运行指定状态。省略 `--state` 时选择显式默认态或无状态入口 |
| `compare <地址>` | 逐状态挂载、采集并生成报告 |
| `check` | 检查公开目录中的全部组件与目标。必验项存在缺失、偏差待复核或失败时返回非零退出码 |
| `pack` | 为一个实现目录生成可独立分发的索引和浏览器产物，无需启动浏览器 |

`--target web=./packages/ui --target web=./packages/charts` 将两个实现根组成一个目标。候选不唯一时，使用 `--candidate` 选择 `inspect` 提供的完整 ID。用 `--condition`、`--width` 和 `--height` 复现设计输入。React、Vue 和同技术栈的不同实现都可以各自设为目标。

`lloom.preview` MCP 工具使用相同的 `action`、`root`、`address`、`state` 和 `targets`。`export` 和只读索引不会加载实现。指定 `evidence` 文件可独立验收其他仓库的采集结果。选择要执行的可信实现时提供 `trustImplementation: true`。例如 `targets: [{ name: "web", roots: ["/project/ui"] }]`。CLI 用显式目标选择启动浏览器。

旧的 --target Web 自动采集时，每个状态使用独立的浏览器上下文。运行器在同一页的左右画框渲染设计与真实组件，两边取景、DPR、背景和浏览器设置一致。从同一张截图取出两边像素生成差异图。报告记录输入、浏览器版本、构建内容摘要和差异范围。默认逐像素比较，差异交给复核。`--channel-tolerance` 和 `--max-diff-ratio` 可设置容差，同时用 `--tolerance-reason` 记录理由。

## 验收父画面中的组件

Preview 可以挂载带真实子组件的父级，再用 `--instance` 选择其设计实例。 `--selector` 指向实际画面中可唯一定位的元素。报告分别记录外框坐标和局部图像，包含该设计实例的浮层。同一次控件操作仍在截图后由父级的 `verify` 实际执行。

```sh
node apps/cli/cli.cjs preview run './gallery.lloom#GalleryView' \
  --root packages/ui/docs --target local=conformance/preview/gallery \
  --state Overview --instance GalleryView.Overview.content.Controls.items.Content.card7 \
  --selector '.card[href*="file=panel.lloom"][href*="region=Button"]' \
  --json
```

[Design 的浏览器画廊](../../apps/design/gallery/index.html)可直接打开目录，也可以从工作台左侧打开当前项目。[离线导出](../../apps/design/gallery/export.mjs)保留纯设计用途。当前画廊证据页展示已采集的实现。实时组件画廊从实现仓库启动。页面内组合由真实父级提供，框架插槽自动构造见[后续计划](../plan/component-fidelity.md)。

## 分发 Preview

构建实现包后运行：

```sh
lloom preview pack --root ./packages/design --target ui=./packages/ui
```

生成文件写入实现包的 `dist/lloom-preview`，随 `dist` 发布。原始 Preview 源文件可以留在开发工程。运行器使用索引中的源文件位置解释相对设计地址，打包后仍应保留设计文件本身和它的依赖。分包时将设计包列为 Preview 使用方可安装的依赖，并用公开子路径定位。

用 `--target release=./node_modules/@team/ui` 指定已安装的实现包。索引包含具名导出、设计地址和状态映射，执行时读取对应的预览产物及样式。源码与发布产物同时存在时使用同路径模块的源码。通过空项目安装打包产物的回归覆盖了仅 `import` 公开子路径和需要全局样式的浮层。
