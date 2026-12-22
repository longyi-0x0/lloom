# lloom 设计稿默认交付边界

## 默认规则

- 默认按页面和独立功能拆文件。大稿用同名文件夹收纳入口和各模块，通过相对路径导入。简单小稿可以保留单文件。文件数量由功能划分决定，一个场景也能拆分，单纯拆文件无需创建 `lloom.design.json`。
- `.lloom` 源稿是最终产物。预览、PNG 和 SVG 用于检查或按需提供证据，不生成 HTML 画廊来替代源稿。
- 按任务目标确定场景、示例、状态和流程范围，不把具体项目的页面数量或交互步骤写成通用限制。

详细执行规则见 [lloom-design 技能](../../skills/lloom-design/SKILL.md) 和 [设计与走查参考](../../skills/lloom-design/references/design.md)。
