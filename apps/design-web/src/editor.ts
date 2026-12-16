import { createSvgImage } from "@lonyi/lloom-ui";
import {
  address, bounds, isInstance, mergeEditedVisible, readDocument,
  proposePatch, referenceMap, resolveStateLayers, revision, writeDocument,
} from "@lonyi/lloom-core";
import { NAMESPACE, renderPlan, stackedFrames, stackedMarkup } from "@lonyi/lloom-renderer-svg";
import type { Document, DocumentOptions, Element as RegionElement, Layer, Operation, Rectangle } from "@lonyi/lloom-core";
import { mountFdLayerView, mountFdReferences, type FdLayerReference, type FdViewState } from "./layer-view.js";
import { mountDesignView } from "./design-view.js";
import { mountCanvasControls } from "./canvas-controls.js";

type ViewState = Partial<FdViewState> & { stateId?: string; compare?: "states" | "views" };
type Point = { layer: string; x: number; y: number; target: string };
type Selection = { region: string; layer: string; index: number };

export interface EditorOptions {
  documentOptions?: DocumentOptions;
  onChange(source: string): void;
  onError?(error: Error): void;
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

const visibleLayers = (document: Document, stateId?: string) =>
  resolveStateLayers(document, stateId) ?? document.layers.filter(layer => !layer.portal);
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

export class LloomEditor {
  private readonly content: HTMLElement;
  private readonly parents: { id: string; state: ViewState }[] = [];
  private board?: ReturnType<typeof mountFdLayerView>;
  private design?: ReturnType<typeof mountDesignView>;
  private dialog?: HTMLDialogElement;
  private destroyed = false;
  private source = "";
  private currentRegion = "";
  private state: ViewState = {};
  private point?: Point;
  private selection?: Selection;
  private textMeasure?: CanvasRenderingContext2D | null;
  private panelSide: "left" | "right" = "left";
  private zoom = 1;

  constructor(root: HTMLElement, source: string, private readonly options: EditorOptions) {
    this.content = make(root, "div");
    this.content.className = "lloom-editor";
    this.source = source;
    this.render();
  }

  get data() { return this.source; }
  get regionId() { return this.currentRegion; }
  get viewState() { return this.state; }
  get fdPoint() { return this.point; }
  get selectionTarget(): string | undefined {
    if (this.design) return this.design.selectionTarget();
    if (!this.currentRegion) return;
    const document = readDocument(this.source, this.currentRegion, this.options.documentOptions);
    const layer = document.layers.find(item => item.id === this.state.layerId);
    const selected = this.selection;
    if (this.state.mode === "detail" && selected?.region === document.id && selected.layer === layer?.id) {
      const item = layer.elements[selected.index];
      if (item) return address(document, layer, item, selected.index);
    }
    return address(document, this.state.mode === "detail" ? layer : undefined);
  }

  setSource(source: string) {
    if (this.destroyed || this.source === source) return;
    this.source = source;
    this.selection = undefined;
    this.render();
  }

  destroy() {
    this.destroyed = true;
    this.dialog?.close();
    this.board?.destroy();
    this.design?.destroy();
    this.content.remove();
  }

  openRegion(id: string, ancestor?: number, stateId?: string, layerId?: string) {
    const region = readDocument(this.source, id, this.options.documentOptions);
    const index = ancestor ?? this.parents.findIndex(item => item.id === id);
    if (index >= 0) {
      this.state = this.parents[index].state;
      this.parents.length = index;
    } else if (id !== this.currentRegion) {
      this.parents.push({ id: this.currentRegion, state: this.state });
      this.state = { stateId };
    }
    if (layerId) {
      const active = region.states.find(state => state.id === this.state.stateId);
      this.state = { mode: "detail", layerId, stateId: active?.layers.includes(layerId) ? active.id : "" };
    }
    this.currentRegion = id;
    this.render();
    return { id };
  }

  setActiveState(id: string) {
    const document = readDocument(this.source, this.currentRegion, this.options.documentOptions);
    const state = document.states.find(state => state.id === id);
    if (id && !state) throw new Error("未知状态 id：" + id);
    const layers = visibleLayers(document, id);
    const layerId = layers.find(layer => layer.id === this.state.layerId)?.id ?? layers[0]?.id;
    this.state = { ...this.state, mode: this.state.mode ?? "top", layerId, stateId: id };
    this.render();
    return {
      activeStateId: id,
      message: state ? `已激活状态「${state.name}」。` : "已显示全部图层。",
    };
  }

  private save(source: string) {
    const previous = this.source;
    this.source = source;
    try {
      this.options.onChange(source);
    } catch (error) {
      if (this.source === source) this.source = previous;
      throw error;
    }
  }

