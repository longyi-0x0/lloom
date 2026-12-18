import type { Layer } from "@lonyi/lloom-core";
import type { ProjectDevice } from "../../design-project.cjs";
import { visibleLayers } from "@lonyi/lloom-editor";
import { LloomEditor } from "./editor.js";
import { configName, indexProject, type Artboard, type ProjectFiles } from "./project-data.js";
import { action, append, isTyping, mountLayerInspection, mountStateStrip, reviewArtwork, reviewStates } from "./review.js";

const sameBoard = (first: Artboard, second: Artboard) => first.page === second.page && first.device === second.device;
type OpenBoard = { board: Artboard; state: string; mode: "preview" | "compare"; fromCompare?: boolean };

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
  const [exampleConfig, artwork] = await Promise.all([configName, "trails.lloom"].map(name => fetchText(new URL(name, example))));
  let config = exampleConfig;
  let files: ProjectFiles = { sources: new Map([["trails.lloom", artwork]]), overlays: new Map() };
  let index = indexProject(files, config);
  const view = append(root, "div");
  view.className = "design-project";
  fileControls.hidden = true;
  let deviceFilter = new Set<string>();
  let pageFilter: Set<string> | undefined;
  let opened: OpenBoard | undefined;
  let origin: string | undefined;
  let showLayers = false;
  let chrome = false;
  let safe = false;
  let selectedLayer: string | undefined;
  const expanded = new Set<string>();
  let pan = { x: 0, y: 0, scale: 1 };
  let hand = false;
  let space = false;
  let resize: ResizeObserver | undefined;
  let viewportRequest = 0;
  let renderRevision = 0;

  const boardKey = (board: Artboard, type: string) => JSON.stringify([board.page, board.device, type]);
  const variants = (board: Artboard) => index.boards.filter(other => other.page === board.page);
  const focus = (key: string | undefined) => {
    if (key) view.querySelector<HTMLElement>(`[data-board-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  };
  function open(board: Artboard, mode: OpenBoard["mode"], key: string) {
    origin = key;
    opened = { board, mode, state: reviewStates(board.document)[0].id };
    showLayers = chrome = safe = false;
    resetLayers();
    render();
    view.querySelector<HTMLElement>(".project-back")?.focus({ preventScroll: true });
  }
  function resetLayers() {
    expanded.clear();
    selectedLayer = undefined;
  }
  function closePreview() {
    if (!opened) return;
    if (showLayers) showLayers = false;
    else if (opened.fromCompare) opened = { ...opened, mode: "compare", fromCompare: false };
    else opened = undefined;
    render();
    if (!opened) focus(origin);
    else if (opened.mode === "compare") focus(boardKey(opened.board, opened.state));
    else view.querySelector<HTMLElement>(".project-layer-toggle")?.focus({ preventScroll: true });
  }
  function update(nextFiles: ProjectFiles, draft: string) {
    files = nextFiles;
    config = draft;
    index = indexProject(files, config);
    pan = { x: 0, y: 0, scale: 1 };
    deviceFilter.clear();
    pageFilter = undefined;
    opened = undefined;
    render();
  }
  function render() {
    renderRevision++;
    resize?.disconnect();
    view.replaceChildren();
    if (opened) renderPreview(opened);
    else renderOverview();
  }

  function renderOverview() {
    const top = append(view, "header");
    top.className = "project-header";
    const title = append(top, "div");
    title.className = "project-title";
    const mark = append(title, "span", "◇");
    mark.className = "project-mark";
    mark.setAttribute("aria-hidden", "true");
    append(title, "strong", "lloom");
    append(title, "h1", index.config.name);
    const choices = append(top, "div");
    choices.className = "project-devices";
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-label", "筛选设备");
    const devices = [...Object.keys(index.config.devices), ""].filter(device => index.boards.some(board => board.device === device));
    const all = action(choices, "全部设备", () => {
      deviceFilter.clear();
      render();
      view.querySelector<HTMLElement>(".project-devices button")?.focus();
    });
    all.setAttribute("aria-pressed", String(!deviceFilter.size));
    for (const device of devices) {
      const button = action(choices, device || "通用", event => {
        if (!event.shiftKey) deviceFilter = new Set([device]);
        else if (deviceFilter.has(device)) deviceFilter.delete(device);
        else deviceFilter.add(device);
        render();
        view.querySelector<HTMLElement>(`[data-device="${CSS.escape(device)}"]`)?.focus();
      });
      button.dataset.device = device;
      button.setAttribute("aria-pressed", String(deviceFilter.has(device)));
    }
    const controls = append(top, "div");
    controls.className = "project-actions";
    const pages = [...new Set(index.boards.map(board => board.page))];
    const visible = index.boards.filter(board =>
      (!deviceFilter.size || deviceFilter.has(board.device)) && (!pageFilter || pageFilter.has(board.page)));
    const entry = visible.find(board => board.entry) ?? visible[0];
    const picker = append(controls, "details");
    picker.className = "project-picker";
    append(picker, "summary", pageFilter?.size === 1 ? [...pageFilter][0] : pageFilter ? `${pageFilter.size} 个页面` : "全部页面");
    picker.ontoggle = () => { if (picker.open) renderPagePicker(picker, pages); };
    const play = action(controls, "预览", () => { if (entry) open(entry, "preview", "project-play"); });
    play.className = "project-primary";
    play.dataset.boardKey = "project-play";
    play.disabled = !entry;

    const workspace = append(view, "section");
    workspace.className = "project-workspace";
    workspace.setAttribute("aria-label", "项目画布");
    const stage = append(workspace, "div");
    stage.className = "project-stage";
    const boards = append(stage, "div");
    boards.className = "project-boards";
    for (const [position, page] of pages.entries()) {
      const group = visible.filter(board => board.page === page);
      if (!group.length) continue;
      const section = append(boards, "section");
      section.dataset.boards = String(group.length);
      const heading = append(section, "header");
      append(heading, "span", String(position + 1).padStart(2, "0"));
      const pageButton = action(heading, page, () => {
        pageFilter = pageFilter?.size === 1 && pageFilter.has(page) ? undefined : new Set([page]);
        render();
        focus(boardKey(group[0], "page"));
      });
      pageButton.dataset.boardKey = boardKey(group[0], "page");
      if (group.some(board => board.entry)) append(heading, "small", "入口");
      const row = append(section, "div");
      row.className = "project-board-row";
      for (const board of group) {
        const { document } = board;
        const item = append(row, "article");
        const key = boardKey(board, "preview");
        const card = action(item, "", () => open(board, "preview", key));
        card.title = `预览 ${page} · ${board.device || "通用"} · ${document.width} × ${document.height}`;
        card.setAttribute("aria-label", card.title);
        card.dataset.boardKey = key;
        card.style.width = `${document.width}px`;
        card.style.height = `${document.height}px`;
        reviewArtwork(card, document, reviewStates(document)[0].id);
        const caption = append(item, "footer");
        append(caption, "strong", board.device || "通用");
        append(caption, "span", `${document.width} × ${document.height}`);
        if (document.states.length) {
          const key = boardKey(board, "compare");
          const compare = action(caption, `${document.states.length} 个状态`, () => open(board, "compare", key));
          compare.dataset.boardKey = key;
          compare.setAttribute("aria-label", `${page} · ${board.device || "通用"} · ${document.states.length} 个状态`);
        }
      }
    }
    if (!visible.length) append(stage, "p", "当前筛选下没有画板。");
    if (index.diagnostics.length) {
      const issues = append(workspace, "details");
      issues.className = "project-diagnostics";
      append(issues, "summary", `${index.diagnostics.length} 条工程诊断`);
      const list = append(issues, "ul");
      for (const diagnostic of index.diagnostics) append(list, "li", diagnostic);
    }

    const footer = append(view, "footer");
    footer.className = "project-dock";
    action(footer, "读取配置", () => editConfig());
    const tools = append(footer, "div");
    tools.setAttribute("role", "group");
    tools.setAttribute("aria-label", "画布工具");
    const select = action(tools, "选择", () => setHand(false));
    const drag = action(tools, "平移", () => setHand(true));
    action(tools, "−", () => zoom(1 / 1.25)).setAttribute("aria-label", "缩小");
    action(tools, "适应画布", () => { pan = { x: 0, y: 0, scale: 1 }; transform(); });
    action(tools, "+", () => zoom(1.25)).setAttribute("aria-label", "放大");
    action(tools, "⛶", () => {
      const operation = document.fullscreenElement ? document.exitFullscreen() : view.requestFullscreen();
      void operation.catch(error => { status.textContent = error.message; });
    }).setAttribute("aria-label", "全屏");
    const status = append(footer, "span", `${new Set(visible.map(board => board.page)).size} 个页面 · ${visible.length} 张画板`);
    status.setAttribute("role", "status");
    function setHand(value: boolean) {
      hand = value;
      workspace.dataset.hand = String(value || space);
      select.setAttribute("aria-pressed", String(!value));
      drag.setAttribute("aria-pressed", String(value));
    }
    setHand(hand);
    let fit = 1;
    function transform() {
      stage.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${pan.scale * fit})`;
    }
    function zoom(factor: number, x = workspace.clientWidth / 2, y = workspace.clientHeight / 2) {
      const next = Math.max(.35, Math.min(6, pan.scale * factor));
      const ratio = next / pan.scale;
      pan = { x: x - (x - pan.x) * ratio, y: y - (y - pan.y) * ratio, scale: next };
      transform();
    }
    function fitStage() {
      if (!boards.offsetWidth) return;
      fit = Math.min(1, (workspace.clientWidth - 92) / boards.offsetWidth, (workspace.clientHeight - 80) / boards.offsetHeight);
      fit = Math.max(.025, fit);
      stage.style.left = `${Math.max(20, (workspace.clientWidth - boards.offsetWidth * fit) / 2)}px`;
      stage.style.top = "36px";
      transform();
    }
    resize = new ResizeObserver(fitStage);
    resize.observe(workspace);
    fitStage();
    workspace.onwheel = event => {
      event.preventDefault();
      const frame = stage.getBoundingClientRect();
      zoom(Math.exp(-event.deltaY * .0015), event.clientX - frame.left + pan.x, event.clientY - frame.top + pan.y);
    };
    workspace.onpointerdown = event => {
      if (event.button !== 0 || (!hand && !space && (event.target as HTMLElement).closest("button,details"))) return;
      const start = { x: event.clientX - pan.x, y: event.clientY - pan.y };
      workspace.setPointerCapture(event.pointerId);
      workspace.onpointermove = next => {
        pan.x = next.clientX - start.x;
        pan.y = next.clientY - start.y;
        transform();
      };
      workspace.onlostpointercapture = () => { workspace.onpointermove = null; };
    };
    view.onkeydown = event => {
      if (event.code !== "Space" || isTyping(event.target) || (event.target as HTMLElement).closest("button, summary, dialog")) return;
      event.preventDefault();
      space = true;
      setHand(hand);
    };
    view.onkeyup = event => { if (event.code === "Space") { space = false; setHand(hand); } };
    workspace.tabIndex = 0;
  }

  function renderPagePicker(picker: HTMLElement, pages: string[]) {
    picker.querySelector("section")?.remove();
    const draft = new Set(pageFilter ?? pages);
    const panel = append(picker, "section");
    const header = append(panel, "header");
    append(header, "strong", "筛选页面");
    const selectAll = action(header, "全选", () => {
      for (const page of pages) draft.add(page);
      for (const input of panel.querySelectorAll("input")) input.checked = true;
      updateButton();
    });
    selectAll.disabled = !pages.length;
    const list = append(panel, "div");
    for (const page of pages) {
      const row = append(list, "div");
      const label = append(row, "label");
      const input = append(label, "input");
      input.type = "checkbox";
      input.checked = draft.has(page);
      input.onchange = () => { if (input.checked) draft.add(page); else draft.delete(page); updateButton(); };
      append(label, "span", page);
      const only = action(row, "只看此页", () => apply(new Set([page])));
      only.setAttribute("aria-label", "只看此页 " + page);
    }
    const applyButton = action(panel, "", () => apply(draft));
    applyButton.className = "project-primary";
    function updateButton() {
      applyButton.textContent = `显示 ${draft.size} 个页面`;
      applyButton.disabled = !draft.size && !!pages.length;
    }
    function apply(selection: Set<string>) {
      pageFilter = selection.size === pages.length ? undefined : selection;
      render();
      view.querySelector<HTMLElement>(".project-picker summary")?.focus();
    }
    updateButton();
  }

  function editConfig() {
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
      update(draftFiles, draft);
      view.querySelector<HTMLElement>(".project-dock > button")?.focus();
    });
    apply.className = "project-primary";
    let draftFiles = files;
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

  function renderPreview(active: OpenBoard) {
    const { board, state, mode } = active;
    const document = board.document;
    const device = index.config.devices[board.device];
    const states = reviewStates(document);
    const header = append(view, "header");
    header.className = "project-header project-preview-header";
    const trail = append(header, "div");
    const back = action(trail, mode === "preview" && active.fromCompare ? "‹ 返回对照" : "‹ 项目画布", () => {
      showLayers = false;
      closePreview();
    });
    back.className = "project-back";
    append(trail, "strong", board.page);
    append(trail, "span", `${board.device || "通用"} · ${document.width} × ${document.height}`);
    append(header, "h1", mode === "preview" ? "预览" : "状态对照");
    const options = append(header, "div");
    const appearance = action(options, "设备外观", () => { chrome = !chrome; render(); view.querySelector<HTMLElement>(".project-chrome-toggle")?.focus(); });
    appearance.className = "project-chrome-toggle";
    appearance.setAttribute("aria-pressed", String(chrome));
    const guides = action(options, "安全区", () => { safe = !safe; render(); view.querySelector<HTMLElement>(".project-safe-toggle")?.focus(); });
    guides.className = "project-safe-toggle";
    guides.setAttribute("aria-pressed", String(safe));
    appearance.disabled = guides.disabled = !device;
    if (mode === "preview") {
      action(options, "对照", () => { showLayers = false; opened = { board, state, mode: "compare" }; render(); }).disabled = states.length < 2;
      const layers = action(options, "图层", () => {
        showLayers = !showLayers;
        render();
        view.querySelector<HTMLElement>(showLayers ? ".project-layer-close" : ".project-layer-toggle")?.focus();
      });
      layers.className = "project-layer-toggle";
      layers.setAttribute("aria-expanded", String(showLayers));
    } else {
      for (const other of variants(board).filter(other => !sameBoard(board, other))) {
        action(options, "切到" + (other.device || "通用"), () => {
          opened = { board: other, state: reviewStates(other.document)[0].id, mode };
          resetLayers();
          render();
          view.querySelector<HTMLElement>(".project-back")?.focus();
        });
      }
    }
    const stage = append(view, "section");
    stage.className = "project-preview";
    stage.dataset.mode = mode;
    const frames = append(stage, "div");
    frames.className = "project-preview-frames";
    let outline: HTMLElement | undefined;
    if (mode === "compare") {
      for (const item of states) {
        const button = action(frames, "", () => {
          opened = { board, mode: "preview", state: item.id, fromCompare: true };
          resetLayers();
          render();
          view.querySelector<HTMLElement>(".project-back")?.focus();
        });
        button.dataset.boardKey = boardKey(board, item.id);
        append(button, "strong", item.name);
        mountFrame(button, board, item.id, device);
      }
    } else {
      const image = mountFrame(frames, board, state, device);
      outline = append(image, "div");
      outline.className = "project-highlight";
      outline.hidden = true;
    }
    const selectState = (id: string, restoreFocus: boolean) => {
      if (id === state) return;
      opened = { ...active, state: id };
      if (!visibleLayers(document, id).some(layer => layer.id === selectedLayer)) selectedLayer = undefined;
      render();
      if (restoreFocus) view.querySelector<HTMLElement>(`[data-thumbnail="${CSS.escape(id)}"]`)?.focus();
    };
    const step = mode === "preview" && document.states.length ? mountStateStrip(stage, document, states, state, selectState) : undefined;
    if (showLayers && outline) {
      const drawer = append(stage, "aside");
      drawer.className = "project-layer-drawer";
      const close = action(drawer, "×", closePreview);
      close.className = "project-layer-close";
      close.setAttribute("aria-label", "关闭图层");
      append(drawer, "p", `${document.id} / ${states.find(item => item.id === state)?.name ?? ""}`);
      const highlight = (layer?: Layer) => {
        if (!outline) return;
        outline.hidden = !layer;
        if (layer) {
          const [x, y, width, height] = layer.portal ?? [0, 0, document.width, document.height];
          Object.assign(outline.style, { left: x / document.width * 100 + "%", top: y / document.height * 100 + "%",
            width: width / document.width * 100 + "%", height: height / document.height * 100 + "%" });
        }
      };
      const inspection = append(drawer, "div");
      mountLayerInspection(inspection, document, state, expanded, selectedLayer, layer => {
        selectedLayer = layer.id;
        for (const row of inspection.querySelectorAll<HTMLElement>("[data-layer-id]")) row.toggleAttribute("data-selected", row.dataset.layerId === layer.id);
        highlight(layer);
        edit.disabled = false;
      });
      highlight(document.layers.find(layer => layer.id === selectedLayer));
      const edit = action(drawer, "编辑所选图层", () => { if (selectedLayer) editBoard(active, selectedLayer); });
      edit.className = "project-primary";
      edit.disabled = !selectedLayer;
    }
    const revision = renderRevision;
    view.onkeyup = null;
    view.onkeydown = event => {
      if (renderRevision !== revision || isTyping(event.target)) return;
      if (event.key === "Escape") { event.preventDefault(); closePreview(); }
      if (step && states.length > 1 && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        step(event.key === "ArrowLeft" ? -1 : 1);
      }
    };
  }

  function mountFrame(parent: HTMLElement, board: Artboard, state: string, device?: ProjectDevice) {
    const { document } = board;
    const frame = append(parent, "div");
    frame.className = "project-device-frame";
    frame.style.setProperty("--artboard-ratio", String(document.width / document.height));
    frame.style.setProperty("--artboard-width", String(document.width));
    frame.style.setProperty("--artboard-height", String(document.height));
    reviewArtwork(frame, document, state);
    if (device && chrome) {
      frame.style.borderRadius = `${device.radius / document.width * 100}% / ${device.radius / document.height * 100}%`;
      if (device.chrome === "phone") {
        const system = append(frame, "div");
        system.className = "project-phone-chrome";
        append(system, "span", "9:41");
        append(system, "span", "▮▮▮ ▱");
      }
      if (device.overlay) {
        const overlayPath = decodeURIComponent(new URL(device.overlay, "https://design.invalid/").pathname.slice(1));
        const overlay = files.overlays.get(overlayPath);
        if (overlay) {
          const image = append(frame, "img");
          image.className = "project-device-overlay";
          image.alt = "";
          image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(overlay);
        }
      }
    }
    if (device && safe) {
      const { top, right, bottom, left } = device.safeArea;
      const lines = append(frame, "div");
      lines.className = "project-safe-area";
      lines.style.inset = `${top / document.height * 100}% ${right / document.width * 100}% ${bottom / document.height * 100}% ${left / document.width * 100}%`;
    }
    return frame;
  }

  function editBoard(active: OpenBoard, layer: string) {
    const path = active.board.path;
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
      documentOptions: index.sizes.get(path),
      onChange(next) { files.sources.set(path, next); },
      onError(error) { fileControls.querySelector("#error")!.textContent = error.message; },
      onProject() {
        editor.destroy();
        editorRoot.remove();
        fileControls.hidden = true;
        fileControls.querySelector("#error")!.textContent = "";
        index = indexProject(files, config);
        const board = index.boards.find(other => sameBoard(active.board, other));
        opened = board ? { ...active, board } : undefined;
        view.hidden = false;
        render();
        view.querySelector<HTMLElement>(".project-layer-close")?.focus();
      },
    });
    editor.openRegion(active.board.document.id, undefined, active.state);
    editor.editLayer(active.board.document.id, active.state, layer);
  }
  render();
}
