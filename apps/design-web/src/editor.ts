import { annotation, projectViewport } from "../../design-project.cjs";
import { compileScene } from "@lonyi/lloom-scene";
import { mountArtwork } from "./artwork.js";
import { EditorSession, visibleLayers } from "@lonyi/lloom-editor";
import { createSvgImage } from "@lonyi/lloom-ui/stage";
import {
  address, bounds, isInstance, readDocument, referenceMap, writeDocument,
} from "@lonyi/lloom-core";
import { NAMESPACE, renderPlan, stackedFrames, stackedMarkup } from "@lonyi/lloom-renderer-svg";
import type { Document, DocumentOptions, Element as RegionElement, Layer, Operation, Rectangle } from "@lonyi/lloom-core";
import { mountFdLayerView, mountFdReferences, type FdLayerReference, type FdViewState } from "./layer-view.js";
import { mountDesignView } from "./design-view.js";
import { mountCanvasControls } from "./canvas-controls.js";
import { action, isTyping, mountLayerInspection, mountStateStrip, reviewStates } from "./review.js";

type ViewState = Partial<FdViewState> & { stateId?: string; compare?: "states" | "views" };
type Point = { layer: string; x: number; y: number; target: string };

export interface EditorOptions {
  fileControls?: HTMLElement;
  documentOptions?: DocumentOptions;
  onChange(source: string): void;
  onError?(error: Error): void;
  onProject?(): void;
}