  private render(viewport?: ReturnType<NonNullable<LloomEditor["board"]>["viewport"]>) {
    if (this.destroyed) return;
    this.dialog?.close();
    this.board?.destroy();
    this.board = undefined;
    this.design?.destroy();
    this.design = undefined;
    this.content.replaceChildren();
    this.point = undefined;
    let document: Document;
    try {
      const root = readDocument(this.source, undefined, this.options.documentOptions);
      const current = root.regions.find(region => region.id === this.currentRegion);
      if (!current || this.parents.some(parent => !root.regions.some(region => region.id === parent.id))) {
        this.parents.length = 0;
        this.state = {};
        document = root;
      } else {
        document = { ...current, regions: root.regions };
      }
      this.currentRegion = document.id;
    } catch (error) {
      make(this.content, "p", "无法打开 lloom 文档：" + message(error)).setAttribute("role", "alert");
      make(this.content, "button", "编辑 DSL").onclick = () => this.editSource();
      return;
    }

    const stateId = this.state.stateId === "" ? "" :
      document.states.find(state => state.id === this.state.stateId)?.id ?? document.states[0]?.id;
    const layers = visibleLayers(document, stateId);
    const layerId = layers.find(layer => layer.id === this.state.layerId)?.id ?? layers[0]?.id ?? "";
    const view = { mode: this.state.mode ?? "top", layerId, overviewMode: this.state.overviewMode };
    this.state = { ...this.state, ...view, stateId };
    const toolbar = this.mountToolbar(document);

    const host = make(this.content, "div");
    host.className = "local-fd-host";
    host.style.setProperty("--region-ratio", String(document.width / document.height));
    host.dataset.panelSide = this.panelSide;
    toolbar.side.onchange = () => {
      this.panelSide = toolbar.side.value === "right" ? "right" : "left";
      host.dataset.panelSide = this.panelSide;
    };
    const changeZoom = (value: number) => {
      this.zoom = Math.min(3, Math.max(.25, value));
      host.style.setProperty("--rw-zoom", String(this.zoom));
      canvasControls.scale.textContent = `${Math.round(this.zoom * 100)}%`;
    };
    const rail = make(host, "div");
    rail.className = "local-fd-rail";
    const canvasControls = mountCanvasControls(rail, host,
      factor => changeZoom(this.zoom * factor), () => changeZoom(1));
    changeZoom(this.zoom);
    if (this.state.compare) {
      host.classList.add("is-comparing");
      this.mountComparison(host, document, layers, stateId);
      return;
    }

    const layer = make(host, "aside");
    layer.className = "local-fd-layer-tools";
    layer.setAttribute("aria-label", "图层");
    const canvas = make(host, "div");
    canvas.className = "local-fd-canvas";
    const views = make(rail, "div");
    views.className = "local-fd-view-bar";
    rail.prepend(views);
    const index = this.mountStateIndex(host, document, stateId);
    index?.classList.add("local-fd-canvas-index");
    const status = make(canvas, "strong", this.stateLabel(document, stateId));
    status.className = "local-fd-state-context";
    status.hidden = !document.states.length;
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
      updateInspection();
    }, edited => this.editLayers(edited), references, {
      views, layer, childRegion: toolbar.childRegion, workspace: this.content, canvas: canvasControls.group,
    });
    try {
      const composite = document.regions.some(region => region.layers.some(layer => layer.portal))
        ? renderPlan(document, { state: stateId || undefined })
        : undefined;
      if (composite?.hasPortals) {
        const layerView = stage.querySelector<HTMLElement>(".fd-layer-view")!;
        layerView.classList.add("has-portal-composite");
        const markup = composite.markup.replace(/<\/svg>$/, () =>
          `<rect x="0.5" y="0.5" width="${Math.max(0, document.width - 1)}" height="${Math.max(0, document.height - 1)}" fill="none" stroke="#8090ab" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/></svg>`);
        mountImage(layerView, markup, "local-fd-portal-composite");
      }
    } catch (error) {
      this.options.onError?.(new Error(message(error)));
    }
    this.board = board;
    const surfaces = canvas.querySelectorAll<HTMLElement>(".fd-layer-scene > .fd-layer-slot .fd-layer-surface");
    const inspection = make(host, "aside");
    inspection.className = "local-fd-inspection";
    inspection.setAttribute("aria-label", "图层对象");
    let highlight: HTMLElement | undefined;
    const selectObject = (layer: Layer, index: number, restoreFocus = false) => {
      this.selection = { region: document.id, layer: layer.id, index };
      updateInspection();
      if (restoreFocus) inspection.querySelector("select")?.focus({ preventScroll: true });
    };
    const updateInspection = () => {
      const detail = this.state.mode === "detail";
      host.classList.toggle("is-inspecting", detail);
      inspection.hidden = !detail;
      highlight?.remove();
      highlight = undefined;
      if (!detail) return;
      const layerIndex = layers.findIndex(item => item.id === this.state.layerId);
      if (layerIndex < 0) {
        inspection.replaceChildren();
        return;
      }
      const layer = layers[layerIndex];
      const selected = this.selection;
      const index = selected?.region === document.id && selected.layer === layer.id ? selected.index : -1;
      this.inspectLayer(inspection, document, layer, index, next => selectObject(layer, next, true));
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
    layers.forEach((layer, index) => this.mountSurface(surfaces[index], layer, document, next => selectObject(layer, next)));
    board.update(view);
    if (viewport) board.restoreViewport(viewport);
    updateInspection();
  }

