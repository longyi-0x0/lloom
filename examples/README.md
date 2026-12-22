# lloom 示例

按表中顺序阅读，或在 [Gallery](../apps/design/gallery/README.md) 中选择 `examples/` 目录查看编号示例。要查看发布面板，请选择 `packages/ui/docs/`。每个入口的 `@gallery` 用于[画廊分组](../docs/annotations.md#画廊注解gallery)。

| 入口 | 观察重点 | 动手试试 |
| --- | --- | --- |
| [01 山间日落](01-landscape.lloom) | [图元与绘制顺序](../docs/syntax/elements.md#图元和属性) | 把太阳移到两条山脊之后绘制，观察遮挡变化。 |
| [02 按钮状态](02-buttons.lloom) | [参数、图层与状态](../docs/syntax/region.md) | 将取消按钮的状态改为 `Primary`，保留原来的文字。 |
| [03 阅读卡片](03-reading-card.lloom) | [编组、内嵌 SVG 与文本框](../docs/syntax/elements.md) | 移动 `Book`，再把正文宽度从 336 改为 240，观察换行。 |
| [04 共享设计变量](04-imports/actions.lloom) | [具名导入](../docs/syntax/file.md#跨文件引用)与 [Token](../docs/syntax/tokens.md) | 修改 `Accent`，观察哪个按钮覆盖了默认背景色。 |
| [05 城市选择器](05-selector.lloom) | [普通图层与浮层](../docs/syntax/region.md#普通图层与浮层) | 比较收起、展开和负坐标提示三种状态的取景范围。 |
| [06 单程行程](06-trip.lloom) | [跨容器定位与渲染](../docs/syntax/rendering.md) | 移除出发城市的 `state: "Expanded"`，观察页面可见高度的变化。 |
| [07 本周活动](07-responsive.lloom) | [百分比、锚点与列栅格](../docs/responsive-coordinates.md) | 用 `render` 分别传入 `--width 540` 和 `--width 970`，比较卡片宽度和边距。 |
| [08 周末放映](08-schedule.lloom) | [行列栅格](../docs/responsive-coordinates.md#行列栅格) | 分别传入 `--height 620` 和 `--width 912`，观察跨行、跨列的场次如何变化。 |
| [09 播放控制](09-events.lloom) | [原生事件与别名](../docs/syntax/events.md) | 用 `resolveEvents` 比较 `Playing` 和 `Paused` 时同一按钮提供的事件名。 |
| [10 播放队列](10-constraints.lloom) | [文档说明与约束注解](../docs/annotations.md#约束注解) | 比较 `List` 与 `Detail`，找出返回事件同时携带的滚动位置和焦点要求。 |
| [11 创作者名片](11-slots.lloom) | [插槽与局部空间](../docs/syntax/region.md#插槽-slot) | 将第二张卡片的操作区改为 `Actions {}`，比较两张卡片的正文尺寸。 |
| [发布面板](../packages/ui/docs/panel.lloom) | 复用图表、按钮和指标卡片 | 比较 `Full`、`DashboardOnly` 和 `BackgroundOnly` 三种状态。 |

[Wave](wave/application.lloom) 是 Design 默认打开的音乐工程。选择 `examples/wave/` 目录可加载[工程配置](wave/lloom.design.json)，按页面或 Surface 浏览 11 张画板。详见[工作区说明](../apps/design/docs/README.md)。

## 检查与渲染

需要 Node.js 22 或更新版本。在仓库根目录运行 `pnpm install --frozen-lockfile` 和 `pnpm run build` 后，执行以下命令。将文件路径换成表中任一入口即可查看其他示例。

```sh
node apps/cli/cli.cjs check examples/02-buttons.lloom
node apps/cli/cli.cjs outline examples/02-buttons.lloom
node apps/cli/cli.cjs render examples/02-buttons.lloom > buttons.svg
node apps/cli/cli.cjs render examples/02-buttons.lloom --target Demo.Actions.submit > submit.svg
```

## 多文件示例

示例 04 从 [tokens.lloom](04-imports/tokens.lloom) 声明颜色、尺寸和文字，在 [button.lloom](04-imports/button.lloom) 中设置组件默认值，再由 [actions.lloom](04-imports/actions.lloom) 放置两个按钮。纯 Token 文件没有画布入口，通过导入它的文件检查和渲染。

示例 06 直接导入示例 05 的 `Select`。复制这两个示例时请保留相对路径。

## 比较状态与视口

```sh
node apps/cli/cli.cjs render examples/05-selector.lloom --state Default > closed.svg
node apps/cli/cli.cjs render examples/05-selector.lloom --state Expanded > open.svg
node apps/cli/cli.cjs render examples/05-selector.lloom --state Hint > hint.svg
node apps/cli/cli.cjs render examples/06-trip.lloom > trip.svg
node apps/cli/cli.cjs render examples/06-trip.lloom --viewport design > cropped.svg
```

选择器收起时为 256 × 40，展开后为 256 × 168。提示框向左伸出 40、向上伸出 64，完整预览为 296 × 104。

行程表单中，出发城市的菜单从 `(24, 132)` 开始，高 120。完整预览为 584 × 252。使用 `--viewport design` 时按 584 × 152 的原始画布裁剪，菜单只露出顶部 20 个单位。
