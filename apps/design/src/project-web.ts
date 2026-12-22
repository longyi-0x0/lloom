import gallerySource from "@lonyi/lloom-ui/gallery.lloom";
import panelSource from "@lonyi/lloom-ui/panel.lloom";
import { LloomEditor } from "./editor.js";
import { configName, type ArtboardContent, type ProjectFiles } from "./project-data.js";
import { editProjectConfig } from "./project-config.js";
import { mountProject } from "./project-view.js";
import { openProjectGallery } from "./gallery/workbench.js";
import { append } from "./review.js";

async function fetchText(url: URL) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("无法读取 " + url.pathname);
  return response.text();
}

function download(source: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([source], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function startProject(root: HTMLElement, fileControls: HTMLElement) {
  const trails = new URLSearchParams(location.search).get("example") === "trails";
  const example = new URL(trails ? "../../examples/design-project/" : "../../examples/wave/", document.baseURI);
  const path = trails ? "trails.lloom" : "application.lloom";
  const [config, artwork] = await Promise.all([configName, path].map(name => fetchText(new URL(name, example))));
  const libraries = new Map([
    ["packages/ui/docs/gallery.lloom", gallerySource],
    ["packages/ui/docs/panel.lloom", panelSource],
  ]);
  let files: ProjectFiles = { libraries, sources: new Map([[path, artwork]]), overlays: new Map() };
  let activeConfig = config;
  let modified = false;
  fileControls.hidden = true;
  const project = mountProject(root, files, config, {
    gallery: input => openProjectGallery(root, project.view, input),
    saveStatus: () => modified ? "有未下载的修改" : "已保存",
    async createPage(path, source) {
      files.sources.set(path, source);
      download(source, path, "text/plain;charset=utf-8");
      project.refresh(files, activeConfig);
    },
    configure: ({ files, config, apply }) => ({
      label: "编辑工程配置",
      run: openDirectory => editProjectConfig(project.view, files, config, {
        openDirectory,
        label: "应用到画布",
        validMessage: "配置有效，应用后仅更新当前画布。",
        download: draft => download(draft, configName, "application/json"),
        apply(nextFiles, draft, directoryConfig) {
          files = { ...nextFiles, libraries };
          modified = directoryConfig === undefined ? modified || draft !== activeConfig : draft !== directoryConfig;
          activeConfig = draft;
          apply(files, draft);
        },
        onClose: () => project.view.querySelector<HTMLElement>(openDirectory ? ".application-open" : ".application-config")?.focus(),
      }),
    }),
    source: (board, state, layer) => ({
      label: "编辑所选图层", disabled: !layer, run: () => { if (layer) editBoard(board, state, layer); },
    }),
  });

  function editBoard(board: ArtboardContent, state: string, layer: string) {
    const { view } = project;
    const path = board.path;
    const source = files.sources.get(path)!;
    const editorRoot = append(root, "div");
    editorRoot.className = "project-editor";
    view.hidden = true;
    fileControls.hidden = false;
    fileControls.querySelector("h1")!.textContent = path;
    const open = fileControls.querySelector<HTMLButtonElement>("#open")!;
    const save = fileControls.querySelector<HTMLButtonElement>("#download")!;
    open.hidden = true;
    save.onclick = () => download(files.sources.get(path)!, path.split("/").at(-1)!, "text/plain;charset=utf-8");
    const editor = new LloomEditor(editorRoot, source, {
      fileControls,
      documentOptions: project.documentOptions(path),
      onChange(next) { modified ||= next !== files.sources.get(path); files.sources.set(path, next); },
      onError(error) { fileControls.querySelector("#error")!.textContent = error.message; },
      onProject() {
        editor.destroy();
        editorRoot.remove();
        fileControls.hidden = true;
        fileControls.querySelector("#error")!.textContent = "";
        view.hidden = false;
        project.refresh(files, activeConfig);
        (view.querySelector<HTMLElement>(".page-workspace-options button:last-child:not([disabled])") ??
          view.querySelector<HTMLElement>(".project-back"))?.focus();
      },
    });
    editor.openRegion(board.document.id, undefined, state);
    editor.editLayer(board.document.id, state, layer);
  }
}
