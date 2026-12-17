import { LloomEditor } from "./editor.js";
import { startProject } from "./project-view.js";
import "./styles.css";
import { designDocuments, loadDesignDocument } from "../../design-documents.mjs";

const dirty = document.querySelector("#dirty");
const status = document.querySelector("#error");
const filename = document.querySelector("#filename");
const picker = document.querySelector("input");
const documentKey = new URLSearchParams(location.search).get("document");
const initial = Object.hasOwn(designDocuments, documentKey) ? designDocuments[documentKey] : designDocuments.panel;
async function startEditor() {
  const initialDocument = await loadDesignDocument(initial);
  let name = initial.pathname.split("/").at(-1);
  let source = initialDocument.source;
  filename.textContent = filename.title = name;
  let exported = source;
  let openRequest = 0;
  function updateFileStatus() {
    dirty.textContent = source === exported ? "" : "有未下载的修改";
  }
  const options = {
    fileControls: document.querySelector(".document-files"),
    documentOptions: initialDocument.options,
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
      const bundledUrl = Object.values(designDocuments).find(url => url.pathname.split("/").at(-1) === file.name);
      const documentOptions = bundledUrl ? (await loadDesignDocument(bundledUrl, next)).options : { id: file.name };
      if (request !== openRequest) return;
      if (source !== exported && !confirm("当前文档有未下载的修改。仍然打开新文档？")) return;
      source = exported = next;
      name = file.name;
      options.documentOptions = documentOptions;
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
}

try {
  if (documentKey === null || documentKey === "project")
    await startProject(document.querySelector("main"), document.querySelector(".document-files"));
  else await startEditor();
} catch (error) {
  status.textContent = error.message;
}
