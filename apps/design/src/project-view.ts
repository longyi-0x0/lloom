import { compileScene } from "@lonyi/lloom-scene";
import { mountArtwork } from "./artwork.js";
import { resolveStateId, type Layer } from "@lonyi/lloom-core";
import { createPrototype } from "./prototype.mjs";
import { projectSpacePath, type ProjectSurface } from "../../design-project.cjs";
import { visibleLayers } from "@lonyi/lloom-editor";
import { indexProject, projectConditions, projectSvg, type Artboard, type ArtboardContent, type ProjectFiles } from "./project-data.js";
import { action, append, isTyping, mountLayerInspection, reviewArtwork, reviewStates } from "./review.js";

const hasHost = (surface?: ProjectSurface) => !!surface && (surface.viewportMode !== "full" || !!surface.background);
const sameBoard = (first: Artboard, second: Artboard) => first.page === second.page && first.space === second.space;
function boardStates(board: Artboard) {
  const states = new Map<string, { id: string; name: string }>();
  for (const area of [board, ...board.areas]) {
    for (const { id, name } of area.document.states) {
      if (!states.has(id)) states.set(id, { id, name });
    }
  }
  return states.size ? [...states.values()] : reviewStates(board.document);
}

function initialBoardState(board: Artboard) {
  return resolveStateId(board.document) ?? boardStates(board)[0].id;
}

function contentState(content: ArtboardContent, state: string) {
  const states = reviewStates(content.document);
  return states.find(item => item.id === state)?.id ?? resolveStateId(content.document) ?? states[0].id;
}

type OpenBoard = { board: Artboard; state: string; mode: "preview" | "compare"; fromCompare?: boolean; area?: string };

interface ProjectAction {
  label: string;
  run: (openDirectory?: boolean) => void;
}

interface ProjectHost {
  saveStatus?: () => string;
  createPage?: (path: string, source: string) => Promise<void>;
  openProject?: () => void;
  configure: (project: { files: ProjectFiles; config: string; apply: (files: ProjectFiles, config: string) => void }) => ProjectAction;
  source: (board: ArtboardContent, state: string, layer?: string) => ProjectAction & { disabled?: boolean };
}