  private mountToolbar(document: Document) {
    const toolbar = make(this.content, "div");
    toolbar.className = "local-fd-state-bar";
    const context = make(toolbar, "div");
    context.className = "local-fd-context";
    this.parents.forEach(({ id }, index) => {
      make(context, "button", id).onclick = () => this.openRegion(id, index);
      make(context, "span", "›").setAttribute("aria-hidden", "true");
    });
    const regions = make(context, "select");
    regions.className = "local-fd-region";
    regions.setAttribute("aria-label", "当前 Region");
    document.regions.forEach(region => option(regions, region.id, region.id));
    regions.value = document.id;
    regions.onchange = () => this.openRegion(regions.value);
    const size = make(context, "span", `${document.width} × ${document.height}`);
    size.className = "local-fd-size";
    const compare = make(context, "button", this.state.compare ? "退出对照" : "对照");
    compare.className = "local-fd-compare-action";
    compare.onclick = () => {
      this.state.compare = this.state.compare ? undefined : "states";
      this.render();
      this.content.querySelector<HTMLButtonElement>(".local-fd-compare-action")?.focus();
    };
    const side = make(context, "select");
    side.setAttribute("aria-label", "图层面板位置");
    option(side, "面板靠左", "left");
    option(side, "面板靠右", "right");
    side.value = this.panelSide;
    side.hidden = !!this.state.compare;
    const actions = make(toolbar, "div");
    actions.className = "local-fd-actions";
    make(actions, "button", "引用关系").onclick = () => this.showReferences();
    const editRegion = make(actions, "button", "编辑 Region");
    editRegion.className = "local-fd-edit-region";
    editRegion.onclick = () => this.enterDesign();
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
    return { side, childRegion };
  }

  private stateLabel(document: Document, stateId?: string) {
    return document.states.find(state => state.id === stateId)?.name ?? "全部图层";
  }

  private mountStateIndex(parent: HTMLElement, document: Document, stateId?: string) {
    if (!document.states.length) return;
    const index = make(parent, "details");
    index.className = "local-fd-state-index";
    const trigger = make(index, "summary");
    trigger.setAttribute("aria-label", "Region 状态");
    trigger.title = "Region 状态";
    for (let i = 0; i < 3; i++) make(trigger, "span").setAttribute("aria-hidden", "true");
    const menu = make(index, "div");
    menu.className = "lloom-menu-panel";
    make(menu, "strong", "状态");
    for (const { id, name } of [...document.states, { id: "", name: "全部图层" }]) {
      const choice = make(menu, "button", name);
      choice.setAttribute("aria-pressed", String(id === stateId));
      choice.onclick = () => {
        this.setActiveState(id);
        this.content.querySelector<HTMLElement>(".local-fd-state-index summary")?.focus();
      };
    }
    index.addEventListener("focusout", event => {
      if (!index.contains(event.relatedTarget as Node | null)) index.open = false;
    });
    index.onkeydown = event => {
      if (event.key !== "Escape" || !index.open) return;
      index.open = false;
      trigger.focus();
      event.preventDefault();
    };
    return index;
  }

