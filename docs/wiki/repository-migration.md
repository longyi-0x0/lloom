# 仓库迁移

[lloom-workspace](https://github.com/longyi-0x0/lloom-workspace) 使用 Git 子模块锁定各仓版本，从其根目录安装依赖并运行跨仓测试。

| 工作区位置 | 维护仓库 |
| --- | --- |
| `packages/` | [语言](https://github.com/longyi-0x0/lloom-lang)、[引擎](https://github.com/longyi-0x0/lloom-engine)、[SDK](https://github.com/longyi-0x0/lloom-sdk)、[共享 UI](https://github.com/longyi-0x0/lloom-ui) |
| `host/` | [Design](https://github.com/longyi-0x0/lloom-design)、[VS Code 插件](https://github.com/longyi-0x0/lloom-vscode)、[Codex 插件](https://github.com/longyi-0x0/lloom-codex) |
| `tools/` | [Preview](https://github.com/longyi-0x0/lloom-preview)、[CLI](https://github.com/longyi-0x0/lloom-cli)、[MCP](https://github.com/longyi-0x0/lloom-mcp) |
| `skills/` | [三个通用技能](https://github.com/longyi-0x0/lloom-skills)，各宿主专用技能随插件维护 |

Preview 的验收报告通过 UI 的浏览器画廊入口注册展示视图。Design、Preview、CLI 和 MCP 都从 SDK 的 Project 包获取工程配置。MCP 的指南读取技能仓发布的参考文档。组件验收协议和 React、Vue、Swift 样例随 Preview 维护。

旧仓保留拆分前的代码和历史文档，发布工作流可手动触发。新代码在相应的独立仓库维护。新版下游包发布后，单独检出时可从 npm 安装依赖。
