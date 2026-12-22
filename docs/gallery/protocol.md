# Gallery 设计目录协议

本版规定可跨运行环境传递的组件与状态数据。Core 负责[注解语法](../syntax/region.md#注解)。基础 Gallery 负责目录和设计预览。实现工程通过 [Runner v1](runner.md) 返回真实组件截图，lloom 提供通用快照画廊。实现方可选提供实时预览，也可按[跨语言交换协议](preview.md#跨语言交换-v1)离线交付证据。

## 定位与发现

- 按[画廊注解](../annotations.md#画廊注解gallery)发现 Region。分组名称和显示名称都允许修改。
- 组件标识由项目内的声明文件路径和 Region ID 组成。路径使用 `/` 分隔。通过导入使用的 Region 仍指向原声明，在目录中只出现一次。
- 状态用组件标识加 State ID 定位。没有状态时，目录的 `states` 是空数组。单独定位无状态预览时使用空值，避免与真实的 `Default` 状态混淆。

## 设计数据与实现边界

- `@gallery("基础控件/操作")` 将 Region 加入分组。无参数的 `@gallery` 加入根目录。基础 Gallery 仅校验这个标记，在组件和状态的 `annotations` 中按声明顺序保留原始注解。
- 目录给出路径、Region、状态、源码位置、说明、预览和诊断。状态保留 `default` 标记及自身约束。状态控制设计图层、浮层和对应事件的适用范围。无法据此推导框架参数。
- 获取实例输入时需要回到设计文档和调用处，按当前条件读取实际尺寸、参数、插槽、状态、事件和约束。目录里的独立预览不会包含所有调用位置。
- 基础 Gallery 不从稿件加载代码。现有 [gallery.view](../ui/slots.md) 允许宿主在无状态或单状态详情注册视图，切换时取消旧任务。组件级多状态对照、目标切换和覆盖统计见[画廊计划](../plan/component-fidelity.md)。

## 诊断范围

语法错误按文件报告。无效的分组路径、重复或类型错误的 `@gallery` 仅阻止当前 Region 加入目录。接入实现的宿主应保留基础预览，把地址无效、候选未选定、导出缺失或运行失败等诊断关联到相应组件、状态或实现来源。其他文件和其他组件仍可浏览。

## 一致性样例

读取 [Button 源码](../../conformance/gallery/button/input.lloom.txt)，使用虚拟项目路径 `input.lloom` 扫描。样例使用额外的 `.txt` 后缀，避免扫描仓库时加入演示画廊。

将路径、ID、分组、状态 ID、默认标记、状态注解和诊断与 [expected.json](../../conformance/gallery/button/expected.json) 比较。Web 参考实现见 [gallery.test.cjs](../../test/gallery.test.cjs)。预览像素、控件布局和语言特定类型不参与这一比较。
