# lloom Gallery 与 lloom-for-h5 实施计划

状态为提案。下文的包入口、注解扩展和 H5 命令都是拟议接口。第一版以 React 为例验证 Web 复用和跨语言语义。

## 交付目标

开发者在自己的 H5 项目中启动 Gallery，定位 Button.Disabled，查看设计、实现和两者的并排对照。切换到 Default 后可以点击真实按钮。刷新链接仍定位同一组件、状态和视图。用基础 Gallery 打开同一份稿件，仍能浏览 SVG、分层和源码，导出离线 HTML，全程无需安装 React 或运行项目代码。

- lloom 主仓库维护语言、SVG、Editor、基础 Gallery、插槽语义、参考设计稿和 Web 接口。Editor 本轮只验证读写保真。
- lloom-for-h5 是独立程序，维护开发服务器、项目注册入口、预览隔离、React 适配、扩展视图和相应设计稿。
- SwiftUI 等原生程序可按相同标识与行为自行布局。DOM、iframe、Vite 和 TypeScript 类型只属于 Web 实现。

## 首版约定

~~~lloom
@gallery("基础控件")
@implementation("Button")
region Button "按钮" (120, 40) {
  layer Base {
    rect bg (0, 0, 120, 40) { fill: #604bef radius: 8 }
    text label (46, 25) "确定" { size: 14 color: #ffffff }
  }
  layer Mask {
    rect mask (0, 0, 120, 40) { fill: #ffffff80 radius: 8 }
  }
  @args({"title":"确定","disabled":false})
  state Default "默认" { Base }
  @args({"title":"确定","disabled":true})
  state Disabled "禁用" { Base Mask }
}
~~~

- 组件定位使用项目相对声明路径与 Region ID，状态再加 State ID。无状态用空值，保留真实名为 Default 的 State。分组与显示名不参与定位。实现键单独解析，允许多个 Region 共用同一工厂。
- 保持现有 @gallery 发现规则。Region 可声明一次 @implementation，值为项目内非空逻辑键。State 可声明一次 @args，值为 JSON 对象，缺省为 {}。无状态组件也可用 {} 运行。首版每次只选用当前宿主的注册表。
- H5 项目显式注册 Button → 工厂。工厂将数据映射到组件 API，例如 title 转 children，事件和 Provider 由工厂补齐。注解不执行代码，不直接加载文件。
- 语法错误按 Core 原有文件诊断处理。语法合法但绑定重复、类型错误、工厂缺失或运行失败时，诊断限定到对应组件或状态，保留可用设计预览。无绑定沿用基础视图。
- 两个仓库共用同一组输入与预期结果。跨语言样例只校验定位、分组、实现键、参数和诊断，排除 SVG 字符串、DOM 结构及像素差异。

## PR 顺序与验收

### L1 · lloom · 提取基础 Gallery，无可见改动

1. 从 apps/gallery-web/src/project.js 提取 scanProject(files, readErrors) 到 packages/ui 的独立 gallery-catalog 入口。输入为项目相对路径和源码，输出为目录及诊断。保持无 DOM 依赖，复用现有 buildRegionPreview、导入解析及 Portal 对齐逻辑。
2. 从 apps/gallery-web/src/gallery.ts 提取 mountGallery、公共类型和基础样式，提供 @lonyi/lloom-ui/gallery 和 gallery.css。保留 GalleryNavigation、footer、update、destroy。目录选择、浏览器导航、离线文件生成继续由应用负责。
3. 更新 packages/ui/package.json、构建入口、样式产物、类型声明、应用和测试导入。验证 ESM、CJS、Node 扫描和浏览器消费。H5 通过 pnpm pack 生成的本地包联调，先准备同版本 Core、SVG 及其工作区依赖，避免直接引用主仓库 src 或提交绝对路径。

验收用 test/gallery.test.cjs 和现有 26 个应用设计状态核对目录、搜索、无状态、深链、源码、分层与离线导出。验证基础应用没有引入 React。

### L2 · lloom · 通用注解与索引，可和 L1 并行开发

1. 修改 packages/core/src/document.cjs 与 types.ts，统一 Region、State 注解读取与序列化，保留无参及字符串写法，增加严格 JSON 对象参数，允许嵌套数组和对象。同步处理词法、注释、错误位置、readSourceRegions 的 State 范围及注解。检查所有读取 argument 的调用者并先做类型收窄，记录公开类型扩大的兼容影响。
2. Core 仅处理语法。更新 docs/syntax 与 docs/annotations.md，增加 docs/gallery/protocol.md 及跨语言样例。Gallery 目录保留 Region 和 State 原始注解，H5 负责实现绑定语义。基础 Gallery 只解释 @gallery。
3. 覆盖解析 → 编辑 → 保存 → 重读、撤销重做、未知注解、旧稿、同名跨文件 Region 和无状态。用同一份设计在加入注解前后比对 SVG。用 Editor 实际编辑一个图层并重新打开，确认两个层级注解都在。

验收要求合法参数可往返，非法 JSON 给出位置，@gallery 对象参数产生明确诊断，其他有效组件仍可浏览。

### L3 · lloom · 发布第一个插槽 gallery.view

先在 docs/ui/slots.md 定义语义，再更新 packages/ui/docs/gallery.lloom 与 apps/gallery-web/docs/gallery.lloom 的参考状态。用无扩展、扩展已选中和扩展失败三个场景说明入口、空间和恢复方式。核对 panel.lloom 示例；Editor 无可见变化时保留原稿。第一版用文档和 Region 名称对应插槽，暂不增加 @slot 解析规则。

~~~ts
interface GalleryExtensionView {
  id: string
  label: string
  available(context: GallerySelection): boolean
  mount(container: HTMLElement, context: GallerySelection): () => void
}
~~~

- GalleryOptions.views 可选。GallerySelection 包含只读组件、可选状态、原始注解和对应的设计预览数据。宿主负责导航和选中状态，扩展只渲染分配给自己的内容区。
- 只在单状态详情和无状态详情显示。保留已有预览和源码路由，扩展用 view=implementation 或 view=comparison。拒绝重复和保留 ID。切状态时尽量保持视图，不可用或未知时回到预览。无扩展时布局和原链接不变。
- 切换选择、更新目录、销毁时先清理旧实例。扩展自行取消异步任务，过期响应不得写入新视图。挂载失败仍可切回预览。用假扩展测试生命周期、前进后退、重扫和无绑定降级。

### H1 · lloom-for-h5 · 独立启动与项目接入

新仓库当前只有 README。先搭建 TypeScript、Vite、React 示例和测试。建议首版目录如下。

~~~text
src/cli.ts                 启动项目开发服务器
src/catalog.ts             枚举文件与增量刷新
src/gallery.ts             挂载基础 UI 和扩展视图
src/preview/               独立预览页和消息类型
src/react/                 工厂注册与卸载
examples/react/            真实 Button、设计稿与注册入口
docs/gallery.lloom         H5 页面组合与异常状态
~~~

计划命令为 pnpm dev --project examples/react。由服务端读取指定项目内的设计稿，统一路径分隔符，忽略依赖、版本库、构建目录。只在开发者主动启动的可信项目内加载约定的 lloom.preview.tsx。先用 L1 的包跑通纯设计浏览，L2、L3 就绪后接真实视图。新仓库保持独立锁文件，不加入主仓库 workspace。

### H2 · lloom-for-h5 · React 实现与对照

1. H5 设计先覆盖实现、并排对照、未注册、运行错误和窄屏。使用主仓库发布的 Gallery 设计组件组合页面。对照视图左侧复用 SVG 预览，右侧复用同一个真实预览模块，窄屏上下排列。显示设计尺寸，Portal 不按触发器尺寸裁切。
2. 预览页内加载项目注册表和 CSS，React 工厂返回 ReactNode。父页面仅发送实现键、参数、选择标识和请求序号。握手后渲染，返回就绪或错误。校验消息来源、窗口和序号。切换时卸载旧 root，失败允许重试。iframe 用于隔离样式，仍只支持可信项目。
3. 设计稿变化重新扫描并保留有效选择，React 代码变化刷新预览。用 Button 验证状态重置，再用 CitySelect.Expanded 验证浮层、交互和切换后清理。不能直接构造的状态明确提示，不展示错误的默认状态。

验收时实际点击 Default 和 Disabled，确认事件触发与禁用行为，验证刷新深链、快速切换、移除注册、渲染抛错、恢复及基础 Gallery 离线浏览。H5 必须能从独立检出目录通过公开包入口运行。

## 合并与验证

建议先合 L1，随后合 L2 和 L3。H1 可立即搭脚手架，消费 L1 后验证包边界。H2 依赖 L2、L3、H1。首次跨仓联调通过后再确定包版本与发布顺序。

主仓库运行 pnpm test 和 pnpm run typecheck。每份改动的设计稿运行 node apps/cli/cli.cjs check <文件>，渲染相关状态并逐项对照真实宿主。H5 增加类型检查、构建、注册表单测和浏览器端流程测试。两边 PR 都附验证记录。

## 第二阶段

按实际需求增加 gallery.actions、gallery.inspector 和 gallery.bottomPanel。先用 Inspector 实现临时参数修改和重置，再用 BottomPanel 显示事件。保留基础稿件原值。Editor 注解表单、全状态多实例对照、其他框架、WASM 与原生宿主分别立项。
