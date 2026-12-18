import { LloomEditor } from "./editor.js";
import { configName, indexProject, type Artboard, type ProjectFiles } from "./project-data.js";
import { mountProject } from "./project-view.js";
import { action, append } from "./review.js";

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
  const example = new URL("../../examples/design-project/", document.baseURI);
  const [config, artwork] = await Promise.all([configName, "trails.lloom"].map(name => fetchText(new URL(name, example))));
  let files: ProjectFiles = { sources: new Map([["trails.lloom", artwork]]), overlays: new Map() };
  let activeConfig = config;
  fileControls.hidden = true;
  const project = mountProject(root, files, config, {
    configure: ({ files, config, apply }) => ({ label: "读取配置", run: () => editConfig(files, config, apply) }),
    source: (board, state, layer) => ({
      label: "编辑所选图层", disabled: !layer, run: () => { if (layer) editBoard(board, state, layer); },
    }),
  });

  function editConfig(currentFiles: ProjectFiles, config: string, applyProject: (files: ProjectFiles, config: string) => void) {
    let viewportRequest = 0;
    const { view } = project;
    const dialog = append(view, "dialog");
    dialog.className = "project-config";
    const head = append(dialog, "header");
    append(head, "h2", "工程配置");
    append(head, "span", configName);
    action(head, "×", () => dialog.close()).setAttribute("aria-label", "关闭工程配置");
    const body = append(dialog, "div");
    body.className = "project-config-body";
    const inputSide = append(body, "section");
    const inputHeading = append(inputSide, "header");
    append(inputHeading, "strong", "JSON");
    const local = append(inputHeading, "input");
    local.type = "file";
    local.accept = ".json,application/json";
    local.hidden = true;
    action(inputHeading, "读取本地文件…", () => local.click());
    const folder = append(inputHeading, "input");
    folder.type = "file";
    folder.setAttribute("webkitdirectory", "");
    folder.multiple = true;
    folder.hidden = true;
    action(inputHeading, "打开工程目录…", () => folder.click());
    const source = append(inputSide, "textarea");
    source.setAttribute("aria-label", "工程配置 JSON");
    source.spellcheck = false;
    source.value = config;
    const result = append(body, "section");
    const status = append(dialog, "p");
    status.setAttribute("role", "status");
    const foot = append(dialog, "footer");
    const save = action(foot, "下载 JSON", () => download(source.value, configName, "application/json"));
    action(foot, "取消", () => dialog.close());
    const apply = action(foot, "应用到画布", () => {
      const draft = source.value;
      dialog.close();
      files = draftFiles;
      activeConfig = draft;
      applyProject(files, draft);
      view.querySelector<HTMLElement>(".project-dock > button")?.focus();
    });
    apply.className = "project-primary";
    let draftFiles = currentFiles;
    const refresh = () => {
      result.replaceChildren();
      append(result, "strong", "配置预览");
      try {
        const draft = indexProject(draftFiles, source.value);
        append(result, "h3", draft.config.name);
        append(result, "p", `${Object.keys(draft.config.devices).length} 台设备 · ${draft.boards.length} 张画板`);
        for (const [name, device] of Object.entries(draft.config.devices)) {
          const row = append(result, "div");
          append(row, "span", name);
          append(row, "span", `${device.width} × ${device.height} · ${draft.boards.filter(board => board.device === name).length} 张`);
        }
        status.textContent = draft.diagnostics[0] ?? "配置有效，应用后仅更新当前画布。";
        status.dataset.invalid = "false";
        apply.disabled = save.disabled = false;
      } catch (error) {
        append(result, "p", "修正配置后可查看预览");
        invalid(error);
      }
    };
    function invalid(error: unknown) {
      status.textContent = error instanceof Error ? error.message : String(error);
      status.dataset.invalid = "true";
      apply.disabled = save.disabled = true;
    }
    source.oninput = () => { viewportRequest++; refresh(); };
    local.onchange = async () => {
      const file = local.files?.[0];
      if (!file) return;
      const request = ++viewportRequest;
      try {
        const draft = await file.text();
        if (request !== viewportRequest || !dialog.open) return;
        source.value = draft;
        refresh();
      } catch (error) { if (request === viewportRequest) invalid(error); }
    };
    folder.onchange = async () => {
      const request = ++viewportRequest;
      const selected = [...folder.files ?? []];
      if (!selected.length) return;
      try {
        const entries = new Map(await Promise.all(selected.filter(file => /\.(lloom|svg)$/i.test(file.name) || file.name === configName)
          .map(async file => [file.webkitRelativePath.split("/").slice(1).join("/"), await file.text()] as const)));
        if (request !== viewportRequest || !dialog.open) return;
        draftFiles = {
          sources: new Map([...entries].filter(([path]) => /\.lloom$/i.test(path))),
          overlays: new Map([...entries].filter(([path]) => /\.svg$/i.test(path))),
        };
        source.value = entries.get(configName) ?? "";
        refresh();
        if (!entries.has(configName)) invalid(new Error("工程目录缺少 " + configName + "。"));
      } catch (error) { if (request === viewportRequest) invalid(error); }
    };
    dialog.onclose = () => { viewportRequest++; dialog.remove(); };
    refresh();
    dialog.showModal();
  }

  function editBoard(board: Artboard, state: string, layer: string) {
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
      onChange(next) { files.sources.set(path, next); },
      onError(error) { fileControls.querySelector("#error")!.textContent = error.message; },
      onProject() {
        editor.destroy();
        editorRoot.remove();
        fileControls.hidden = true;
        fileControls.querySelector("#error")!.textContent = "";
        view.hidden = false;
        project.refresh(files, activeConfig);
        view.querySelector<HTMLElement>(".project-layer-close")?.focus();
      },
    });
    editor.openRegion(board.document.id, undefined, state);
    editor.editLayer(board.document.id, state, layer);
  }
}
