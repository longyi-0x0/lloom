import { configName, indexProject, type ProjectFiles } from "./project-data.js";
import { action, append } from "./review.js";

interface ConfigOptions {
  label: string;
  validMessage: string;
  apply: (files: ProjectFiles, draft: string, directoryConfig?: string) => void | Promise<void>;
  download?: (draft: string) => void;
  openDirectory?: boolean;
  onClose?: () => void;
}

export function editProjectConfig(root: HTMLElement, currentFiles: ProjectFiles, config: string, options: ConfigOptions) {
  let viewportRequest = 0;
  const dialog = append(root, "dialog");
  dialog.className = "project-config";
  const head = append(dialog, "header");
  append(head, "h2", "工程配置");
  append(head, "span", configName);
  const close = action(head, "×", () => dialog.close());
  close.setAttribute("aria-label", "关闭工程配置");
  const body = append(dialog, "div");
  body.className = "project-config-body";
  const inputSide = append(body, "section");
  const inputHeading = append(inputSide, "header");
  append(inputHeading, "strong", "JSON");
  const source = append(inputSide, "textarea");
  source.setAttribute("aria-label", "工程配置 JSON");
  source.spellcheck = false;
  source.value = config;
  const result = append(body, "section");
  const status = append(dialog, "p");
  status.setAttribute("role", "status");
  const foot = append(dialog, "footer");
  const save = options.download && action(foot, "下载 JSON", () => options.download?.(source.value));
  const cancel = action(foot, "取消", () => dialog.close());
  let saving = false;
  let directoryConfig: string | undefined;
  const apply = action(foot, options.label, async () => {
    saving = true;
    apply.disabled = cancel.disabled = close.disabled = source.disabled = true;
    try {
      await options.apply(draftFiles, source.value, directoryConfig);
      dialog.close();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
      status.dataset.invalid = "true";
      apply.disabled = false;
    } finally {
      saving = false;
      cancel.disabled = close.disabled = source.disabled = false;
    }
  });
  apply.className = "project-primary";
  let draftFiles = currentFiles;
  const refresh = () => {
    result.replaceChildren();
    append(result, "strong", "配置预览");
    try {
      const draft = indexProject(draftFiles, source.value);
      append(result, "h3", draft.config.name);
      append(result, "p", `${Object.keys(draft.config.platforms).length} 个平台 · ${draft.spaces.size} 个空间 · ${draft.boards.length} 张画板`);
      for (const { platform, surface, definition: device } of draft.spaces.values()) {
        const row = append(result, "div");
        append(row, "span", surface ? platform + " / " + surface : platform);
        const areas = Object.entries(device.viewports);
        const size = device.viewportMode === "single"
          ? ` / 内容区 ${areas[0][1].width} × ${areas[0][1].height}`
          : device.viewportMode === "named" ? ` / ${areas.length} 个内容区` : "";
        append(row, "span", `${device.width} × ${device.height}${size}`);
      }
      status.textContent = draft.diagnostics[0] ?? options.validMessage;
      status.dataset.invalid = "false";
      apply.disabled = false;
      if (save) save.disabled = false;
    } catch (error) {
      append(result, "p", "修正配置后可查看预览");
      invalid(error);
    }
  };
  function invalid(error: unknown) {
    status.textContent = error instanceof Error ? error.message : String(error);
    status.dataset.invalid = "true";
    apply.disabled = true;
    if (save) save.disabled = true;
  }
  source.oninput = () => { viewportRequest++; refresh(); };
  let directory: HTMLInputElement | undefined;
  if (options.download) {
    const local = append(inputHeading, "input");
    local.type = "file";
    local.accept = ".json,application/json";
    local.hidden = true;
    action(inputHeading, "读取本地文件…", () => local.click());
    const folder = directory = append(inputHeading, "input");
    folder.type = "file";
    folder.setAttribute("webkitdirectory", "");
    folder.multiple = true;
    folder.hidden = true;
    action(inputHeading, "打开工程目录…", () => folder.click());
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
          libraries: currentFiles.libraries,
          sources: new Map([...entries].filter(([path]) => /\.lloom$/i.test(path))),
          overlays: new Map([...entries].filter(([path]) => /\.svg$/i.test(path))),
        };
        directoryConfig = entries.get(configName);
        source.value = directoryConfig ?? "";
        refresh();
        if (directoryConfig === undefined) invalid(new Error("工程目录缺少 " + configName + "。"));
      } catch (error) { if (request === viewportRequest) invalid(error); }
    };
  }
  dialog.oncancel = event => { if (saving) event.preventDefault(); };
  dialog.onclose = () => { viewportRequest++; dialog.remove(); options.onClose?.(); };
  refresh();
  dialog.showModal();
  if (options.openDirectory) directory?.click();
}
