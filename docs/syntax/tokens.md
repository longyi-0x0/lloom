# Token 语法

核心和 CLI 已支持本页语法。基础写法见[核心语法](README.md)。

`token` 声明文件级、只读的设计变量。用它记录多个组件共享的颜色、字号、间距和尺寸。需要让每个实例自行设置的值用 `prop`，其默认值可以来自 Token。

## 声明与取值

单个值直接用 `=` 声明。多个相关的值可以放进对象，成员用 `:` 赋值。用 `.` 沿层级读取叶子值。

叶子可以是数字、颜色、字符串或指向其他叶子的引用。对象可以嵌套，成员之间使用空白或换行，无需逗号或分号。

**tokens.lloom**

```lloom
token Accent = #604bef

token Color = {
  Brand: {
    Primary: Accent
    Hover: #5140d8
  }

  Text: {
    OnBrand: #ffffff
    Muted: #737c96
  }
}

token Size = {
  Button: {
    Width: 120
    Height: 36
  }
  Radius: 8
  Caption: 14
}

token Copy = {
  Confirm: "确认"
}
```

### 路径与叶子值

`Color.Brand.Primary` 先指向 `Accent`，最终得到 `#604bef`。修改 `Accent` 后，所有沿该路径引用它的默认值都会随之改变。`Color.Brand` 本身是分组，不能直接作为填充色。

| 形式 | 示例 | 结果 |
| --- | --- | --- |
| 直接引用 | `Accent` | `#604bef` |
| 嵌套路径 | `Size.Button.Width` | 数字 `120` |
| 字符串引用 | `Copy.Confirm` | 文字「确认」 |
| 带引号的路径 | `"Copy.Confirm"` | 原样显示「Copy.Confirm」 |

### 引用解析与名称优先级

按完整路径解析，不把未找到的路径静默当成文字。引用链必须终止于具体值。同名的局部参数优先于文件 Token。单段裸值兼容既有写法，例如 `none` 和 `center`。点路径和 Token 声明中的引用必须解析成功。

## 在组件中使用

允许在样式属性、文字内容、参数默认值和实例参数中使用类型匹配的 Token。在坐标元组中，数值 Token 可用作固定数值类的[几何值](../responsive-coordinates.md#几何值)，也可用作 `center`、`end`、`toEnd` 的偏移，例如 `end(Space.edge)`。百分比和栅格单位使用数字字面量，例如 `50%`、`4c`、`2r`。

数值 Token 还可用于 Region 声明宽高、[尺寸范围](../responsive-coordinates.md#适用尺寸范围)和[栅格参数](../responsive-coordinates.md#行列栅格)，例如 `minSize (Size.narrow, _)` 和 `col (12, Space.edge, 16)`。单独的 `center`、`end` 和 `toEnd` 在元素及浮层坐标中优先作为关键字解析，同名 Token 可用 `Space.end` 这样的限定路径引用。

Token 在声明文件内共享。被导入的组件在原文件中解析自己的依赖，调用方只需导入自己直接使用的名称。

下面使用[跨文件导入](file.md#跨文件引用)。`tokens.lloom` 可以只声明 Token，没有画布入口。`button.lloom` 中第一个 Region 仍是入口。

### 设置组件默认值

**button.lloom**

```lloom
import { Color, Size, Copy } from "./tokens.lloom"

/// 用于确认、提交等主要操作。
region Button "按钮" (Size.Button.Width, Size.Button.Height) {
  prop label = Copy.Confirm
  prop background = Color.Brand.Primary

  layer Content {
    rect surface (0, 0, Size.Button.Width, Size.Button.Height) {
      fill: background
      radius: Size.Radius
    }
    text caption (60, 23) label {
      color: Color.Text.OnBrand
      size: Size.Caption
      align: center
    }
  }
}
```

### 在实例中覆盖参数

实例可以覆盖 `prop`，不能给 Token 或其某个成员重新赋值。

**actions.lloom**

```lloom
import { Button } from "./button.lloom"
import { Color } from "./tokens.lloom"

region Actions (280, 68) {
  layer Content {
    Button confirm (12, 16, 120, 36)
    Button submit (148, 16, 120, 36) {
      label: "提交"
      background: Color.Brand.Hover
    }
  }
}
```

第一个按钮使用默认文字和主色。第二个按钮只覆盖自身的 `label` 和 `background`。两个实例仍共用同一份 Token 定义。`Color.Brand.Hover` 在此处只是颜色名，不会自动创建鼠标交互。

## Token 声明的表达范围

Token 声明的右值支持叶子值和对象，语法限制针对 `token` 声明本身。数组、函数调用、条件表达式、算术表达式和对象展开均不可作为 Token 值。`end(Space.edge)` 等几何值写在坐标元组中。若多个文字属性归为 `Typography.Heading`，可逐项写 `size: Typography.Heading.Size` 和 `weight: Typography.Heading.Weight`。

## 建议的错误提示

| 写法 | 应说明的问题 |
| --- | --- |
| `fill: Color.Brand.Missing` | 在 `Color.Brand` 下找不到 `Missing` |
| `fill: Color.Brand` | 引用指向分组，需要具体颜色 |
| `radius: Copy.Confirm` | 需要数字，得到字符串 |
| `token A = B` 与 `token B = A` | 循环引用，给出路径 `A → B → A` |
| `token Size = { SM: 8 SM: 12 }` | 同一层级重复声明 `SM` |

## 条件注解

用 `@!名称("选项")` 为同一组 Token 提供多套取值。Region 继续引用相同的 Token 路径。

```lloom
@!theme("晨光") token Color = { paper: #fff9ed ink: #1e3440 }
@!theme("夜色") token Color = { paper: #182038 ink: #f2edff }

region Note (200, 100) {
  layer Main {
    rect paper (0, 0, 200, 100) { fill: Color.paper }
    text title (20, 58) "北岭" { color: Color.ink }
  }
}
```

同一模块内，`theme` 的每个选项都要声明相同的 Token 名称。普通注解只保存元数据。Core 负责校验标识符及声明种类，Design 还会检查字段结构和类型。参见[条件注解与调用示例](../annotations.md#条件注解)和[画布示例](../../examples/canvas-variants.lloom)。