export function mountProject(root: HTMLElement, files: ProjectFiles, config: string, host: ProjectHost) {
  let choices = new Map<string, string>();
  let index = indexProject(files, config);
  const view = append(root, "div");
  view.className = "design-project design-application";
  let showHost = true;
  let overviewScroll = { top: 0, left: 0 };
  let navigationScroll = 0;
  let opened: OpenBoard | undefined;
  let origin: string | undefined;
  let showLayers = false;
  let chrome = false;
  let safe = false;
  let selectedLayer: string | undefined;
  const expanded = new Set<string>();
  let selectedBoard: Artboard | undefined;
  let running: Artboard | undefined;
  let grouping: "page" | "platform" = "page";
  let flow = false;
  let flowSpace = "";
  let zoom = 1 / 3;
  let navigationSearch = "";
  const collapsed = new Set<string>();
  let renderRevision = 0;
  const artwork: ReturnType<typeof mountArtwork>[] = [];

  const boardKey = (board: Artboard, type: string) => JSON.stringify([board.page, board.space, type]);
  const variants = (board: Artboard) => index.boards.filter(other => other.page === board.page);
  const focus = (key: string | undefined) => {
    if (key) view.querySelector<HTMLElement>(`[data-board-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  };
  function open(board: Artboard, mode: OpenBoard["mode"], key: string) {
    const previousState = opened?.board.page === board.page ? opened.state : undefined;
    origin = key;
    selectedBoard = board;
    flow = false;
    const state = boardStates(board).find(item => item.id === previousState)?.id ?? initialBoardState(board);
    opened = { board, mode, state };
    showLayers = safe = false;
    chrome = showHost;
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
    choices.clear();
    replaceIndex(nextFiles, draft);
    overviewScroll = { top: 0, left: 0 };
    navigationScroll = 0;
    selectedBoard = running = undefined;
    grouping = "page";
    flow = false;
    flowSpace = "";
    navigationSearch = "";
    collapsed.clear();
    opened = undefined;
    render();
  }
  function replaceIndex(nextFiles: ProjectFiles, draft: string) {
    index = indexProject(nextFiles, draft, Object.fromEntries(choices));
    files = nextFiles;
    config = draft;
  }

  function refresh(nextFiles: ProjectFiles, draft: string) {
    replaceIndex(nextFiles, draft);
    const updated = (board?: Artboard) => board && index.boards.find(other => sameBoard(board, other));
    selectedBoard = updated(selectedBoard);
    running = updated(running);
    if (opened) {
      const active = opened;
      const board = index.boards.find(other => sameBoard(active.board, other));
      opened = board ? { ...active, board, state: boardStates(board).find(state => state.id === active.state)?.id
        ?? initialBoardState(board) } : undefined;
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
    for (const item of artwork.splice(0)) item.destroy();
    const nav = view.querySelector(".application-nav");
    if (nav) navigationScroll = nav.scrollTop;
    view.replaceChildren();
    if (running) renderRuntime(running);
    else {
      renderApplicationShell();
      if (opened) renderPreview(opened);
      else renderApplicationOverview();
    }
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
  const spaceLabel = (space: string) => space ? space.replace("/", " / ") : "通用";
  const cardSpace = (space: string) => Object.keys(index.config.platforms).length === 1
    ? index.spaces.get(space)?.surface || spaceLabel(space) : spaceLabel(space);
  const populatedSpaces = () => [...new Set(index.boards.map(board => board.space))];
  const flowSpaces = () => populatedSpaces().filter(Boolean);
  const boardsOn = (space: string) => index.boards.filter(board => board.space === space);

  function renderApplicationShell() {
    const rail = append(view, "aside");
    rail.className = "application-rail";
    const brand = append(rail, "header");
    brand.className = "application-brand";
    const mark = append(brand, "span", "▮▮▮");
    mark.className = "application-mark";
    mark.setAttribute("aria-hidden", "true");
    const name = append(brand, "strong", index.config.name);
    name.title = index.config.name;
    const picker = append(brand, "select");
    picker.setAttribute("aria-label", "分组方式");
    for (const [value, label] of [["page", "按页面"], ["platform", "按平台"]]) {
      append(picker, "option", label).value = value;
    }
    picker.value = grouping;
    picker.onchange = () => {
      grouping = picker.value === "platform" ? "platform" : "page";
      navigationScroll = 0;
      rail.querySelector("nav")?.scrollTo(0, 0);
      if (!opened && !flow && selectedBoard) revealBoard(selectedBoard);
      else render();
      view.querySelector<HTMLSelectElement>(".application-brand select")?.focus();
    };
    const search = append(rail, "input");
    search.type = "search";
    search.className = "application-search";
    search.placeholder = grouping === "page" ? "搜索页面" : "搜索平台、空间或页面";
    search.setAttribute("aria-label", search.placeholder);
    search.value = navigationSearch;
    search.oninput = () => {
      navigationSearch = search.value;
      renderTree();
    };
    const nav = append(rail, "nav");
    nav.className = "application-nav";
    nav.setAttribute("aria-label", "应用导航");

    function renderTree() {
      nav.replaceChildren();
      const query = navigationSearch.trim().toLocaleLowerCase();
      const matches = (label: string) => label.toLocaleLowerCase().includes(query);
      const current = opened?.board ?? selectedBoard;
      function link(parent: HTMLElement, page: string, space?: string, label = pageName(page)) {
        const board = index.boards.find(board => board.page === page && (space === undefined || board.space === space));
        if (!board) return;
        const active = current?.page === page && (space === undefined || current.space === space);
        const button = action(parent, label, () => {
          const selection = opened?.board ?? selectedBoard;
          const target = selection?.page === page && (space === undefined || selection.space === space) ? selection : board;
          if (opened) open(target, "preview", boardKey(target, "preview"));
          else if (flow) {
            flowSpace = target.space;
            selectedBoard = target;
            render();
          } else revealBoard(target);
          view.querySelector<HTMLElement>(`[data-navigation="${CSS.escape(button.dataset.navigation!)}"]`)?.focus({ preventScroll: true });
        });
        if (label !== pageName(page)) {
          append(button, "small", pageName(page));
          button.classList.add("application-single-space");
        }
        button.dataset.navigation = JSON.stringify([page, space]);
        button.setAttribute("aria-pressed", String(active));
        button.title = space ? `${spaceLabel(space)} · ${page}` : page;
      }

      function branch(parent: HTMLElement, key: string, label: string, count?: number) {
        const details = append(parent, "details");
        details.open = !!query || !collapsed.has(key);
        const summary = append(details, "summary", label);
        if (count !== undefined) append(summary, "small", String(count));
        summary.onclick = event => {
          if (query) event.preventDefault();
          else if (details.open) collapsed.add(key);
          else collapsed.delete(key);
        };
        return details;
      }

      if (grouping === "page") {
        append(nav, "h2", "页面");
        const pages = [...new Set(index.boards.map(board => board.page))].filter(matches);
        for (const [path, members] of pageGroups(pages)) {
          const parent = path ? branch(nav, "page:" + path, path) : nav;
          for (const page of members) link(parent, page);
        }
        return;
      }

      nav.classList.add("application-platforms");
      append(nav, "h2", "平台");
      for (const platform of Object.keys(index.config.platforms)) {
        const spaces = [...index.spaces].filter(([, space]) => space.platform === platform).map(([path, { surface }]) => {
          const boards = boardsOn(path);
          const matching = boards.filter(board => matches(platform) || matches(surface) || matches(board.page));
          return { path, surface, boards, matching };
        });
        const matchingSpaces = spaces.filter(space => space.matching.length);
        if (!matchingSpaces.length) continue;
        const count = spaces.reduce((total, space) => total + space.boards.length, 0);
        const parent = branch(nav, "platform:" + platform, platform, count);
        for (const { path, surface, boards, matching } of matchingSpaces) {
          if (spaces.length > 1 && boards.length === 1) {
            link(parent, boards[0].page, path, surface);
            continue;
          }
          const group = spaces.length === 1 ? parent : branch(parent, "space:" + path, surface, boards.length);
          for (const board of matching) link(group, board.page, path);
        }
      }
    }
    renderTree();
    nav.scrollTop = navigationScroll;
    const configure = host.configure({ files, config, apply: update });
    const footer = append(rail, "footer");
    mountConditions(footer);
    if (host.createPage) {
      const create = action(footer, "＋  新建页面", () => mountCreatePage());
      create.className = "application-new-page";
    }
    action(footer, "打开工程…", () => host.openProject ? host.openProject() : configure.run(true)).className = "application-open";
    action(footer, configure.label, () => configure.run()).className = "application-config";
  }

  function mountConditions(footer: HTMLElement) {
    const groups = projectConditions(index.boards);
    const options = [...groups].filter(([, group]) => group.values.size > 1);
    if (!options.length && !choices.size) return;

    const summary = [...choices.values()];
    const remaining = summary.length > 2 ? " +" + (summary.length - 2) : "";
    const label = ["预览条件", ...summary.slice(0, 2)].join(" · ") + remaining;
    const trigger = action(footer, label, () => {
      const dialog = mountDialog("预览条件");
      dialog.classList.add("application-conditions");
      append(dialog, "p", "同名选择在工程内共享。模块缺少选项时使用首项。");
      const form = append(dialog, "form");
      const inputs = new Map<string, HTMLSelectElement>();
      for (const [name, { values, paths }] of options) {
        const field = append(form, "label", name);
        const select = append(field, "select");
        select.setAttribute("aria-label", name);
        append(select, "option", "按文件默认").value = "";
        for (const value of values) append(select, "option", value).value = value;
        const current = choices.get(name);
        if (current && values.has(current)) select.value = current;
        inputs.set(name, select);
        const details = append(form, "details");
        append(details, "summary", paths.size + " 个入口文件");
        for (const path of paths) append(details, "div", path);
      }
      action(form, "恢复默认", () => {
        for (const select of inputs.values()) select.selectedIndex = 0;
      });
      const apply = append(form, "button", "应用");
      apply.className = "project-primary";
      form.onsubmit = event => {
        event.preventDefault();
        choices = new Map();
        for (const [name, select] of inputs) if (select.selectedIndex > 0) choices.set(name, select.value);
        dialog.close();
        refresh(files, config);
        view.querySelector<HTMLButtonElement>(".application-condition-trigger")?.focus();
      };
      dialog.showModal();
    });
    trigger.className = "application-condition-trigger";
    trigger.title = label;
    trigger.setAttribute("aria-haspopup", "dialog");
  }

  function revealBoard(board: Artboard) {
    selectedBoard = board;
    render();
    view.querySelector<HTMLElement>(`[data-board-key="${CSS.escape(boardKey(board, "preview"))}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function mountRunButton(parent: HTMLElement) {
    const controls = append(parent, "div");
    controls.className = "application-run-controls";
    const status = host.saveStatus?.();
    if (status) append(controls, "span", status);
    if (!opened && (flow || flowSpaces().length)) {
      const toggle = action(controls, flow ? "‹ 全景" : "查看流程", () => {
        flow = !flow;
        if (flow && selectedBoard) flowSpace = selectedBoard.space;
        render();
        view.querySelector<HTMLButtonElement>(".application-flow-action")?.focus();
      });
      toggle.className = "application-flow-action";
    }
    const run = action(controls, "▶  运行", () => mountLaunch());
    run.className = "application-run";
    run.disabled = !index.boards.length;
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

  function defaultBoard(surface: string) {
    const boards = boardsOn(surface);
    return boards.find(board => board.entry) ?? boards[0];
  }

  function transitionsOn(space: string) {
    return index.flows.get(index.spaces.get(space)?.platform ?? "") ?? [];
  }

  function renderApplicationOverview() {
    view.onkeydown = view.onkeyup = null;
    const section = append(view, "section");
    section.className = "application-workspace";
    const header = append(section, "header");
    const title = append(header, "div");
    const available = flowSpaces();
    if (!available.includes(flowSpace)) flowSpace = available[0] ?? "";
    const pages = [...new Set(index.boards.map(board => board.page))];
    append(title, "h1", flow ? "流程" : index.config.name);
    if (flow) {
      const select = append(title, "select");
      select.setAttribute("aria-label", "流程平台与空间");
      for (const surface of available) append(select, "option", spaceLabel(surface)).value = surface;
      select.value = flowSpace;
      select.onchange = () => {
        flowSpace = select.value;
        render();
        view.querySelector<HTMLSelectElement>('[aria-label="流程平台与空间"]')?.focus();
      };
    } else if (grouping === "platform") {
      const count = index.boards.filter(board => board.space).length;
      append(title, "span", `${Object.keys(index.config.platforms).length} 个平台 / ${index.spaces.size} 个空间 / ${count} 张画板`);
    } else append(title, "span", `${pages.length} 个页面 / ${index.boards.length} 张画板`);
    mountRunButton(header);

    const scroll = append(section, "div");
    scroll.className = "application-canvas";
    scroll.tabIndex = 0;
    scroll.setAttribute("aria-label", flow ? "应用流程" : "应用画布");
    const gallery = append(scroll, "div");
    gallery.className = "application-groups";
    if (!index.boards.length) append(gallery, "p", "工程中没有标注 @page 的页面。");
    else if (flow) renderFlow(gallery);
    else if (grouping === "page") {
      for (const page of pages) {
        const group = append(gallery, "section");
        append(group, "h2", pageName(page));
        mountRow(group, index.boards.filter(board => board.page === page), board => cardSpace(board.space));
      }
    } else {
      for (const [name, { surfaces }] of Object.entries(index.config.platforms)) {
        const surfaceNames = Object.keys(surfaces);
        if (!surfaceNames.some(surface => available.includes(projectSpacePath(name, surface)))) continue;
        const platform = append(gallery, "section");
        platform.className = "application-platform-group";
        append(platform, "h2", name);
        const spaces = append(platform, "div");
        for (const surface of surfaceNames) {
          const boards = boardsOn(projectSpacePath(name, surface));
          if (!boards.length) continue;
          const group = surfaceNames.length === 1 ? spaces : append(spaces, "section");
          if (group !== spaces) append(group, "h3", surface);
          mountRow(group, boards, board => pageName(board.page));
        }
      }
    }
    if (!flow) {
      scroll.scrollTo(overviewScroll);
      scroll.onscroll = () => { overviewScroll = { top: scroll.scrollTop, left: scroll.scrollLeft }; };
    }
    const dock = append(section, "footer");
    dock.className = "application-dock";
    if (index.boards.some(board => hasHost(index.spaces.get(board.space)?.definition))) {
      mountHostSwitch(dock, showHost, value => { showHost = value; });
    }
    const zoomControls = append(dock, "div");
    zoomControls.className = "application-zoom";
    for (const [label, name, change] of [["−", "缩小", -0.1], ["＋", "放大", 0.1], ["⛶", "重置缩放", 0]] as const) {
      if (change > 0) append(zoomControls, "output", Math.round(zoom * 100) + "%");
      const button = action(zoomControls, label, () => {
        zoom = change ? Math.min(1.5, Math.max(0.15, zoom + change)) : 1 / 3;
        render();
        view.querySelector<HTMLElement>(`[aria-label="${name}"]`)?.focus();
      });
      button.setAttribute("aria-label", name);
    }
    mountDiagnostics(section);
  }

  function mountRow(group: HTMLElement, boards: Artboard[], cardLabel: (board: Artboard) => string) {
    const row = append(group, "div");
    row.className = "application-board-row";
    for (const board of boards) mountBoardCard(row, board, cardLabel(board));
  }

  function mountBoardCard(parent: HTMLElement, board: Artboard, label: string) {
    const item = append(parent, "article");
    append(item, "span", label);
    const key = boardKey(board, "preview");
    const card = action(item, "", event => {
      if (!event.detail) open(board, "preview", key);
      else {
        selectedBoard = board;
        for (const button of view.querySelectorAll(".application-board")) button.setAttribute("aria-pressed", String(button === card));
        for (const button of view.querySelectorAll<HTMLElement>("[data-navigation]")) {
          const [page, space] = JSON.parse(button.dataset.navigation!);
          button.setAttribute("aria-pressed", String(page === board.page && (space === null || space === board.space)));
        }
      }
    });
    card.ondblclick = () => open(board, "preview", key);
    card.className = "application-board";
    card.dataset.boardKey = key;
    card.setAttribute("aria-pressed", String(!!selectedBoard && sameBoard(board, selectedBoard)));
    const device = index.spaces.get(board.space)?.definition;
    const size = frameSize(board, device, showHost);
    card.style.width = Math.min(size.width, size.width * (flow ? zoom * 1.26 : zoom), size.height * zoom * 2.4) + "px";
    card.title = `设计 ${board.page} · ${spaceLabel(board.space)} · ${board.document.width} × ${board.document.height}`;
    card.setAttribute("aria-label", card.title);
    mountFrame(card, board, initialBoardState(board), device, { showHost }).frame.classList.add("application-thumbnail");
  }

  function renderFlow(parent: HTMLElement) {
    const entry = defaultBoard(flowSpace);
    if (!entry) return;
    const transitions = transitionsOn(flowSpace);
    const reachable = new Set(boardsOn(flowSpace));
    for (;;) {
      const count = reachable.size;
      for (const step of transitions) if (reachable.has(step.from)) reachable.add(step.to);
      if (reachable.size === count) break;
    }
    const steps = transitions.filter(step => reachable.has(step.from));
    const order = [...new Set([entry, ...steps.flatMap(step => [step.from, step.to])])];
    const map = append(parent, "section");
    map.className = "application-flow";
    const row = append(map, "div");
    row.className = "application-flow-row";
    row.style.gridTemplateColumns = order.map(() => "max-content").join(" 112px ");
    const column = (board: Artboard) => 2 * order.indexOf(board) + 1;
    function edgeLabel(step: (typeof steps)[number]) {
      return step.from.space === step.to.space ? step.label : `${step.label} · ${cardSpace(step.to.space)}`;
    }
    const inline = new Set<(typeof steps)[number]>();
    for (const [position, board] of order.entries()) {
      if (position) {
        const incoming = steps.find(step => step.from === order[position - 1] && step.to === board);
        const edge = append(row, "div");
        if (incoming) {
          inline.add(incoming);
          edge.className = "application-edge";
          append(edge, "span", edgeLabel(incoming));
        }
      }
      const label = board.space === flowSpace ? pageName(board.page) : `${pageName(board.page)} · ${cardSpace(board.space)}`;
      mountBoardCard(row, board, label);
      if (board === entry) append(row.lastElementChild as HTMLElement, "strong", "起始页面").className = "application-entry";
    }
    const branches = steps.filter(step => !inline.has(step));
    for (const [position, step] of branches.entries()) {
      if (step.from === step.to) {
        const loop = append(row, "p", `${step.label} ↻`);
        loop.className = "application-loop";
        loop.style.gridColumn = String(column(step.from));
        loop.style.gridRow = String(position + 2);
        continue;
      }
      const edge = append(row, "div");
      const from = column(step.from);
      const to = column(step.to);
      edge.className = "application-branch";
      edge.dataset.direction = from > to ? "back" : "forward";
      edge.style.gridColumn = `${Math.min(from, to)} / ${Math.max(from, to) + 1}`;
      edge.style.gridRow = String(position + 2);
      edge.setAttribute("aria-label", `${spaceLabel(step.from.space)} · ${pageName(step.from.page)} → ${spaceLabel(step.to.space)} · ${pageName(step.to.page)}`);
      append(edge, "span", edgeLabel(step));
    }
    if (!steps.length) append(parent, "p", "此空间尚未配置页面跳转。");
  }

  function mountDialog(title: string) {
    const dialog = append(view, "dialog");
    dialog.className = "application-dialog";
    dialog.setAttribute("aria-label", title);
    const heading = append(dialog, "header");
    append(heading, "h2", title);
    const close = action(heading, "×", () => dialog.close());
    close.setAttribute("aria-label", "关闭");
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    return dialog;
  }

  function mountCreatePage() {
    const create = host.createPage;
    if (!create) return;
    const dialog = mountDialog("新建页面");
    const form = append(dialog, "form");
    const name = append(append(form, "label", "页面名称"), "input");
    name.required = true;
    name.maxLength = 80;
    const viewport = append(append(form, "label", "视口"), "select");
    append(viewport, "option", "通用 · 360 × 720").value = "";
    const binding = (space: string, name: string) =>
      index.spaces.get(space)?.definition.viewportMode === "named" ? `${space}/${name}` : space;
    for (const [surface, { definition }] of index.spaces) {
      for (const name of Object.keys(definition.viewports)) {
        const value = binding(surface, name);
        append(viewport, "option", value).value = value;
      }
    }
    if (selectedBoard) viewport.value = binding(selectedBoard.space, selectedBoard.name);
    else viewport.selectedIndex = Math.min(1, viewport.options.length - 1);
    const status = append(form, "p");
    status.setAttribute("role", "alert");
    const submit = append(form, "button", "创建页面");
    submit.type = "submit";
    submit.className = "project-primary";
    form.onsubmit = async event => {
      event.preventDefault();
      const page = name.value.trim();
      if (!page || /[\u0000-\u001f/\\:*?"<>|]/.test(page)) {
        status.textContent = "请输入有效的页面名称。";
        return;
      }
      if (index.boards.some(board => board.page === page && board.areas.some(area => binding(board.space, area.name) === viewport.value))) {
        status.textContent = "该视口已有同名页面。";
        return;
      }
      const stem = page + (viewport.value ? "-" + viewport.value.replace(/[\u0000-\u001f/\\:*?"<>|]/g, "-") : "");
      let path = stem + ".lloom";
      for (let suffix = 2; files.sources.has(path); suffix++) path = stem + "-" + suffix + ".lloom";
      const reference = viewport.value;
      const source = [
        "@page(" + JSON.stringify(page) + ")",
        ...(reference ? ["@viewport(" + JSON.stringify(reference) + ")"] : []),
        "region Page" + (reference ? "" : " (360,720)") + " {",
        "  layer Content {",
        "    rect (0,0,100%,100%) { fill: #ffffff }",
        "  }",
        "}",
        "",
      ].join("\n");
      submit.disabled = true;
      try {
        await create(path, source);
        dialog.close();
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : String(error);
        submit.disabled = false;
      }
    };
    dialog.showModal();
  }

  function mountLaunch() {
    const dialog = mountDialog("运行 " + index.config.name);
    const current = flow ? undefined : (opened?.board ?? selectedBoard);
    const spaces = flow ? flowSpaces() : populatedSpaces();
    let selectedSpace = current?.space ?? (flow ? flowSpace : spaces[0]);
    const field = append(dialog, "fieldset");
    append(field, "legend", "平台与空间");
    for (const surface of spaces) {
      const row = append(field, "label");
      const radio = append(row, "input");
      radio.type = "radio";
      radio.name = "surface";
      radio.checked = surface === selectedSpace;
      append(row, "strong", spaceLabel(surface));
      append(row, "span", pageName(defaultBoard(surface)!.page));
      radio.onchange = () => {
        selectedSpace = surface;
        pageOptions();
      };
    }
    const page = append(append(dialog, "label", "起始页面"), "select");
    page.setAttribute("aria-label", "起始页面");
    const viewportLabel = append(dialog, "label", "视口");
    const viewport = append(viewportLabel, "select");
    viewport.setAttribute("aria-label", "运行视口");
    const startBoard = () => boardsOn(selectedSpace).find(board => board.page === page.value);
    function viewportOptions() {
      viewport.replaceChildren();
      const board = startBoard();
      viewportLabel.hidden = !board || board.areas.length < 2;
      if (!board) return;
      for (const area of board.areas)
        append(viewport, "option", `${area.name} · ${area.document.width} × ${area.document.height}`).value = area.name;
      viewport.value = board.name;
    }
    function pageOptions(preferred?: string) {
      page.replaceChildren();
      for (const name of new Set(boardsOn(selectedSpace).map(board => board.page))) append(page, "option", pageName(name)).value = name;
      page.value = preferred ?? defaultBoard(selectedSpace)!.page;
      viewportOptions();
    }
    page.onchange = viewportOptions;
    pageOptions(current?.page);
    if (opened?.area && !flow) viewport.value = opened.area;
    const run = action(dialog, "▶  开始运行", () => {
      const board = startBoard();
      if (!board) return;
      const area = viewport.value;
      dialog.close();
      running = board;
      render();
      view.querySelector<HTMLElement>(`[data-runtime-area="${CSS.escape(area)}"]`)?.focus();
    });
    run.className = "project-primary";
    dialog.showModal();
  }

  function renderRuntime(board: Artboard) {
    const stage = append(view, "section");
    stage.className = "application-runtime";
    const toolbar = append(stage, "header");
    const back = action(toolbar, "‹ 返回设计", () => {
      running = undefined;
      render();
      view.querySelector<HTMLElement>(".application-run")?.focus();
    });
    const device = index.spaces.get(board.space)?.definition;
    const size = frameSize(board, device, true);
    append(toolbar, "strong", `${index.config.name} / ${spaceLabel(board.space)} · ${size.width} × ${size.height}`);
    const canvas = append(stage, "div");
    const steps = transitionsOn(board.space).filter(step => step.from === board);
    function go(destination: Artboard) {
      running = destination;
      render();
      view.querySelector<HTMLElement>(".application-runtime [data-prototype-state]")?.focus();
    }
    const status = append(stage, "footer");
    status.setAttribute("aria-live", "polite");
    const report = append(status, "span");
    report.hidden = true;
    const { frame } = mountFrame(canvas, board, "", device, {
      showHost: true,
      prototype: (name, diagnostics) => {
        report.textContent = diagnostics.join(" ");
        report.hidden = !diagnostics.length;
        const step = name && steps.find(step => step.event === name);
        if (step) go(step.to);
      },
    });
    frame.setAttribute("aria-label", board.page);
    for (const step of steps.filter(step => step.event === undefined)) {
      action(status, step.to.space === board.space ? step.label : `${step.label} · ${cardSpace(step.to.space)}`, () => go(step.to));
    }
    view.onkeyup = null;
    view.onkeydown = event => { if (event.key === "Escape") back.click(); };
  }

  function mountDiagnostics(parent: HTMLElement) {
    if (!index.diagnostics.length) return;
    const issues = append(parent, "details");
    issues.className = "project-diagnostics";
    append(issues, "summary", `${index.diagnostics.length} 条工程诊断`);
    const list = append(issues, "ul");
    for (const diagnostic of index.diagnostics) append(list, "li", diagnostic);
  }

  function renderPreview(active: OpenBoard) {
    const { board, state, mode } = active;
    const area = board.areas.find(item => item.name === active.area) ?? board;
    const document = area.document;
    const localState = contentState(area, state);
    const device = index.spaces.get(board.space)?.definition;
    const states = boardStates(board);
    const surface = append(view, "section");
    surface.className = "application-detail";
    const main = append(surface, "div");
    main.className = "application-design-canvas";
    const header = append(main, "header");
    header.className = "project-header project-preview-header";
    const trail = append(header, "div");
    const back = action(trail, mode === "preview" && active.fromCompare ? "‹ 返回对照" : "‹ 全景", () => {
      showLayers = false;
      closePreview();
    });
    back.className = "project-back";
    append(trail, "strong", board.page.replaceAll("/", " / "));
    const dimensions = board.areas.length > 1 ? `${board.areas.length} 个内容区` : `${document.width} × ${document.height}`;
    append(header, "h1", mode === "preview" ? "预览" : "状态对照");
    const inspector = append(surface, "aside");
    inspector.className = "application-inspector";
    mountRunButton(inspector);
    append(inspector, "h2", pageName(board.page));
    append(inspector, "p", dimensions);
    const options = append(inspector, "div");
    const spacesForPage = variants(board).map(board => board.space);
    const choose = (other: Artboard) => {
      const targetStates = boardStates(other);
      opened = { ...active, board: other, area: undefined, state: targetStates.find(item => item.id === state)?.id ?? initialBoardState(other) };
      selectedBoard = other;
      origin = boardKey(other, "preview");
      resetLayers();
      render();
    };
    const surfacePicker = append(append(inspector, "label", "平台与空间"), "select");
    for (const value of spacesForPage) append(surfacePicker, "option", spaceLabel(value)).value = value;
    surfacePicker.value = board.space;
    surfacePicker.onchange = () => {
      choose(variants(board).find(other => other.space === surfacePicker.value)!);
      view.querySelector<HTMLSelectElement>(".application-surface-select")?.focus();
    };
    surfacePicker.className = "application-surface-select";
    const viewportLabel = append(inspector, "label", "视口");
    viewportLabel.hidden = board.areas.length < 2;
    const viewport = append(viewportLabel, "select");
    for (const item of board.areas) {
      const label = device?.viewportMode === "named" ? item.name : spaceLabel(board.space);
      append(viewport, "option", `${label} · ${item.document.width} × ${item.document.height}`).value = item.name;
    }
    viewport.value = area.name;
    viewport.onchange = () => {
      opened = { ...active, area: viewport.value };
      resetLayers();
      render();
      view.querySelector<HTMLSelectElement>(".application-viewport-select")?.focus();
    };
    viewport.className = "application-viewport-select";
    if (hasHost(device)) mountHostSwitch(options, chrome, value => { chrome = value; });

    const guides = action(options, "安全区", () => { safe = !safe; render(); view.querySelector<HTMLElement>(".project-safe-toggle")?.focus(); });
    guides.className = "project-safe-toggle";
    guides.hidden = !device?.chrome && !Object.values(device?.safeArea ?? {}).some(Boolean);
    guides.setAttribute("aria-pressed", String(safe));
    guides.disabled = !device;
    if (mode === "compare") {
      action(options, "退出状态对照", () => {
        opened = { ...active, mode: "preview", fromCompare: false };
        render();
      });
    }
    if (mode === "preview") {
      if (states.length > 1) {
        action(options, "对照全部状态", () => {
          showLayers = false;
          opened = { ...active, mode: "compare" };
          render();
        }).disabled = states.length < 2;
      }
      const layers = action(options, "图层", () => {
        showLayers = !showLayers;
        render();
        view.querySelector<HTMLElement>(showLayers ? ".project-layer-close" : ".project-layer-toggle")?.focus();
      });
      layers.className = "project-layer-toggle";
      layers.setAttribute("aria-expanded", String(showLayers));
    }
    const stage = append(main, "section");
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
      const preview = append(frames, "div");
      preview.className = "application-preview";
      if (area.viewport || hasHost(device)) {
        const viewport = area.viewport;
        const label = append(preview, "div");
        label.className = "application-frame-label";
        if (chrome && device) append(label, "span", `宿主 ${device.width} × ${device.height}`);
        if (board.areas.length > 1) append(label, "strong", board.areas.map(item => item.name).join(" · "));
        else append(label, "strong", chrome && viewport
          ? `内容区 ${viewport.width} × ${viewport.height} · X ${viewport.x} · Y ${viewport.y}`
          : `内容区 ${document.width} × ${document.height} · 原点 (0, 0)`);
      }
      const { contents } = mountFrame(preview, board, state, device, { showHost: chrome, live: true, guides: true });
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
    let step: ((direction: number) => void) | undefined;
    if (states.some(item => item.id)) {
      const list = append(inspector, "section");
      list.className = "application-states";
      append(list, "h3", "页面状态");
      for (const item of states) {
        const button = action(list, item.name, () => selectState(item.id, true));
        button.dataset.thumbnail = item.id;
        button.setAttribute("aria-pressed", String(item.id === state));
      }
      if (states.length > 1) step = direction => {
        const next = (states.findIndex(item => item.id === state) + direction + states.length) % states.length;
        selectState(states[next].id, true);
      };
    }
    inspector.append(options);
    if (showLayers && outline) {
      const drawer = append(inspector, "aside");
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
      if (renderRevision !== revision || isTyping(event.target) || (event.target as HTMLElement).closest("dialog, select")) return;
      if (event.key === "Escape") { event.preventDefault(); closePreview(); }
      if (step && states.length > 1 && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        step(event.key === "ArrowLeft" ? -1 : 1);
      }
    };
  }

  function frameSize(board: Artboard, device: ProjectSurface | undefined, showHost: boolean) {
    if (showHost && device && hasHost(device)) return { ...device, x: 0, y: 0 };
    if (board.areas.length === 1) return { width: board.document.width, height: board.document.height, x: 0, y: 0 };
    const rectangles = board.areas.map(area => area.viewport!);
    const x = Math.min(...rectangles.map(rect => rect.x));
    const y = Math.min(...rectangles.map(rect => rect.y));
    const width = Math.max(...rectangles.map(rect => rect.x + rect.width)) - x;
    const height = Math.max(...rectangles.map(rect => rect.y + rect.height)) - y;
    return { width, height, x, y };
  }

  function mountFrame(parent: HTMLElement, board: Artboard, state: string, device: ProjectSurface | undefined,
    { showHost, live = false, guides = false, prototype }: {
      showHost: boolean; live?: boolean; guides?: boolean;
      prototype?: (name: string | undefined, diagnostics: string[]) => void;
    }) {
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
      if (prototype) {
        content.dataset.runtimeArea = item.name;
        const session = createPrototype(document);
        const drawing = mountArtwork(content);
        const redraw = () => {
          drawing.update(session.scene, session.scene.frame);
          content.dataset.prototypeState = session.scene.state ?? "";
        };
        redraw();
        bindPrototype(content, session, redraw, prototype);
        artwork.push(drawing);
      } else if (live) {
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

function bindPrototype(
  content: HTMLElement,
  session: ReturnType<typeof createPrototype>,
  redraw: () => void,
  emit: (name: string | undefined, diagnostics: string[]) => void,
) {
  content.tabIndex = 0;
  let focused: string | undefined;
  let hovered: { id: string; key: string } | undefined;

  const point = (event: MouseEvent): [number, number] => {
    const rect = content.getBoundingClientRect();
    const [x, y, width, height] = session.scene.frame;
    return [x + (event.clientX - rect.left) * width / rect.width, y + (event.clientY - rect.top) * height / rect.height];
  };
  function dispatch(type: string, id?: string) {
    const { changed, output, diagnostics } = session.dispatch(type, id);
    if (changed) redraw();
    if (output !== undefined || diagnostics.length) emit(output, diagnostics);
  }
  content.onclick = event => {
    const position = point(event);
    focused = session.hit(position, ["click", "keydown", "keyup"]);
    const id = session.hit(position, ["click"]);
    if (id) dispatch("click", id);
  };
  content.onpointermove = event => {
    if (event.pointerType === "touch") return;
    const id = session.hit(point(event), ["pointerEnter", "pointerLeave"]);
    const key = session.target("pointerEnter", id) ?? session.target("pointerLeave", id);
    if (key !== hovered?.key) {
      const previous = hovered;
      hovered = id && key ? { id, key } : undefined;
      if (previous) dispatch("pointerLeave", previous.id);
      if (hovered && content.isConnected) dispatch("pointerEnter", hovered.id);
    }
    if (content.isConnected)
      content.style.cursor = session.target("click", session.hit(point(event), ["click"])) ? "pointer" : "";
  };
  content.onpointerleave = () => {
    const previous = hovered;
    hovered = undefined;
    if (previous) dispatch("pointerLeave", previous.id);
    content.style.cursor = "";
  };
  content.onkeydown = event => {
    if (event.key !== "Escape") dispatch("keydown", focused);
  };
  content.onkeyup = event => {
    if (event.key !== "Escape") dispatch("keyup", focused);
  };
}
