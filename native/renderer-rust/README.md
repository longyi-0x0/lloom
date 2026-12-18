# lloom-render-rs

独立读取 Lloom Drawing Protocol v1，并用 tiny-skia 栅格化为 PNG。Rust 实现直接执行绘制指令。文字使用 rustybuzz 和字体轮廓。

```sh
cargo build --locked --manifest-path native/renderer-rust/Cargo.toml
native/renderer-rust/target/debug/lloom-render-rs drawing.json --output result.png --scale 2
native/renderer-rust/target/debug/lloom-render-rs drawing.json --check
```

协议、导出方式和可运行示例见 [Drawing Protocol v1](../../spec/drawing/v1/README.md)。