  private mountComparison(host: HTMLElement, document: Document, layers: Layer[], stateId?: string) {
    const workspace = make(host, "section");
    workspace.className = "local-fd-comparison";
    const header = make(workspace, "div");
    header.className = "local-fd-comparison-bar";
    const byView = this.state.compare === "views";
    if (byView) this.mountStateIndex(header, document, stateId);
    make(header, "h2", "对照");
    const scopes = make(header, "div");
    scopes.className = "local-fd-comparison-scopes";
    scopes.setAttribute("role", "group");
    scopes.setAttribute("aria-label", "对照范围");
    for (const [scope, label] of [["states", "状态"], ["views", "视图"]] as const) {
      const button = make(scopes, "button", label);
      button.setAttribute("aria-pressed", String(this.state.compare === scope));
      button.onclick = () => {
        if (this.state.compare === scope) return;
        this.state.compare = scope;
        this.render();
        this.content.querySelector<HTMLButtonElement>('.local-fd-comparison-scopes [aria-pressed="true"]')?.focus();
      };
    }
    if (byView && document.states.length) make(header, "span", this.stateLabel(document, stateId));

    const cards = make(workspace, "div");
    cards.className = "local-fd-comparison-cards";
    const open = (mode: FdViewState["mode"], id = stateId, layerId = this.state.layerId) => {
      this.state = { ...this.state, compare: undefined, mode, layerId, stateId: id };
      this.render();
      this.content.querySelector<HTMLButtonElement>(".local-fd-compare-action")?.focus();
    };
    const card = (label: string, action: () => void, preview?: Layer[]) => {
      const button = make(cards, "button");
      const well = make(button, "span");
      well.className = "local-fd-comparison-preview";
      if (preview) {
        try {
          mountImage(well, stackedMarkup(document, preview), "");
        } catch (error) {
          well.textContent = message(error);
        }
      }
      make(button, "strong", label);
      button.onclick = action;
      return well;
    };
    if (!byView) {
      const states = document.states.length ? document.states : [{ name: "全部图层", id: "" }];
      const selections = states.map(state => visibleLayers(document, state.id));
      try {
        const { markups } = stackedFrames(document, selections);
        states.forEach((state, index) => {
          mountImage(card(state.name, () => open("top", state.id)), markups[index], "");
        });
      } catch {
        // Keep the other states accessible if one preview cannot be rendered.
        states.forEach((state, index) => card(state.name, () => open("top", state.id), selections[index]));
      }
      return;
    }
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
    for (const layer of layers) card(`单层 · ${layer.name}`, () => open("detail", stateId, layer.id), [layer]);
  }

