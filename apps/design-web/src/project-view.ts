import { compileScene } from "@lonyi/lloom-scene";
import { mountArtwork } from "./artwork.js";
import type { Layer } from "@lonyi/lloom-core";
import type { ProjectWindow } from "../../design-project.cjs";
import { visibleLayers } from "@lonyi/lloom-editor";
import { indexProject, projectSvg, type Artboard, type ArtboardContent, type ProjectFiles } from "./project-data.js";
import { action, append, isTyping, mountLayerInspection, mountStateStrip, reviewArtwork, reviewStates } from "./review.js";

const sameBoard = (first: Artboard, second: Artboard) => first.page === second.page && first.device === second.device;
function boardStates(board: Artboard) {
  const states = new Map<string, { id: string; name: string }>();
  for (const area of [board, ...board.areas]) {
    for (const { id, name } of area.document.states) {
      if (!states.has(id)) states.set(id, { id, name });
    }
  }
  return states.size ? [...states.values()] : reviewStates(board.document);
}

function contentState(content: ArtboardContent, state: string) {
  const states = reviewStates(content.document);
  return states.find(item => item.id === state)?.id ?? states[0].id;
}

type OpenBoard = { board: Artboard; state: string; mode: "preview" | "compare"; fromCompare?: boolean; area?: string };

interface ProjectAction {
  label: string;
  run: (openDirectory?: boolean) => void;
}

interface ProjectHost {
  applicationOverview?: boolean;
  openProject?: () => void;
  configure: (project: { files: ProjectFiles; config: string; apply: (files: ProjectFiles, config: string) => void }) => ProjectAction;
  source: (board: ArtboardContent, state: string, layer?: string) => ProjectAction & { disabled?: boolean };
}

