# Lloom Drawing Protocol v1

绘制文件使用 UTF-8 JSON，并由 [schema.json](schema.json) 描述结构。Region、状态和尺寸在生成文件前求值。一个文件描述一幅画，指令从前到后合成。可选的 `source` 是诊断用场景地址。

## 坐标与合成

- `viewport` 是逻辑取景框 `[x, y, width, height]`，x 向右，y 向下。目标初始透明。像素比和输出比例由后端提供。像素宽高按比例乘逻辑宽高并分别取整，再将取景框映射到整个目标。
- 矩阵 `[a,b,c,d,e,f]` 将点映射到 `[a*x+c*y+e,b*x+d*y+f]`。transform 按当前矩阵右乘。clipRect 和 clipPath 以调用时的矩阵与现有裁剪取交集。路径裁剪使用非零绕数。
- save 与 restore 保存和恢复矩阵及裁剪。beginLayer 使用当前矩阵创建透明层，endLayer 以指定透明度和父级裁剪按 source-over 合成，并恢复父级状态。两类作用域必须正确嵌套。
- 颜色为 sRGB `[r,g,b,a]`。RGB 分量是 0 至 255 的整数，alpha 是 0 至 1。null 省略对应填充或描边。图形先填充再描边，使用非零绕数和居中描边。斜接限制为 4。虚线从零偏移开始，奇数序列重复一次，全零序列视为实线。
- 路径包含绝对 M、L、Q、C、Z 指令。非空路径以 M 开头。矩形圆角半径限制在短边长度的一半。
- 文本位置是 alphabetic 基线锚点，水平对齐由 align 指定。每条指令绘制一行，布局端决定换行。可选的 font 携带 base64 OpenType 字节。Rust 绘制文本需要该字体，浏览器和 SVG 可使用宿主字体。独立字体引擎的抗锯齿和字形回退会影响像素结果。

- images 将资源 ID 映射到内嵌的 base64 PNG。drawImage 将整张图映射到目标矩形并裁剪到当前区域。浏览器和 Rust 使用双线性一类的插值，像素级采样允许实现差异。

## 验证与错误

版本号必须为 1。解码器拒绝未知操作、无效参数、不平衡作用域和超出实现预算的输入。解码不访问网络或本地资源。JSON 最大 32,000,000 个 UTF-8 字节，字体 base64 最长 1,600 万字符，指令最多 50 万条，作用域深度最多 256，合成层深度最多 8。浮点坐标和矩阵分量最多为 ±10¹²。

```sh
node apps/cli/cli.cjs render conformance/drawing/geometry.lloom --state Open --format drawing > /tmp/geometry.drawing.json
node apps/cli/cli.cjs check-drawing /tmp/geometry.drawing.json
cargo run --locked --manifest-path native/renderer-rust/Cargo.toml -- /tmp/geometry.drawing.json --output /tmp/geometry.png
```

有文字的稿件可用 `--font path/to/font.ttf` 将字体嵌入。内嵌 SVG 节点会产生带源码地址的导出诊断。