  private editLayers(edited: readonly (Pick<Layer, "id" | "name"> & Partial<Pick<Layer, "elements">>)[]) {
    try {
      const document = readDocument(this.source, this.currentRegion, this.options.documentOptions);
      const ids = new Set(document.layers.map(layer => layer.id));
      let newLayer = false;
      let selectedLayer: string | undefined;
      const layers = edited.map(layer => {
        if (layer.elements) return { ...layer, elements: layer.elements };
        newLayer = true;
        let { id } = layer;
        if (ids.has(id)) {
          let number = 1;
          while (ids.has("layer-" + number)) number++;
          id = "layer-" + number;
        }
        ids.add(id);
        selectedLayer = id;
        return { ...layer, id, elements: [] };
      });
      this.save(writeDocument(mergeEditedVisible(document, this.state.stateId, layers)));
      if (newLayer) {
        const source = this.source;
        queueMicrotask(() => {
          if (this.source !== source) return;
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

  private inspectLayer(
    panel: HTMLElement, document: Document, layer: Layer, index: number, select: (index: number) => void,
  ) {
    panel.replaceChildren();
    make(panel, "h3", "图层对象");
    const picker = make(panel, "select");
    picker.setAttribute("aria-label", "图层对象");
    option(picker, "选择对象", "");
    for (let i = layer.elements.length - 1; i >= 0; i--) {
      const item = layer.elements[i];
      const name = item.id ?? (typeof item.content === "string" && item.type === "text" ? item.content : `#${i + 1}`);
      option(picker, `${name} · ${item.type}`, String(i));
    }
    picker.onchange = () => select(picker.value ? Number(picker.value) : -1);
    const item = layer.elements[index];
    picker.value = item ? String(index) : "";
    picker.disabled = layer.elements.length === 0;
    if (!item) {
      make(panel, "p", picker.disabled ? "此图层没有对象。" : "在图层中点选对象，或从列表中选择。");
      return;
    }
    const target = address(document, layer, item, index);
    const location = make(panel, "label", "对象路径");
    const path = make(location, "input");
    path.value = target;
    path.readOnly = true;
    path.onfocus = () => path.select();
    if (item.coords?.length) make(panel, "p", `(${item.coords.slice(0, 2).join(", ")})${item.coords.length > 2
      ? ` · ${item.type === "circle" ? "半径 " : ""}${item.coords.slice(2).join(" × ")}` : ""}`);
    if (item.type === "text") {
      const content = item.content;
      const text = typeof content === "object" ? document.props[content.prop] : content;
      make(panel, "p", String(text ?? ""));
    }
    if (isInstance(item)) {
      const count = referenceMap(document).references.filter(site => site.to === item.type).length;
      make(panel, "p", `引用 ${item.type} · ${count} 处实例`);
      make(panel, "button", "打开定义").onclick = () => {
        const state = item.attrs?.state;
        this.openRegion(item.type, undefined, typeof state === "string" ? state : undefined);
      };
    }
    const edit = make(panel, "button", "编辑对象…");
    edit.className = "local-fd-inspection-edit";
    edit.onclick = () => this.enterDesign(target);
  }

  private enterDesign(selected?: string) {
    const region = this.currentRegion;
    const document = readDocument(this.source, region, this.options.documentOptions);
    const viewport = this.board?.viewport();
    this.board?.destroy();
    this.board = undefined;
    this.content.replaceChildren();
    const undo: string[] = [];
    const redo: string[] = [];
    const history = async (change: Operation | "undo" | "redo") => {
      const source = this.source;
      if (typeof change === "string") {
        const [from, to] = change === "undo" ? [undo, redo] : [redo, undo];
        const next = from.at(-1);
        if (next === undefined) return;
        this.save(next);
        from.pop();
        to.push(source);
      } else {
        const proposal = await proposePatch({ source, baseRevision: await revision(source), operations: [change] }, undefined, this.options.documentOptions);
        if (this.design !== workspace || this.source !== source) return;
        this.save(proposal.after);
        undo.push(source);
        if (undo.length > 100) undo.shift();
        redo.length = 0;
      }
      return readDocument(this.source, region, this.options.documentOptions);
    };
    const workspace = mountDesignView(this.content, document, {
      layerId: this.state.layerId ?? document.layers[0].id,
      stateId: this.state.stateId,
      selected,
      box: (model, item) => this.objectBox(model, item),
      commit: history,
      history: () => ({ undo: undo.length > 0, redo: redo.length > 0 }),
      close: (layer, index) => {
        this.state.layerId = layer;
        this.selection = { region, layer, index };
        this.render(viewport);
        const selector = this.state.mode === "detail" && index >= 0
          ? ".local-fd-inspection-edit" : ".local-fd-edit-region";
        this.content.querySelector<HTMLButtonElement>(selector)?.focus({ preventScroll: true });
      },
    });
    this.design = workspace;
  }

  private mountSurface(surface: HTMLElement, layer: Layer, document: Document, selectObject: (index: number) => void) {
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
        reference.addEventListener("dblclick", () => openReference(item));
        reference.addEventListener("click", event => {
          if (!event.detail) openReference(item);
        });
      }

      const coordinates = (event: MouseEvent) => {
        const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
        return [
          (event.clientX - rect.left) * frameWidth / rect.width,
          (event.clientY - rect.top) * frameHeight / rect.height,
        ] as const;
      };
      const inspectTarget = make(plane, "button");
      inspectTarget.type = "button";
      inspectTarget.className = "local-fd-inspect-target";
      inspectTarget.setAttribute("aria-label", `查看「${layer.name}」中的对象`);
      inspectTarget.onclick = event => {
        if (!event.detail) {
          this.content.querySelector<HTMLSelectElement>(".local-fd-inspection select")?.focus();
          return;
        }
        const [x, y] = coordinates(event);
        const index = layer.elements.findLastIndex(item => {
          const box = this.objectBox(document, item);
          if (!box) return false;
          const [left, top, width, height] = box;
          return x >= left && x <= left + width && y >= top && y <= top + height;
        });
        this.point = {
          layer: layer.id,
          x: Math.round(x),
          y: Math.round(y),
          target: index < 0 ? path : address(document, layer, layer.elements[index], index),
        };
        selectObject(index);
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
    const { definitions, references } = referenceMap(readDocument(this.source, undefined, this.options.documentOptions));
    const { dialog, body } = this.openDialog("Region 引用关系");
    dialog.classList.add("local-fd-references");
    const graph = mountFdReferences(body, definitions, references, this.currentRegion, (id, layerId) => {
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
    input.value = this.source;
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
        this.save(input.value);
        this.render();
      } catch (error) {
        status.textContent = message(error);
      }
    };
    input.focus();
  }

  private placeRegion() {
    const region = readDocument(this.source, this.currentRegion, this.options.documentOptions);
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
        const next = readDocument(this.source, region.id, this.options.documentOptions);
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
        this.save(writeDocument(next));
        if (createsDefinition) this.openRegion(type);
        else this.render();
      } catch (error) {
        status.textContent = message(error);
      }
    };
  }
}
