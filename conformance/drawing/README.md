# 绘制一致性测试

```sh
pnpm run build
pnpm exec playwright install chromium firefox webkit
node conformance/drawing/run.mjs
node conformance/drawing/benchmark.mjs
```

测试将同一份绘制数据交给 SVG、Canvas 和 Rust。几何用例覆盖视口、浮层、路径、描边和透明度。文字用例复用固定的中英文字体，并覆盖 PNG 资源和路径裁剪。浏览器测试检查两种设备像素比，比较局部重绘与整帧重绘的像素。

Design 测试实际打开项目、进入编辑画布、拖动并撤销重做。主预览与 SVG 回退的截图按通道比较，边缘允许一个像素的采样偏差。VS Code 测试加载实际 Webview 入口，以模拟的宿主消息注入项目并检查打开源码请求。

基准测试在独立 Chromium 页面中记录稳定帧内的编译和绘制用时。它用于比较同一设备上的结果。