function make<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text?: string) {
  const node = parent.ownerDocument.createElement(tag);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

function option(select: HTMLSelectElement, label: string, value: string) {
  make(select, "option", label).value = value;
}

function mountImage(parent: HTMLElement, svg: string, className: string) {
  const image = createSvgImage(parent.ownerDocument, svg);
  image.className = className;
  parent.append(image);
}

const message = (error: unknown) => error instanceof Error ? error.message : String(error);

export class LloomEditor {
  private readonly content: HTMLElement;
  private readonly session: EditorSession<ViewState>;
  private board?: ReturnType<typeof mountFdLayerView>;
  private compositeArtwork?: ReturnType<typeof mountArtwork>;
  private design?: ReturnType<typeof mountDesignView>;
  private dialog?: HTMLDialogElement;
  private destroyed = false;
  private point?: Point;
  private textMeasure?: CanvasRenderingContext2D | null;
  private panelSide: "left" | "right" = "left";
  private readonly expanded = new Set<string>();
  private treeRegion?: string;
  private zoom = 1;
  private zoomObserver?: ResizeObserver;
  private readonly reviewExcluded = new Set<string>();
  private readonly reviewExpanded = new Set<string>();
  private reviewState?: string;
  private reviewReturn?: { id: string; top: number; left: number };

  constructor(root: HTMLElement, source: string, private readonly options: EditorOptions) {
    this.content = make(root, "div");
    this.content.className = "lloom-editor";
    this.session = new EditorSession<ViewState>(source, options, {});
    this.render();
  }

  get data() { return this.session.data; }
  get regionId() { return this.session.regionId; }
  get viewState() { return this.state; }
  get fdPoint() { return this.point; }
  get selectionTarget() {
    return this.design ? this.design.selectionTarget() : this.session.selectionTarget(this.state.mode === "detail" || !!this.session.selection);
  }

  private get state() { return this.session.state; }
  private set state(state: ViewState) { this.session.state = state; }

  setSource(source: string) {
    if (!this.destroyed && this.session.setSource(source)) this.render();
  }

  destroy() {
    this.destroyed = true;
    this.dialog?.close();
    this.compositeArtwork?.destroy();
    this.compositeArtwork = undefined;
    this.board?.destroy();
    this.zoomObserver?.disconnect();
    this.design?.destroy();
    if (this.options.fileControls) this.content.parentElement?.before(this.options.fileControls);
    this.content.remove();
  }

  openRegion(id: string, ancestor?: number, stateId?: string, layerId?: string) {
    const region = this.session.openRegion(id, ancestor, stateId);
    if (layerId) {
      const active = region.states.find(state => state.id === this.state.stateId);
      this.state = { mode: "detail", layerId, stateId: active?.layers.includes(layerId) ? active.id : "" };
    }
    this.render();
    return { id };
  }

  editLayer(region: string, state: string, layer: string) {
    this.session.switchVariant(region);
    this.session.setActiveState(state);
    this.state = { mode: "stack", stateId: state, layerId: layer };
    this.enterDesign(layer);
  }

  setActiveState(id: string) {
    const state = this.session.setActiveState(id);
    this.state.mode ??= "top";
    this.render(this.board?.viewport());
    return {
      activeStateId: id,
      message: state ? `已激活状态「${state.name}」。` : "已显示全部图层。",
    };
  }

  private render(viewport?: ReturnType<NonNullable<LloomEditor["board"]>["viewport"]>, returning = false) {
    if (this.destroyed) return;
    this.dialog?.close();
    this.zoomObserver?.disconnect();
    this.compositeArtwork?.destroy();
    this.compositeArtwork = undefined;
    this.board?.destroy();
    this.board = undefined;
    this.design?.destroy();
    this.design = undefined;
    this.content.replaceChildren();
    this.point = undefined;
    let resolved: ReturnType<EditorSession<ViewState>["resolveDocument"]>;
    try {
      resolved = this.session.resolveDocument();
    } catch (error) {
      if (this.options.fileControls) this.content.prepend(this.options.fileControls);
      make(this.content, "p", "无法打开 lloom 文档：" + message(error)).setAttribute("role", "alert");
      make(this.content, "button", "编辑 DSL").onclick = () => this.editSource();
      return;
    }

    const { document, layers } = resolved;
    if (this.treeRegion !== document.id) {
      this.treeRegion = document.id;
      this.expanded.clear();
      this.resetReview();
    }
    const { stateId, layerId = "" } = this.state;
    const view = { mode: this.state.mode ?? "top", layerId, overviewMode: this.state.overviewMode };
    this.state = { ...this.state, ...view };
    const host = make(this.content, "div");
    host.className = "local-fd-host";
    host.style.setProperty("--region-ratio", String(document.width / document.height));
    host.style.setProperty("--region-width", `${document.width}px`);
    const sidebar = make(host, "aside");
    sidebar.className = "local-fd-sidebar";
    sidebar.setAttribute("aria-label", "Region 结构");
    this.mountRegionContext(sidebar, document);
    const structure = make(sidebar, "div");
    structure.className = "local-fd-structure";
    if (this.state.compare !== "states") {
      this.mountStateIndex(structure, document, stateId);
    }
    const layer = make(structure, "section");
    layer.className = "local-fd-layer-tools";
    layer.setAttribute("aria-label", "图层");
    layer.hidden = this.state.compare === "states";

    const toolbar = make(host, "header");
    toolbar.className = "local-fd-state-bar";
    if (this.options.fileControls) sidebar.prepend(this.options.fileControls);
    this.mountProjectBack(sidebar);
    const views = make(sidebar, "div");
    sidebar.insertBefore(views, structure);
    views.className = "local-fd-view-bar";
    const compare = make(views, "button", this.state.compare ? "退出对照" : "状态对照");
    compare.className = "local-fd-compare-action";
    compare.setAttribute("aria-pressed", String(!!this.state.compare));
    compare.onclick = () => {
      this.state.compare = this.state.compare ? undefined : "states";
      this.resetReview();
      this.render();
      this.content.querySelector<HTMLButtonElement>(".local-fd-compare-action")?.focus();
    };
    make(views, "button", "引用关系").onclick = () => this.showReferences();
    this.mountCanvasPicker(toolbar, document);
    const childRegion = this.mountToolbarActions(toolbar, host);

    const canvas = make(host, "div");
    canvas.className = "local-fd-canvas";
    const rail = make(canvas, "div");
    rail.className = "local-fd-rail";
    const updateScale = () => {
      const preview = canvas.querySelector<HTMLElement>(".local-fd-comparison-preview");
      const scene = canvas.querySelector<HTMLElement>(".fd-layer-scene");
      const width = preview?.offsetWidth ?? (scene ? scene.offsetWidth * this.zoom : document.width);
      canvasControls.scale.textContent = `${Math.round(width / document.width * 1000) / 10}%`;
    };
    const observeScale = () => {
      this.zoomObserver = new ResizeObserver(updateScale);
      const preview = canvas.querySelector(".local-fd-comparison-preview, .fd-layer-scene");
      if (preview) this.zoomObserver.observe(preview);
      this.zoomObserver.observe(canvas);
      updateScale();
    };
    const changeZoom = (value: number) => {
      this.zoom = Math.min(3, Math.max(.25, value));
      host.style.setProperty("--rw-zoom", String(this.zoom));
      updateScale();
    };
    const canvasControls = mountCanvasControls(rail,
      factor => changeZoom(this.zoom * factor), () => changeZoom(1));
    changeZoom(this.zoom);
    if (this.state.compare) {
      canvas.dataset.compare = this.state.compare;
      if (!layer.hidden) this.mountComparisonLayers(layer, document, layers);
      this.mountComparison(canvas, document, layers, stateId, structure);
      observeScale();
      return;
    }

    const stage = make(canvas, "div");
    stage.className = "local-fd-stage";
    const references = new Map<string, FdLayerReference[]>();
    for (const layer of layers) {
      const instances: FdLayerReference[] = [];
      const [, , frameWidth, frameHeight] = layer.portal ?? [0, 0, document.width, document.height];
      for (const [elementIndex, item] of layer.elements.entries()) {
        if (!isInstance(item) || !item.coords) continue;
        const [x, y, width, height] = item.coords;
        instances.push({
          elementIndex,
          label: item.id ? `${item.type} · ${item.id}` : item.type,
          box: [x / frameWidth * 100, y / frameHeight * 100,
            width / frameWidth * 100, height / frameHeight * 100],
        });
      }
      if (instances.length) references.set(layer.id, instances);
    }
    const board = mountFdLayerView(stage, layers, state => {
      this.state = { ...state, stateId: this.state.stateId };
      this.board?.update(state);
      updateSelection();
      if (state.mode === "detail") this.finishExtraction(stage);
      updateScale();
    }, edited => this.editLayers(edited), references, {
      layer, childRegion, workspace: this.content, canvas: rail, allLayers: document.layers,
      expanded: this.expanded,
      clearSelection: () => { this.session.selection = undefined; },
      mountObjects: (container, id, select) => {
        const current = layers.find(item => item.id === id);
        if (!current?.elements.length) {
          make(container, "span", "此图层没有对象。");
          return;
        }
        for (let index = current.elements.length - 1; index >= 0; index--) {
          const item = current.elements[index];
          const row = make(container, "button");
          row.dataset.layer = id;
          row.dataset.index = String(index);
          make(row, "span", isInstance(item) ? "◇" : item.type === "text" ? "T" : "□").ariaHidden = "true";
          const label = item.id ?? (item.type === "text" && typeof item.content === "string" ? item.content : item.type);
          make(row, "span", label);
          row.title = address(document, current, item, index);
          row.onclick = () => {
            this.session.selection = { region: document.id, layer: id, index };
            select();
          };
        }
      },
    });
    try {
      const scene = compileScene(document, { layers });
      const layerView = stage.querySelector<HTMLElement>(".fd-layer-view")!;
      const surface = make(layerView, "div");
      if (scene.portals.length) {
        surface.className = "local-fd-portal-composite";
        layerView.classList.add("has-portal-composite");
        this.compositeArtwork = mountArtwork(surface, {
          contain: true,
          decorate: (drawing, scale) => ({
            ...drawing,
            commands: [...drawing.commands, {
              op: "drawRect",
              rect: [0.5, 0.5, Math.max(1, document.width - 1), Math.max(1, document.height - 1)],
              radius: 0,
              paint: { fill: null, stroke: [128, 144, 171, 1], width: 1 / scale,
                cap: "butt", join: "miter", dash: [4 / scale, 4 / scale] },
            }],
          }),
        });
        this.compositeArtwork.update(scene, scene.bounds, () =>
          renderPlan(document, { state: stateId || undefined }).markup.replace(/<\/svg>$/, () =>
            `<rect x="0.5" y="0.5" width="${Math.max(0, document.width - 1)}" height="${Math.max(0, document.height - 1)}" fill="none" stroke="#8090ab" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/></svg>`));
      } else {
        const layerScene = stage.querySelector<HTMLElement>(".fd-layer-scene")!;
        surface.className = "local-fd-composite-artwork";
        layerScene.prepend(surface);
        this.compositeArtwork = mountArtwork(surface);
        this.compositeArtwork.update(scene, scene.frame,
          () => stackedMarkup(document, layers, "composite", { viewport: "design" }));
      }
    } catch (error) {
      this.options.onError?.(new Error(message(error)));
    }
    this.board = board;
    const surfaces = canvas.querySelectorAll<HTMLElement>(".fd-layer-scene > .fd-layer-slot .fd-layer-surface");
    let highlight: HTMLElement | undefined;
    const updateSelection = () => {
      const detail = this.state.mode === "detail";
      highlight?.remove();
      highlight = undefined;
      const selection = this.session.selection;
      for (const row of structure.querySelectorAll<HTMLButtonElement>(".fd-layer-objects button")) {
        row.setAttribute("aria-pressed", String(selection?.region === document.id &&
          selection.layer === this.state.layerId && selection.layer === row.dataset.layer &&
          selection.index === Number(row.dataset.index)));
      }
      if (detail || !selection) return;
      const layerIndex = layers.findIndex(item => item.id === this.state.layerId);
      if (layerIndex < 0) return;
      const layer = layers[layerIndex];
      const selected = this.session.selection;
      const index = selected?.region === document.id && selected.layer === layer.id ? selected.index : -1;
      const item = layer.elements[index];
      const box = item && this.objectBox(document, item);
      if (!box) return;
      const [x, y, width, height] = box;
      highlight = make(surfaces[layerIndex].parentElement!, "span");
      highlight.className = "local-fd-object-outline";
      const [, , frameWidth, frameHeight] = layer.portal ?? [0, 0, document.width, document.height];
      highlight.style.left = `${x / frameWidth * 100}%`;
      highlight.style.top = `${y / frameHeight * 100}%`;
      highlight.style.width = `${width / frameWidth * 100}%`;
      highlight.style.height = `${height / frameHeight * 100}%`;
    };
    layers.forEach((layer, index) => this.mountSurface(surfaces[index], layer, document));
    if (returning) {
      board.update({ ...view, mode: "detail", overviewMode: "stack" });
      stage.getBoundingClientRect();
    }
    board.update(view);
    if (viewport) board.restoreViewport(viewport);
    updateSelection();
    observeScale();
    if (view.mode === "detail") this.finishExtraction(stage);
  }

  private mountRegionContext(parent: HTMLElement, document: Document) {
    const context = make(parent, "div");
    context.className = "local-fd-context";
    if (this.session.ancestors.length) {
      const trail = make(context, "nav");
      trail.setAttribute("aria-label", "上级 Region");
      this.session.ancestors.forEach(({ id }, index) => {
        make(trail, "button", id).onclick = () => this.openRegion(id, index);
      });
    }
    const field = make(context, "div");
    field.className = "local-fd-region-field";
    const regions = make(field, "select");
    regions.className = "local-fd-region";
    regions.setAttribute("aria-label", "当前 Region");
    document.regions.forEach(region => option(regions, region.id, region.id));
    regions.value = document.id;
    regions.onchange = () => this.openRegion(regions.value);
    const size = make(field, "span", `${document.width} × ${document.height}`);
    size.className = "local-fd-size";
  }

  private mountCanvasPicker(toolbar: HTMLElement, document: Document) {
    const group = make(toolbar, "div");
    group.className = "local-fd-picker";
    const page = annotation(document, "page");
    const variants = page ? document.regions.filter(region => annotation(region, "page") === page) : [document];
    const conditions = document.conditions ?? [];
    if (page) {
      const devices = make(make(group, "label", "视窗内容区"), "select");
      devices.setAttribute("aria-label", "视窗内容区");
      for (const variant of variants) {
        let label = "通用";
        try {
          const viewport = projectViewport(variant);
          if (viewport) label = viewport.name === undefined ? viewport.surface : `${viewport.surface}/${viewport.name}`;
        } catch {
          label = variant.id;
        }
        option(devices, label, variant.id);
      }
      devices.value = document.id;
      devices.disabled = variants.length < 2;
      devices.title = devices.disabled ? "当前画布只有一个视窗版本" : "切换视窗版本";
      devices.onchange = () => {
        const previous = this.state;
        const target = this.session.switchVariant(devices.value);
        const keep = previous.stateId === "" || target.states.some(item => item.id === previous.stateId);
        this.state = { mode: previous.mode, compare: previous.compare, stateId: keep ? previous.stateId : undefined };
        this.render(this.board?.viewport());
        this.content.querySelector<HTMLElement>('select[aria-label="视窗内容区"]')?.focus();
      };
    }
    for (const { name, values, selected } of conditions) {
      const picker = make(make(group, "label", name), "select");
      picker.setAttribute("aria-label", name);
      picker.dataset.condition = name;
      for (const value of values) option(picker, value, value);
      picker.value = selected;
      picker.disabled = values.length < 2;
      picker.onchange = () => {
        const current = this.options.documentOptions;
        const options = { ...current, conditions: { ...current?.conditions, [name]: picker.value } };
        try {
          readDocument(this.session.data, document.id, options);
        } catch (error) {
          picker.value = selected;
          this.options.onError?.(new Error(message(error)));
          return;
        }
        this.options.documentOptions = options;
        this.session.selection = undefined;
        this.render(this.board?.viewport());
        this.content.querySelector<HTMLElement>(`select[data-condition="${CSS.escape(name)}"]`)?.focus();
      };
    }
  }

  private mountToolbarActions(toolbar: HTMLElement, host: HTMLElement) {
    const actions = make(toolbar, "div");
    actions.className = "local-fd-actions";
    const menu = make(actions, "details");
    menu.className = "lloom-menu";
    const summary = make(menu, "summary", "···");
    summary.setAttribute("aria-label", "文档操作");
    const panel = make(menu, "div");
    panel.className = "lloom-menu-panel";
    make(panel, "button", "编辑 DSL…").onclick = () => {
      menu.open = false;
      summary.focus();
      this.editSource();
    };
    const dock = make(panel, "button");
    dock.className = "local-fd-dock";
    const updateDock = () => {
      host.dataset.panelSide = this.panelSide;
      dock.textContent = this.panelSide === "left" ? "侧栏移至右侧" : "侧栏移至左侧";
    };
    dock.onclick = () => {
      this.panelSide = this.panelSide === "left" ? "right" : "left";
      updateDock();
      menu.open = false;
      summary.focus();
    };
    updateDock();
    menu.addEventListener("focusout", event => {
      if (!menu.contains(event.relatedTarget as Node | null)) menu.open = false;
    });
    menu.onkeydown = event => {
      if (event.key !== "Escape" || !menu.open) return;
      menu.open = false;
      summary.focus();
      event.preventDefault();
    };
    const childRegion = this.content.ownerDocument.createElement("button");
    childRegion.type = "button";
    childRegion.textContent = "管理子 Region…";
    childRegion.onclick = () => this.placeRegion();
    return childRegion;
  }

  private stateLabel(document: Document, stateId?: string) {
    return document.states.find(state => state.id === stateId)?.name ?? "全部图层";
  }

  private mountStateIndex(parent: HTMLElement, document: Document, stateId?: string) {
    if (!document.states.length) return;
    const index = make(parent, "section");
    index.className = "local-fd-state-index";
    index.setAttribute("aria-label", "状态");
    const header = make(index, "div");
    make(header, "h2", "状态");
    const menu = make(index, "div");
    menu.className = "local-fd-state-options";
    for (const { id, name } of [...document.states, { id: "", name: "全部图层" }]) {
      const choice = make(id ? menu : header, "button", name);
      choice.title = name;
      choice.setAttribute("aria-pressed", String(id === (stateId ?? "")));
      choice.onclick = () => {
        if (id === stateId) return;
        const scroll = menu.scrollTop;
        this.setActiveState(id);
        const next = this.content.querySelector<HTMLElement>(".local-fd-state-options");
        if (next) next.scrollTop = scroll;
        this.content.querySelector<HTMLElement>('.local-fd-state-index [aria-pressed="true"]')?.focus({ preventScroll: true });
      };
    }
    menu.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }

  private mountComparisonLayers(parent: HTMLElement, document: Document, visible: Layer[]) {
    const heading = make(parent, "div");
    heading.className = "fd-layer-heading";
    make(heading, "h2", "图层");
    const list = make(parent, "div");
    list.className = "fd-layer-list";
    for (const layer of document.layers) {
      const included = visible.includes(layer);
      const row = make(list, "button");
      row.className = "fd-layer-row";
      row.disabled = !included;
      row.dataset.included = String(included);
      make(row, "span", layer.name);
      if (!included) make(row, "span", "隐藏").className = "fd-layer-visibility";
      if (!included) row.setAttribute("aria-label", `${layer.name}（未包含在当前状态）`);
      row.onclick = () => {
        const card = Array.from(this.content.querySelectorAll<HTMLElement>(".local-fd-comparison-cards > button"))
          .find(item => item.dataset.layer === layer.id);
        card?.scrollIntoView({ block: "nearest" });
        card?.focus({ preventScroll: true });
      };
    }
  }

  private resetReview() {
    this.reviewExcluded.clear();
    this.reviewExpanded.clear();
    this.reviewState = undefined;
    this.reviewReturn = undefined;
  }

  private mountStateReview(workspace: HTMLElement, sidebar: HTMLElement, document: Document) {
    const all = reviewStates(document);
    const states = all.filter(state => !this.reviewExcluded.has(state.id));
    if (!states.length) {
      this.reviewExcluded.clear();
      states.push(...all);
    }
    const { bounds: [, , width, height], markups } = stackedFrames(document, all.map(state => visibleLayers(document, state.id)));
    const artwork = (well: HTMLElement, id: string) => {
      well.style.setProperty("--region-ratio", String(width / height));
      mountImage(well, markups[all.findIndex(state => state.id === id)], "");
    };
    const current = states.find(state => state.id === this.reviewState);
    if (current) {
      const back = action(sidebar, "‹ 返回对照", () => {
        const position = this.reviewReturn;
        this.reviewState = undefined;
        this.render();
        const cards = this.content.querySelector<HTMLElement>(".local-fd-comparison-cards");
        if (cards && position) {
          cards.scrollTo(position.left, position.top);
          cards.querySelector<HTMLElement>(`[data-review-state="${CSS.escape(position.id)}"]`)?.focus({ preventScroll: true });
        }
      });
      back.className = "review-back";
      const active = make(sidebar, "div");
      active.className = "review-current";
      make(active, "small", "当前状态");
      make(active, "strong", current.name);
      mountLayerInspection(sidebar, document, current.id, this.reviewExpanded);
      const stage = make(workspace, "div");
      stage.className = "review-inspection";
      const well = make(stage, "div");
      well.className = "local-fd-comparison-preview";
      artwork(well, current.id);
      const step = mountStateStrip(stage, document, states, current.id, (id, focus) => {
        if (id === current.id) return;
        this.reviewState = id;
        this.render();
        if (focus) this.content.querySelector<HTMLElement>(`[data-thumbnail="${CSS.escape(id)}"]`)?.focus();
      });
      sidebar.closest<HTMLElement>(".local-fd-host")!.onkeydown = event => {
        if (this.dialog?.open || isTyping(event.target)) return;
        if (event.key === "Escape") { event.preventDefault(); back.click(); }
        if (states.length > 1 && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
          event.preventDefault();
          step(event.key === "ArrowLeft" ? -1 : 1);
        }
      };
      return;
    }

    const scope = make(sidebar, "section");
    scope.className = "review-scope";
    scope.setAttribute("aria-label", "参与对照的状态");
    const heading = make(scope, "header");
    make(heading, "h2", "参与对照的状态");
    make(heading, "span", `${states.length} / ${all.length}`);
    const title = make(workspace, "header");
    title.className = "review-title";
    make(title, "h2", "状态对照");
    make(title, "span", `${states.length} 个状态`);
    make(title, "small", "点击画面查看图层");
    const cards = make(workspace, "div");
    cards.className = "local-fd-comparison-cards review-cards";
    for (const { id, name } of all) {
      const label = make(scope, "label");
      const input = make(label, "input");
      input.type = "checkbox";
      input.checked = !this.reviewExcluded.has(id);
      input.disabled = input.checked && states.length === 1;
      input.dataset.reviewScope = id;
      input.onchange = () => {
        const { scrollTop, scrollLeft } = cards;
        if (input.checked) this.reviewExcluded.delete(id);
        else this.reviewExcluded.add(id);
        this.render();
        this.content.querySelector<HTMLElement>(".review-cards")?.scrollTo(scrollLeft, scrollTop);
        this.content.querySelector<HTMLElement>(`[data-review-scope="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      };
      make(label, "span", name);
      if (this.reviewExcluded.has(id)) continue;
      const card = action(cards, "", () => {
        this.reviewReturn = { id, top: cards.scrollTop, left: cards.scrollLeft };
        this.reviewState = id;
        this.render();
        this.content.querySelector<HTMLElement>(".review-back")?.focus();
      });
      card.dataset.reviewState = id;
      const caption = make(card, "div");
      caption.className = "review-caption";
      make(caption, "strong", name);
      make(caption, "small", `${visibleLayers(document, id).length} 个图层`);
      const well = make(card, "div");
      well.className = "local-fd-comparison-preview";
      artwork(well, id);
    }
  }

  private mountComparison(host: HTMLElement, document: Document, layers: Layer[], stateId: string | undefined, sidebar: HTMLElement) {
    const workspace = make(host, "section");
    workspace.className = "local-fd-comparison";
    const header = make(workspace, "div");
    header.className = "local-fd-comparison-bar";
    const byView = this.state.compare === "views";
    const scopes = make(header, "div");
    scopes.className = "local-fd-comparison-scopes";
    scopes.setAttribute("role", "group");
    scopes.setAttribute("aria-label", "对照范围");
    for (const [scope, label] of [["states", "按状态"], ["views", "按视图"]] as const) {
      const button = make(scopes, "button", label);
      button.setAttribute("aria-pressed", String(this.state.compare === scope));
      button.onclick = () => {
        if (this.state.compare === scope) return;
        this.state.compare = scope;
        this.resetReview();
        this.render();
        this.content.querySelector<HTMLButtonElement>('.local-fd-comparison-scopes [aria-pressed="true"]')?.focus();
      };
    }
    if (!byView) {
      this.mountStateReview(workspace, sidebar, document);
      return;
    }

    const cards = make(workspace, "div");
    cards.className = "local-fd-comparison-cards";
    cards.dataset.scope = byView ? "views" : "states";
    const open = (mode: FdViewState["mode"], id = stateId, layerId = this.state.layerId) => {
      this.state = { ...this.state, compare: undefined, mode, layerId, stateId: id };
      this.render();
      this.content.querySelector<HTMLButtonElement>(".local-fd-compare-action")?.focus();
    };
    const card = (label: string, action: () => void, preview?: Layer[]) => {
      const button = make(cards, "button");
      make(button, "strong", label);
      const well = make(button, "span");
      well.className = "local-fd-comparison-preview";
      if (preview) {
        try {
          mountImage(well, stackedMarkup(document, preview), "");
        } catch (error) {
          well.textContent = message(error);
        }
      }
      button.onclick = action;
      return well;
    };
    card("合成", () => open("top"), layers);
    const stack = card("分层", () => open("stack"));
    try {
      [...layers].reverse().forEach((layer, index) => {
        mountImage(stack, stackedMarkup(document, [layer]), "local-fd-comparison-plane");
        const depth = layers.length > 1 ? index / (layers.length - 1) : .5;
        const image = stack.lastElementChild as HTMLImageElement;
        image.style.left = `${12 + depth * 10}%`;
        image.style.top = `${32 - depth * 26}%`;
      });
    } catch (error) {
      stack.textContent = message(error);
    }
    for (const layer of layers) {
      const preview = card(`单层 · ${layer.name}`, () => open("detail", stateId, layer.id), [layer]);
      preview.parentElement!.dataset.layer = layer.id;
    }
  }

  private editLayers(edited: readonly (Pick<Layer, "id" | "name"> & Partial<Pick<Layer, "elements">>)[]) {
    try {
      const selectedLayer = this.session.editLayers(edited);
      if (selectedLayer !== undefined) {
        const source = this.session.data;
        queueMicrotask(() => {
          if (this.session.data !== source) return;
          this.state.layerId = selectedLayer;
          this.render();
          this.board?.focusLayer();
        });
      }
    } catch (error) {
      this.options.onError?.(new Error(message(error)));
      queueMicrotask(() => this.render());
    }
  }

  private objectBox(document: Document, item: RegionElement): Rectangle | undefined {
    if (item.type !== "text" || item.coords?.length === 4) return bounds(item);
    const [x, y] = item.coords!;
    const resolve = (value: RegionElement["content"]) =>
      typeof value === "object" ? document.props[value.prop] : value;
    const size = Math.max(1, Number(resolve(item.attrs?.size)) || 16);
    const text = String(resolve(item.content) ?? "");
    this.textMeasure ??= this.content.ownerDocument.createElement("canvas").getContext("2d");
    const measure = this.textMeasure;
    if (measure) measure.font = `${Number(resolve(item.attrs?.weight)) || 400} ${size}px serif`;
    const width = Math.max(size / 2, measure?.measureText(text).width ?? size * text.length);
    const align = resolve(item.attrs?.align);
    const offset = align === "center" || align === "middle" ? width / 2 : align === "end" ? width : 0;
    return [x - offset, y - size, width, size * 1.2];
  }

  private async finishExtraction(stage: HTMLElement) {
    const board = this.board;
    const state = this.state;
    const scene = stage.querySelector<HTMLElement>(".fd-layer-scene")!;
    await Promise.allSettled(scene.getAnimations({ subtree: true }).map(animation => animation.finished));
    if (this.destroyed || this.board !== board || this.state !== state || !state.layerId) return;
    this.enterDesign(state.layerId);
  }

  private enterDesign(layerId: string) {
    const region = this.session.regionId;
    const document = this.session.read(region);
    const viewport = this.board?.viewport();
    this.zoomObserver?.disconnect();
    this.compositeArtwork?.destroy();
    this.compositeArtwork = undefined;
    this.board?.destroy();
    this.board = undefined;
    this.content.replaceChildren();
    const history = this.session.createHistory();
    const commit = async (change: Operation | "undo" | "redo") => {
      if (await history.apply(change, () => this.design === workspace)) return this.session.read(region);
    };
    const workspace = mountDesignView(this.content, document, {
      layerId,
      stateLabel: this.stateLabel(document, this.state.stateId),
      selected: this.session.selectionTarget(true),
      box: (model, item) => this.objectBox(model, item),
      commit,
      history: history.status,
      close: (layer, index) => {
        this.state = { mode: "stack", layerId: layer, stateId: this.state.stateId };
        this.session.selection = index < 0 ? undefined : { region, layer, index };
        this.render(viewport, true);
        this.board?.focusLayer();
      },
    });
    this.design = workspace;
    this.content.querySelector<HTMLElement>(".rw-design")!.dataset.panelSide = this.panelSide;
    if (this.options.fileControls) this.content.querySelector(".rw-design-tree")?.prepend(this.options.fileControls);
    const tree = this.content.querySelector<HTMLElement>(".rw-design-tree");
    if (tree) this.mountProjectBack(tree);
  }

  private mountProjectBack(sidebar: HTMLElement) {
    if (!this.options.onProject) return;
    const back = action(sidebar, "‹ 项目画布", this.options.onProject);
    back.className = "review-back";
    const controls = this.options.fileControls;
    if (controls?.parentElement === sidebar) controls.after(back);
  }

  private mountSurface(surface: HTMLElement, layer: Layer, document: Document) {
    try {
      // Individual layer tools work in local coordinates, without the portal offset.
      const [, , frameWidth, frameHeight] = layer.portal ?? [0, 0, document.width, document.height];
      const local = layer.portal ? { ...document, width: frameWidth, height: frameHeight } : document;
      const planeLayer = layer.portal ? { ...layer, portal: undefined } : layer;
      const svg = stackedMarkup(local, [planeLayer], "fd", { viewport: "design" });
      const parser = new (surface.ownerDocument.defaultView!.DOMParser)();
      const xml = parser.parseFromString(svg, "image/svg+xml");
      if (xml.querySelector("parsererror") || xml.documentElement.namespaceURI !== NAMESPACE) {
        throw new Error(`图层「${layer.name}」包含无效 SVG。`);
      }
      const plane = surface.parentElement!;
      const target = plane.querySelector<HTMLButtonElement>(":scope > .fd-layer-target")!;
      const referenceTargets = plane.querySelectorAll<HTMLButtonElement>(".fd-layer-reference-target");
      mountImage(surface, svg, referenceTargets.length
        ? "local-fd-layer-code local-fd-layer-composite" : "local-fd-layer-code");
      if (referenceTargets.length) {
        const elements = layer.elements.filter(item => !isInstance(item));
        mountImage(surface, stackedMarkup(local, [{ ...planeLayer, elements }], "fd", { viewport: "design" }), "local-fd-layer-code local-fd-layer-base");
      }

      const slot = target.closest<HTMLElement>(".fd-layer-slot")!;
      const stage = slot.closest<HTMLElement>(".fd-layer-view")!;
      const path = address(document, layer);
      slot.dataset.fdLayerId = path;
      const trackPoint = (control: HTMLElement, describePoint: (event: PointerEvent) => Point) => {
        control.addEventListener("pointermove", event => {
          const point = describePoint(event);
          slot.dataset.fdLayerId = `${point.target} (${point.x}, ${point.y})`;
        });
        control.addEventListener("pointerleave", () => { slot.dataset.fdLayerId = path; });
        control.addEventListener("pointerdown", event => { this.point = describePoint(event); });
      };
      const openReference = (item: RegionElement) => {
        const state = item.attrs?.state;
        this.openRegion(item.type, undefined, typeof state === "string" ? state : undefined);
      };
      for (const reference of referenceTargets) {
        const index = Number(reference.dataset.elementIndex);
        const item = layer.elements[index];
        const [left, top, width, height] = item.coords!;
        // Keep the parent's props and the instance's overrides while moving its viewport to the origin.
        const elements = [{ ...item, coords: [0, 0, width, height] }];
        const svg = stackedMarkup({ ...document, width, height }, [{ ...planeLayer, elements }], "fd", { viewport: "design" });
        mountImage(reference, svg, "local-fd-layer-code");
        const referencePath = address(document, layer, item, index);
        trackPoint(reference, event => ({
          layer: layer.id,
          x: Math.round(left + event.offsetX * width / reference.clientWidth),
          y: Math.round(top + event.offsetY * height / reference.clientHeight),
          target: referencePath,
        }));
        reference.addEventListener("click", () => {
          this.session.selection = { region: document.id, layer: layer.id, index };
        });
      }

      const coordinates = (event: MouseEvent) => {
        const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
        return [
          (event.clientX - rect.left) * frameWidth / rect.width,
          (event.clientY - rect.top) * frameHeight / rect.height,
        ] as const;
      };
      trackPoint(target, event => {
        const [x, y] = coordinates(event).map(Math.round);
        const hit = layer.elements.findLastIndex(item => {
          if (stage.dataset.mode === "stack" && isInstance(item)) return false;
          const box = bounds(item);
          if (!box) return false;
          const [left, top, w, h] = box;
          return x >= left && x <= left + w && y >= top && y <= top + h;
        });
        return { layer: layer.id, x, y, target: hit < 0 ? path : address(document, layer, layer.elements[hit], hit) };
      });
      target.addEventListener("dblclick", event => {
        if (stage.dataset.mode === "stack") return;
        const [x, y] = coordinates(event);
        const hit = layer.elements.findLast(item => {
          if (!isInstance(item) || !item.coords) return false;
          const [left, top, w, h] = item.coords;
          return x >= left && x < left + w && y >= top && y < top + h;
        });
        if (!hit) return;
        event.stopImmediatePropagation();
        openReference(hit);
      }, true);
    } catch (error) {
      const status = make(surface, "p", message(error));
      status.className = "local-fd-layer-code-error";
      status.setAttribute("role", "status");
    }
  }

  private openDialog(title: string) {
    this.dialog?.close();
    const dialog = make(this.content, "dialog");
    dialog.className = "lloom-dialog";
    dialog.setAttribute("aria-label", title);
    const heading = make(dialog, "header");
    make(heading, "h2", title);
    const close = make(heading, "button", "关闭");
    close.onclick = () => dialog.close();
    const body = make(dialog, "div");
    body.className = "lloom-dialog-body";
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (this.dialog === dialog) this.dialog = undefined;
    }, { once: true });
    this.dialog = dialog;
    dialog.showModal();
    return { dialog, body };
  }

  private showReferences() {
    const { definitions, references } = referenceMap(readDocument(this.session.data, undefined, this.options.documentOptions));
    const { dialog, body } = this.openDialog("Region 引用关系");
    dialog.classList.add("local-fd-references");
    const graph = mountFdReferences(body, definitions, references, this.session.regionId, (id, layerId) => {
      this.openRegion(id, undefined, undefined, layerId);
    });
    dialog.addEventListener("close", () => graph.destroy(), { once: true });
  }

  private editSource() {
    const { dialog, body } = this.openDialog("编辑 lloom 源码");
    make(body, "p", "首个 Region 是入口。修改共享定义会更新所有引用。");
    const input = make(body, "textarea");
    input.className = "local-fd-source";
    input.setAttribute("aria-label", "lloom 源码");
    input.value = this.session.data;
    input.spellcheck = false;
    const status = make(body, "p");
    status.setAttribute("role", "alert");
    const footer = make(body, "div");
    footer.className = "local-fd-dialog-actions";
    make(footer, "button", "取消").onclick = () => dialog.close();
    const apply = make(footer, "button", "应用修改");
    apply.className = "local-fd-apply";
    apply.onclick = () => {
      try {
        if (!dialog.open) return;
        readDocument(input.value, undefined, this.options.documentOptions);
        this.session.commitSource(input.value);
        this.render();
      } catch (error) {
        status.textContent = message(error);
      }
    };
    input.focus();
  }

  private placeRegion() {
    const region = this.session.read();
    const layer = region.layers.find(item => item.id === this.state.layerId)!;
    const instances = layer.elements.filter(isInstance);
    const { dialog, body } = this.openDialog("管理子 Region · " + layer.name);
    const form = make(body, "form");
    form.className = "local-fd-placement";
    const field = <K extends "select" | "input">(label: string, tag: K) =>
      make(make(form, "label", label), tag);
    const instance = field("操作", "select");
    option(instance, "添加新实例", "");
    instances.forEach((item, index) => option(instance, `${item.type} (${item.coords?.join(", ")})`, String(index)));
    const definition = field("引用", "select");
    option(definition, "新建定义", "");
    region.regions.filter(item => item.id !== region.id).forEach(item => option(definition, item.id, item.id));
    const name = field("名称", "input");
    let number = 1;
    while (region.regions.some(item => item.id === "Panel" + number)) number++;
    name.value = "Panel" + number;
    const fields = ["X", "Y", "宽", "高"].map(label => {
      const input = field(label, "input");
      input.type = "number";
      input.step = "any";
      input.required = true;
      return input;
    });
    const setCoords = (coords: number[]) => fields.forEach((input, index) => { input.value = String(coords[index]); });
    const configureDefinition = () => {
      const child = region.regions.find(item => item.id === definition.value);
      name.parentElement!.hidden = Boolean(child);
      setCoords([0, 0, child?.width ?? Math.min(region.width, 320), child?.height ?? Math.min(region.height, 240)]);
    };
    definition.onchange = configureDefinition;
    instance.onchange = () => {
      const item = instance.value ? instances[Number(instance.value)] : undefined;
      definition.disabled = Boolean(item);
      definition.value = item?.type ?? "";
      configureDefinition();
      if (item?.coords) setCoords(item.coords);
    };
    configureDefinition();
    const status = make(form, "p");
    status.setAttribute("role", "alert");
    const footer = make(form, "div");
    footer.className = "local-fd-dialog-actions";
    const cancel = make(footer, "button", "取消");
    cancel.type = "button";
    cancel.onclick = () => dialog.close();
    const apply = make(footer, "button", "应用修改");
    apply.type = "submit";
    apply.className = "local-fd-apply";
    form.onsubmit = event => {
      event.preventDefault();
      try {
        if (!dialog.open) return;
        const coords = fields.map(input => input.valueAsNumber);
        const type = definition.value || name.value.trim();
        const next = this.session.read(region.id);
        const createsDefinition = !definition.value;
        if (createsDefinition) {
          if (!type || !isInstance({ type })) throw new Error("请填写有效的 Region 名称");
          next.regions.push({ id: type, width: coords[2], height: coords[3], props: {},
            layers: [{ id: "Main", name: "Main", elements: [] }], states: [] });
        }
        const elements = next.layers.find(item => item.id === layer.id)!.elements;
        const item = instance.value ? elements.filter(isInstance)[Number(instance.value)] : undefined;
        if (item) item.coords = coords;
        else elements.push({ type, coords, attrs: {} } satisfies RegionElement);
        this.session.commitSource(writeDocument(next, this.options.documentOptions));
        if (createsDefinition) this.openRegion(type);
        else this.render();
      } catch (error) {
        status.textContent = message(error);
      }
    };
  }
}
