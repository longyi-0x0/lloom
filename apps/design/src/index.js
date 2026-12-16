import { LloomEditor } from "@lonyi/lloom-design";
import "@lonyi/lloom-design/ui.css";

const dirty = document.querySelector("#dirty");
const status = document.querySelector("#error");
const filename = document.querySelector("#filename");
const picker = document.querySelector("input");
const bundled = {
  panel: new URL("../../examples/panel.lloom", document.baseURI),
  design: new URL("./docs/lloom.lloom", document.baseURI),
  gallery: new URL("../gallery/docs/gallery.lloom", document.baseURI),
};
async function readBundled(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("无法读取 " + url.pathname);
  return response.text();
}
const documentKey = new URLSearchParams(location.search).get("document");
const initial = Object.hasOwn(bundled, documentKey) ? bundled[documentKey] : bundled.panel;
try {
  const panelSource = await readBundled(bundled.panel);
  const panelExample = { id: bundled.panel.href, source: panelSource };
  let name = initial.pathname.split("/").at(-1);
  let source = initial === bundled.panel ? panelSource : await readBundled(initial);
  filename.textContent = filename.title = name;
  let exported = source;
  let openRequest = 0;
  function updateFileStatus() {
    dirty.textContent = source === exported ? "" : "有未下载的修改";
  }
  const options = {
    documentOptions: {
      get id() { return name === "gallery.lloom" ? bundled.gallery.href : name; },
      resolveImport(specifier, importer) {
        if (importer === bundled.gallery.href && new URL(specifier, importer).href === panelExample.id)
          return panelExample;
      },
    },
    onChange(next) {
      source = next;
      status.textContent = "";
      updateFileStatus();
    },
    onError(error) { status.textContent = error.message; },
  };
  const main = document.querySelector("main");
  let editor = new LloomEditor(main, source, options);

  document.querySelector("#open").onclick = () => picker.click();
  picker.onchange = async () => {
    const [file] = picker.files;
    if (!file) return;
    picker.value = "";
    const request = ++openRequest;
    try {
      if (!file.name.toLowerCase().endsWith(".lloom")) throw new Error("请选择 .lloom 文件。");
      const next = await file.text();
      if (request !== openRequest) return;
      if (source !== exported && !confirm("当前文档有未下载的修改。仍然打开新文档？")) return;
      source = exported = next;
      name = file.name;
      filename.textContent = name;
      filename.title = name;
      status.textContent = "";
      // A new file can import the previously selected Region. Start at its own entry.
      editor.destroy();
      editor = new LloomEditor(main, source, options);
    } catch (error) {
      if (request === openRequest) status.textContent = error.message;
    } finally {
      if (request === openRequest) updateFileStatus();
    }
  };
  document.querySelector("#download").onclick = () => {
    const url = URL.createObjectURL(new Blob([source], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    exported = source;
    updateFileStatus();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
} catch (error) {
  status.textContent = error.message;
}