export function mountProject(root: HTMLElement, files: ProjectFiles, config: string, host: ProjectHost) {
  let index = indexProject(files, config);
  const view = append(root, "div");
  view.className = "design-project";
  view.classList.toggle("design-application", !!host.applicationOverview);
  let showHost = true;
  let overviewScroll = { top: 0, left: 0 };
  let navigationScroll = 0;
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
  let renderRevision = 0;
  const artwork: ReturnType<typeof mountArtwork>[] = [];

  const boardKey = (board: Artboard, type: string) => JSON.stringify([board.page, board.device, type]);
  const variants = (board: Artboard) => index.boards.filter(other => other.page === board.page);
  const focus = (key: string | undefined) => {
    if (key) view.querySelector<HTMLElement>(`[data-board-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  };
  function open(board: Artboard, mode: OpenBoard["mode"], key: string) {
    origin = key;
    opened = { board, mode, state: boardStates(board)[0].id };
    showLayers = safe = false;
    chrome = host.applicationOverview ? showHost : false;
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
    replaceIndex(nextFiles, draft);
    pan = { x: 0, y: 0, scale: 1 };
    overviewScroll = { top: 0, left: 0 };
    navigationScroll = 0;
    deviceFilter.clear();
    pageFilter = undefined;
    opened = undefined;
    render();
  }
  function replaceIndex(nextFiles: ProjectFiles, draft: string) {
    index = indexProject(nextFiles, draft);
    files = nextFiles;
    config = draft;
  }

  function refresh(nextFiles: ProjectFiles, draft: string) {
    replaceIndex(nextFiles, draft);
    deviceFilter = new Set([...deviceFilter].filter(device => index.boards.some(board => board.device === device)));
    if (pageFilter) {
      pageFilter = new Set([...pageFilter].filter(page => index.boards.some(board => board.page === page)));
      if (!pageFilter.size) pageFilter = undefined;
    }
    if (opened) {
      const active = opened;
      const board = index.boards.find(other => sameBoard(active.board, other));
      opened = board ? { ...active, board, state: boardStates(board).find(state => state.id === active.state)?.id
        ?? boardStates(board)[0].id } : undefined;
      if (opened) {
        const selectedArea = opened.area;
        const area = opened.board.areas.find(item => item.name === selectedArea) ?? opened.board;
        if (area.name !== opened.area) opened.area = area.name;
        if (!visibleLayers(area.document, contentState(area, opened.state)).some(layer => layer.id === selectedLayer)) resetLayers();
      } else resetLayers();
    }
    render();
  }

  function render() {
    renderRevision++;
    resize?.disconnect();
    for (const item of artwork.splice(0)) item.destroy();
    const nav = view.querySelector(".application-nav");
    if (nav) navigationScroll = nav.scrollTop;
    view.replaceChildren();
    if (host.applicationOverview) {
      renderApplicationShell();
      if (opened) renderPreview(opened);
      else renderApplicationOverview();
    } else if (opened) renderPreview(opened);
    else renderOverview();
  }

  function pageGroups(pages: string[]) {
    const groups = new Map<string, string[]>();
    for (const page of pages) {
      const path = page.includes("/") ? page.slice(0, page.lastIndexOf("/")) : "";
      const group = groups.get(path) ?? [];
      group.push(page);
      groups.set(path, group);
    }
    return groups;
  }

  const pageName = (page: string) => page.slice(page.lastIndexOf("/") + 1) || page;
  const devicesInUse = () => [...Object.keys(index.config.windows), ""]
    .filter(device => index.boards.some(board => board.device === device));

  function renderApplicationShell() {
    const bar = append(view, "header");
    bar.className = "application-bar";
    const brand = append(bar, "div");
    const mark = append(brand, "span", "◇");
    mark.className = "project-mark";
    mark.setAttribute("aria-hidden", "true");
    append(brand, "strong", "lloom Design").className = "application-brand";
    append(bar, "strong", index.config.name).className = "application-project-name";
    const configure = host.configure({ files, config, apply: update });
    action(bar, configure.label, () => configure.run()).className = "application-config";

    const rail = append(view, "aside");
    rail.className = "application-rail";
    const nav = append(rail, "nav");
    nav.className = "application-nav";
    nav.setAttribute("aria-label", "应用导航");
    function link(parent: HTMLElement, key: string, label: string, selected: boolean, run: () => void) {
      const button = action(parent, label, () => {
        opened = undefined;
        run();
        overviewScroll = { top: 0, left: 0 };
        render();
        view.querySelector<HTMLElement>(`[data-navigation="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
      });
      button.dataset.navigation = key;
      button.setAttribute("aria-pressed", String(selected));
      return button;
    }
    link(nav, "all", "应用总览", !opened && !pageFilter && !deviceFilter.size, () => {
      pageFilter = undefined;
      deviceFilter.clear();
    });
    append(nav, "h2", "页面");
    for (const [path, pages] of pageGroups([...new Set(index.boards.map(board => board.page))])) {
      const group = append(nav, "div");
      if (path) append(group, "h3", path);
      for (const page of pages) {
        const current = opened?.board.page ?? (pageFilter?.size === 1 ? [...pageFilter][0] : undefined);
        const button = link(group, "page:" + page, pageName(page), current === page, () => {
          pageFilter = pageFilter?.has(page) ? undefined : new Set([page]);
        });
        button.title = page;
      }
    }
    append(nav, "h2", "视窗");
    for (const device of devicesInUse()) {
      link(nav, "device:" + device, device || "通用", opened ? opened.board.device === device : deviceFilter.has(device), () => {
        deviceFilter = deviceFilter.has(device) ? new Set() : new Set([device]);
      });
    }
    nav.scrollTop = navigationScroll;
    action(rail, "打开工程…", () => {
      if (host.openProject) host.openProject();
      else configure.run(true);
    });
  }

  function mountHostSwitch(parent: HTMLElement, active: boolean, select: (value: boolean) => void) {
    const toggle = append(parent, "div");
    toggle.className = "application-host-switch";
    toggle.setAttribute("role", "group");
    toggle.setAttribute("aria-label", "视窗显示方式");
    for (const [label, value] of [["显示宿主", true], ["仅看内容", false]] as const) {
      const button = action(toggle, label, () => {
        if (active === value) return;
        select(value);
        render();
        view.querySelector<HTMLElement>(`.application-host-switch button[data-host="${value}"]`)?.focus({ preventScroll: true });
      });
      button.dataset.host = String(value);
      button.setAttribute("aria-pressed", String(active === value));
    }
  }

  function renderApplicationOverview() {
    view.onkeydown = view.onkeyup = null;
    const section = append(view, "section");
    section.className = "application-workspace";
    const title = append(section, "header");
    append(title, "h1", "应用总览");
    const pages = [...new Set(index.boards.map(board => board.page))].filter(page => !pageFilter || pageFilter.has(page));
    const devices = devicesInUse().filter(device => !deviceFilter.size || deviceFilter.has(device));
    const visible = index.boards.filter(board => pages.includes(board.page) && devices.includes(board.device));
    const status = append(title, "span", `${pages.length} 个页面 / ${devices.length} 个视窗 / ${visible.length} 张画板`);
    status.setAttribute("role", "status");
    mountHostSwitch(title, showHost, value => { showHost = value; });
    const scroll = append(section, "div");
    scroll.className = "application-matrix";
    scroll.tabIndex = 0;
    scroll.setAttribute("aria-label", "页面与视窗");
    if (visible.length) {
      const table = append(scroll, "table");
      table.setAttribute("aria-label", "页面与视窗");
      const columns = append(table, "colgroup");
      append(columns, "col").style.width = "148px";
      const deviceColumns = devices.map(() => append(columns, "col"));
      const headings = append(append(table, "thead"), "tr");
      append(headings, "th", "页面").scope = "col";
      for (const name of devices) {
        const heading = append(headings, "th");
        heading.scope = "col";
        append(heading, "strong", name || "通用");
        const device = index.config.windows[name];
        const areaCount = Object.keys(device?.viewports ?? {}).length;
        const size = areaCount < 2 ? device?.viewports?.default ?? device : undefined;
        if (size) append(heading, "span", `${size.width} × ${size.height}`);
        else if (areaCount) append(heading, "span", `${areaCount} 个内容区`);
      }
      const lookup = new Map(visible.map(board => [boardKey(board, ""), board]));
      let scale = 1;
      const columnWidths = new Map(devices.map(device => [device, 0]));
      const thumbnails = new Map<HTMLButtonElement, number>();
      for (const board of visible) {
        const hostSize = frameSize(board, index.config.windows[board.device], true);
        const width = Math.max(hostSize.width, board.document.width);
        const height = Math.max(hostSize.height, board.document.height);
        scale = Math.min(scale, 484 / width, 280 / height);
        columnWidths.set(board.device, Math.max(width, columnWidths.get(board.device) ?? 0));
      }
      for (const [path, group] of pageGroups(pages)) {
        const body = append(table, "tbody");
        if (path) {
          const row = append(body, "tr");
          row.className = "application-page-group";
          const heading = append(row, "th", path);
          heading.scope = "rowgroup";
          heading.colSpan = devices.length + 1;
        }
        for (const page of group) {
          const row = append(body, "tr");
          const heading = append(row, "th");
          heading.scope = "row";
          append(heading, "strong", pageName(page));
          if (visible.some(board => board.page === page && board.entry)) append(heading, "small", "入口");
          for (const name of devices) {
            const cell = append(row, "td");
            const board = lookup.get(JSON.stringify([page, name, ""]));
            if (!board) {
              cell.setAttribute("aria-label", "没有画板");
              continue;
            }
            const { document } = board;
            const states = boardStates(board);
            const key = boardKey(board, "preview");
            const card = action(cell, "", () => open(board, "preview", key));
            card.className = "application-board";
            const dimensions = board.areas.length > 1 ? `${board.areas.length} 个内容区` : `${document.width} × ${document.height}`;
            card.title = `预览 ${page} · ${name || "通用"} · ${dimensions}`;
            card.setAttribute("aria-label", card.title);
            card.dataset.boardKey = key;
            const device = index.config.windows[name];
            const parts = mountFrame(card, board, states[0].id, device, { showHost });
            thumbnails.set(card, frameSize(board, device, showHost).width);
            parts.frame.classList.add("application-thumbnail");
            if (!name) append(cell, "small", `${document.width} × ${document.height}`);
            if (states.length > 1) {
              const key = boardKey(board, "compare");
              const compare = action(cell, `${states.length} 个状态 ›`, () => open(board, "compare", key));
              compare.className = "application-compare";
              compare.dataset.boardKey = key;
              compare.setAttribute("aria-label", `${page} · ${name || "通用"} · ${states.length} 个状态`);
            }
          }
        }
      }
      const naturalWidth = [...columnWidths.values()].reduce((sum, width) => sum + width, 0);
      const minScale = Math.min(scale, 180 / Math.max(...columnWidths.values()));
      function fitThumbnails() {
        const available = scroll.clientWidth - 148 - devices.length * 24;
        const fittedScale = Math.max(minScale, Math.min(scale, available / naturalWidth));
        for (const [position, width] of [...columnWidths.values()].entries())
          deviceColumns[position].style.width = Math.max(104, width * fittedScale + 24) + "px";
        for (const [card, width] of thumbnails) card.style.width = width * fittedScale + "px";
      }
      resize = new ResizeObserver(fitThumbnails);
      resize.observe(scroll);
      fitThumbnails();
    } else append(scroll, "p", index.boards.length ? "当前筛选下没有画板。" : "工程中没有标注 @page 的页面。");
    scroll.scrollTo(overviewScroll);
    scroll.onscroll = () => { overviewScroll = { top: scroll.scrollTop, left: scroll.scrollLeft }; };
    mountDiagnostics(section);
  }

  function mountDiagnostics(parent: HTMLElement) {
    if (!index.diagnostics.length) return;
    const issues = append(parent, "details");
    issues.className = "project-diagnostics";
    append(issues, "summary", `${index.diagnostics.length} 条工程诊断`);
    const list = append(issues, "ul");
    for (const diagnostic of index.diagnostics) append(list, "li", diagnostic);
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
    choices.setAttribute("aria-label", "筛选视窗");
    const devices = [...Object.keys(index.config.windows), ""].filter(device => index.boards.some(board => board.device === device));
    const all = action(choices, "全部视窗", () => {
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
        const device = index.config.windows[board.device];
        const size = frameSize(board, device, false);
        card.style.width = size.width + "px";
        card.style.height = size.height + "px";
        const { frame } = mountFrame(card, board, boardStates(board)[0].id, device, { showHost: false });
        frame.classList.add("application-thumbnail");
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
    mountDiagnostics(workspace);

    const footer = append(view, "footer");
    footer.className = "project-dock";
    const configuration = host.configure({ files, config, apply: update });
    action(footer, configuration.label, () => configuration.run());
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

  function renderPreview(active: OpenBoard) {
    const { board, state, mode } = active;
    const area = board.areas.find(item => item.name === active.area) ?? board;
    const document = area.document;
    const localState = contentState(area, state);
    const device = index.config.windows[board.device];
    const states = boardStates(board);
    const surface = host.applicationOverview ? append(view, "section") : view;
    if (surface !== view) surface.className = "application-detail";
    const header = append(surface, "header");
    header.className = "project-header project-preview-header";
    const trail = append(header, "div");
    const back = action(trail, mode === "preview" && active.fromCompare ? "‹ 返回对照" : host.applicationOverview ? "‹ 应用总览" : "‹ 项目画布", () => {
      showLayers = false;
      closePreview();
    });
    back.className = "project-back";
    append(trail, "strong", board.page);
    const dimensions = board.areas.length > 1 ? `${board.areas.length} 个内容区` : `${document.width} × ${document.height}`;
    append(trail, "span", `${board.device || "通用"} · ${dimensions}`);
    append(header, "h1", mode === "preview" ? "预览" : "状态对照");
    const options = append(header, "div");
    if (host.applicationOverview) mountHostSwitch(options, chrome, value => { chrome = value; });
    else {
      const appearance = action(options, "视窗外观", () => {
        chrome = !chrome;
        render();
        view.querySelector<HTMLElement>(".project-chrome-toggle")?.focus();
      });
      appearance.className = "project-chrome-toggle";
      appearance.setAttribute("aria-pressed", String(chrome));
      appearance.disabled = !device;
    }
    const guides = action(options, "安全区", () => { safe = !safe; render(); view.querySelector<HTMLElement>(".project-safe-toggle")?.focus(); });
    guides.className = "project-safe-toggle";
    guides.setAttribute("aria-pressed", String(safe));
    guides.disabled = !device;
    if (mode === "preview") {
      action(options, "对照", () => { showLayers = false; opened = { board, state, mode: "compare" }; render(); }).disabled = states.length < 2;
      const layers = action(options, "图层", () => {
        showLayers = !showLayers;
        render();
        view.querySelector<HTMLElement>(showLayers ? ".project-layer-close" : ".project-layer-toggle")?.focus();
      });
      layers.className = "project-layer-toggle";
      layers.setAttribute("aria-expanded", String(showLayers));
    }
    if (mode === "compare" || host.applicationOverview) {
      for (const other of variants(board).filter(other => !sameBoard(board, other))) {
        action(options, "切到" + (other.device || "通用"), () => {
          const targetStates = boardStates(other);
          const nextState = host.applicationOverview ? targetStates.find(item => item.id === state) : undefined;
          opened = { ...active, board: other, state: nextState?.id ?? targetStates[0].id };
          resetLayers();
          render();
          view.querySelector<HTMLElement>(".project-back")?.focus();
        });
      }
    }
    const stage = append(surface, "section");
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
        mountFrame(button, board, item.id, device, { showHost: chrome });
      }
    } else {
      const preview = host.applicationOverview ? append(frames, "div") : frames;
      if (host.applicationOverview) {
        preview.className = "application-preview";
        const viewport = area.viewport;
        const label = append(preview, "div");
        label.className = "application-frame-label";
        if (chrome && device) append(label, "span", `宿主 ${device.width} × ${device.height}`);
        if (board.areas.length > 1) append(label, "strong", board.areas.map(item => item.name).join(" · "));
        else append(label, "strong", chrome && viewport
          ? `内容区 ${viewport.width} × ${viewport.height} · X ${viewport.x} · Y ${viewport.y}`
          : `内容区 ${document.width} × ${document.height} · 原点 (0, 0)`);
      }
      const { contents } = mountFrame(preview, board, state, device, { showHost: chrome, live: true, guides: !!host.applicationOverview });
      outline = append(contents.get(area.name)!, "div");
      outline.className = "project-highlight";
      outline.hidden = true;
    }
    const selectState = (id: string, restoreFocus: boolean) => {
      if (id === state) return;
      opened = { ...active, state: id };
      if (!visibleLayers(document, contentState(area, id)).some(layer => layer.id === selectedLayer)) selectedLayer = undefined;
      render();
      if (restoreFocus) view.querySelector<HTMLElement>(`[data-thumbnail="${CSS.escape(id)}"]`)?.focus();
    };
    const step = mode === "preview" && states.some(item => item.id) ? mountStateStrip(stage, document, states, state, selectState,
      (button, id) => {
        const { frame } = mountFrame(button, board, id, device, { showHost: chrome });
        frame.classList.add("project-state-thumbnail");
      }) : undefined;
    if (showLayers && outline) {
      const drawer = append(stage, "aside");
      drawer.className = "project-layer-drawer";
      const close = action(drawer, "×", closePreview);
      close.className = "project-layer-close";
      close.setAttribute("aria-label", "关闭图层");
      if (board.areas.length > 1) {
        const label = append(drawer, "label", "内容区");
        const picker = append(label, "select");
        picker.setAttribute("aria-label", "内容区");
        for (const item of board.areas) {
          const option = append(picker, "option", item.name);
          option.value = item.name;
        }
        picker.value = area.name;
        picker.onchange = () => {
          opened = { ...active, area: picker.value };
          resetLayers();
          render();
          view.querySelector<HTMLElement>(".project-layer-drawer select")?.focus();
        };
      }
      append(drawer, "p", `${document.id} / ${reviewStates(document).find(item => item.id === localState)?.name ?? ""}`);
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
      mountLayerInspection(inspection, document, localState, expanded, selectedLayer, layer => {
        selectedLayer = layer.id;
        for (const row of inspection.querySelectorAll<HTMLElement>("[data-layer-id]")) row.toggleAttribute("data-selected", row.dataset.layerId === layer.id);
        highlight(layer);
        edit.disabled = !!host.source(area, localState, selectedLayer).disabled;
      });
      highlight(document.layers.find(layer => layer.id === selectedLayer));
      const source = host.source(area, localState, selectedLayer);
      const edit = action(drawer, source.label, () => host.source(area, localState, selectedLayer).run());
      edit.className = "project-primary";
      edit.disabled = !!source.disabled;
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

  function frameSize(board: Artboard, device: ProjectWindow | undefined, showHost: boolean) {
    if (showHost && device && (device.viewports || device.background)) return { ...device, x: 0, y: 0 };
    if (board.areas.length === 1) return { width: board.document.width, height: board.document.height, x: 0, y: 0 };
    const rectangles = board.areas.map(area => area.viewport!);
    const x = Math.min(...rectangles.map(rect => rect.x));
    const y = Math.min(...rectangles.map(rect => rect.y));
    const width = Math.max(...rectangles.map(rect => rect.x + rect.width)) - x;
    const height = Math.max(...rectangles.map(rect => rect.y + rect.height)) - y;
    return { width, height, x, y };
  }

  function mountFrame(parent: HTMLElement, board: Artboard, state: string, device: ProjectWindow | undefined,
    { showHost, live = false, guides = false }: { showHost: boolean; live?: boolean; guides?: boolean }) {
    const bounds = frameSize(board, device, showHost);
    const { width, height } = bounds;
    const frame = append(parent, "div");
    frame.className = "project-device-frame";
    frame.style.setProperty("--artboard-ratio", String(width / height));
    frame.style.setProperty("--artboard-width", String(width));
    if (showHost && device?.background) mountSvg(frame, device.background, "project-device-background");
    const contents = new Map<string, HTMLElement>();
    const outlines = [];
    for (const item of board.areas) {
      const { document } = item;
      const viewport = showHost || board.areas.length > 1 ? item.viewport : undefined;
      let content = frame;
      if (viewport || width !== document.width || height !== document.height) {
        const area = append(frame, "div");
        area.className = "project-device-viewport";
        area.dataset.viewport = item.name;
        const position = {
          left: ((viewport?.x ?? 0) - bounds.x) / width * 100 + "%",
          top: ((viewport?.y ?? 0) - bounds.y) / height * 100 + "%",
          width: (viewport?.width ?? width) / width * 100 + "%",
          height: (viewport?.height ?? height) / height * 100 + "%",
        };
        Object.assign(area.style, position);
        content = append(area, "div");
        content.className = "project-device-content";
        content.style.width = document.width / (viewport?.width ?? width) * 100 + "%";
        content.style.height = document.height / (viewport?.height ?? height) * 100 + "%";
        if (showHost && viewport && guides) outlines.push({ position, name: item.name });
      }
      contents.set(item.name, content);
      const localState = contentState(item, state);
      if (live) {
        const scene = compileScene(document, { layers: visibleLayers(document, localState) });
        const drawing = mountArtwork(content);
        drawing.update(scene, scene.frame);
        artwork.push(drawing);
      } else reviewArtwork(content, document, localState);
      if (device && safe && item.name === "default") {
        const { top, right, bottom, left } = device.safeArea;
        const lines = append(content, "div");
        lines.className = "project-safe-area";
        lines.style.inset = `${top / document.height * 100}% ${right / document.width * 100}% ${bottom / document.height * 100}% ${left / document.width * 100}%`;
      }
    }
    if (showHost && device) {
      frame.style.borderRadius = `${device.radius / width * 100}% / ${device.radius / height * 100}%`;
      if (device.chrome === "phone") {
        const system = append(frame, "div");
        system.className = "project-phone-chrome";
        append(system, "span", "9:41");
        append(system, "span", "▮▮▮ ▱");
      }
      if (device.overlay) mountSvg(frame, device.overlay, "project-device-overlay");
    }
    for (const { position, name } of outlines) {
      const outline = append(frame, "div");
      outline.className = "project-viewport-guide";
      Object.assign(outline.style, position);
      if (board.areas.length > 1) append(outline, "span", name);
    }
    return { frame, contents };
  }

  function mountSvg(parent: HTMLElement, path: string, className: string) {
    const svg = projectSvg(files, path);
    if (!svg) return;
    const image = append(parent, "img");
    image.className = className;
    image.alt = "";
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.toWellFormed());
  }

  render();
  return { refresh, view, documentOptions: (path: string) => index.sizes.get(path) };
}
