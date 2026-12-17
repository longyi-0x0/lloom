# Gallery 协议草案

本版规定可跨运行环境传递的组件与状态数据。Core 负责[注解语法](../syntax/region.md#注解)。基础 Gallery 负责目录和设计预览。实现宿主识别引用的协议，并负责加载对应组件。

## 定位与发现

- 按[画廊注解](../annotations.md#画廊注解gallery)发现 Region。分组名称和显示名称都允许修改。
- 组件标识由项目内的声明文件路径和 Region ID 组成。路径使用 `/` 分隔。通过导入使用的 Region 仍指向原声明，在目录中只出现一次。
- 状态用组件标识加 State ID 定位。没有状态时，目录的 `states` 是空数组。单独定位无状态预览时使用空值，避免与真实的 `Default` 状态混淆。

## 绑定与状态输入

| 声明 | 位置 | 含义 |
| --- | --- | --- |
| `@gallery("基础控件/操作")` | Region | 加入分组。无参数的 `@gallery` 加入根目录 |
| `@implementation("react:./src/components/Button.tsx#Button")` | Region | 格式为 `协议:引用`，由对应宿主解析。多个 Region 可以引用同一组件 |
| `@args({"children":"确定","disabled":true})` | State | 构造当前状态所需的 JSON 对象 |

每种约定注解在相应声明上最多出现一次。基础 Gallery 在组件和状态的 `annotations` 中保留原始数据与声明顺序，仅校验 Region 上的 `@gallery`。未知注解不影响索引。

支持实现预览的宿主按以下顺序处理选择。

1. 没有适用的实现引用时展示设计。React 引用采用 `react:./项目相对路径#导出名`。路径相对于 Gallery 打开的项目根目录，默认导出使用 `#default`。
2. 每次选择状态都使用该状态的独立输入。未写 `@args` 或组件无状态时使用 `{}`。React 宿主将对象直接作为 props 传入。项目可通过导出的预览组件补充参数适配、回调和 Provider。
3. 切换状态时清除上一次预览的临时修改。某状态无法构造时给出原因，保留对应设计稿。

## 诊断范围

语法错误按文件报告。无效的分组路径、重复或类型错误的 `@gallery` 仅阻止当前 Region 加入目录。宿主遇到重复绑定、错误参数类型、模块缺失、导出缺失或运行失败时，保留基础预览，将诊断关联到对应组件或状态。其他文件和其他组件仍可浏览。

## 一致性样例

读取 [Button 源码](../../conformance/gallery/button/input.lloom.txt)，使用虚拟项目路径 `input.lloom` 扫描。样例使用额外的 `.txt` 后缀，避免扫描仓库时加入演示画廊。

将路径、ID、分组、实现引用、各状态的输入和诊断与 [expected.json](../../conformance/gallery/button/expected.json) 比较。Web 参考实现见 [gallery.test.cjs](../../test/gallery.test.cjs)。预览像素、控件布局和语言特定类型不参与这一比较。
