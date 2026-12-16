# Lloom 核心语法

一个 `.lloom` 文件可以声明多个 Region。每个 Region 定义一块画布，普通图层 `layer` 和浮层 `portal` 并列写在画布内。两者都能容纳图元、编组和实例，状态 `state` 按 ID 选择其中的成员。

## 语法导航

| 层级 | 阅读 |
| --- | --- |
| 文件 | [书写约定](file.md#书写约定)、[跨文件引用](file.md#跨文件引用)、[Token 设计变量](tokens.md) |
| Region | [画布与参数](region.md#画布与参数)、[注解](region.md#注解)、[普通图层](region.md#普通图层-layer)、[浮层](region.md#浮层-portal)、[状态](region.md#状态与绘制顺序) |
| 图层与浮层内的元素 | [图元和属性](elements.md#图元和属性)、[文本框](elements.md#文本框)、[编组](elements.md#局部编组)、[Region 实例](elements.md#region-实例) |

从[入门示例](#入门示例)开始编写和渲染按钮。要让菜单或提示框越过祖先容器，同时保留 Region 的设计尺寸，参见[选择器示例与渲染](rendering.md)。

## 入门示例

将下面的内容保存为 UTF-8 编码的 `buttons.lloom`。入口 `Demo` 放置两个 `Button` 实例。它们共用一个定义，分别选择不同的状态和文字。

```lloom
region Demo (280, 68) {
  layer Actions "操作区" {
    Button cancel (12, 16, 120, 36) { label: "取消" state: "Secondary" }
    Button submit (148, 16, 120, 36) { label: "提交" state: "Primary" }
  }
}

region Button (120, 36) {
  prop label = "确认"

  layer Caption "文字" {
    text caption (60, 23) label {
      size: 14 weight: 600 align: center color: #ffffff
    }
  }
  layer Brand "主色背景" {
    rect surface (0, 0, 120, 36) { fill: #604bef radius: 8 }
  }
  layer Neutral "中性背景" {
    rect surface (0, 0, 120, 36) { fill: #50576c radius: 8 }
  }

  state Primary "主要按钮" { Brand Caption }
  state Secondary "次要按钮" { Neutral Caption }
}
```

在已构建的仓库根目录执行以下命令，确认无诊断后打开 `buttons.svg`。

```sh
node packages/cli/cli.cjs check buttons.lloom
node packages/cli/cli.cjs render buttons.lloom > buttons.svg
```

参见[完整示例目录](../../examples/README.md)和[编辑器自身设计稿](../../apps/design/docs/lloom.lloom)。
