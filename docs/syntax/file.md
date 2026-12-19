# 文件与书写约定

核心和 CLI 已支持本页语法。基础写法见[核心语法](README.md)。

## 文件入口与声明

文件中的第一个 [Region](region.md) 是入口。文件也可以只声明 [Token](tokens.md)，没有画布入口。

## 书写约定

### 标识符与对象路径

- 标识符可用中文、英文字母或下划线开头，后续也可使用数字和连字符。同一模块中同时参与绑定的 Region ID 必须唯一。[条件注解](../annotations.md#条件注解)允许互斥选项各自声明同名 Region。
- 普通图层与浮层在所属 Region 内共用一组 ID。状态 ID 在所属 Region 内唯一，同一图层、浮层或编组的直接子元素 ID 不能重复。
- 元素 ID 可以省略。需要通过对象路径定位时，建议给元素命名，例如 `Demo.Actions.submit`。[事件声明](events.md)中使用相对于当前 Region 的路径，如 `on click Actions.submit`，目标和路径中的编组都必须有 ID。

### 字符串与属性

- 普通字符串使用双引号和 JSON 转义，三引号字符串保留内部原文。`label` 可以引用参数，`"label"` 表示字面文字。
- 属性写成 `键: 值`，用空白或换行分隔。参数声明使用 `=`。

### 注释与说明文字

```lloom
// 以下组件用于操作面板。

/// 确认按钮。
/// 用于提交表单或完成当前操作。
region ConfirmButton "确认按钮" (120, 36) {
  layer Content {
    /* 文字锚点位于水平中心。
       y 坐标表示文字基线。 */
    text label (60, 23) "确认" { align: center size: 14 }
  }
}
```

| 形式 | 用途 |
| --- | --- |
| `//` | 从标记处到行尾的普通注释 |
| `/* … */` | 跨行说明或临时停用一段设计 |
| `///` | 连续多行组成文档说明，附着到后续的 Region 声明 |

普通注释只用于阅读源码。文档说明可供宿主界面展示，说明文字与声明之间不要留空行。字符串中的 `//` 或 `/*` 仍是原文，例如 SVG 内的 URL。

局部属性编辑保留元素范围外的原文。结构化保存会规范化格式，声明或元素内部的注释可能移到该声明或元素前。

## 跨文件引用

```lloom
import { Button } from "./button.lloom"
import { Color, Size } from "./tokens.lloom"
```

使用具名导入。路径相对于当前文件，花括号中写 Region ID 或 Token 名称。导入的声明不改变当前文件的入口。循环导入和循环 Token 引用会报错。命名空间导入、重命名和导出可见性仍待确定。

多文件示例见[Token 语法](tokens.md#在组件中使用)。

### CLI 与宿主的导入解析

CLI 从磁盘解析导入。宿主可向 `readDocument` 或编辑器提供 `resolveImport`。宿主回调的类型与接入方法见 [Extension API](../../packages/extension-api/README.md)。
