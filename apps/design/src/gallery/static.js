import { mountBrowserGallery } from "./browser-view.js";

const data = document.querySelector("#gallery-data");
mountBrowserGallery(document.querySelector("#gallery"), {
  emptyMessage: {
    title: "画廊里还没有组件",
    detail: "在要展示的组件声明前加上 @gallery。",
  },
}).update(JSON.parse(data.textContent));
