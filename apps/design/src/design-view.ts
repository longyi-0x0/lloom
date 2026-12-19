import { createSceneCompiler, createSceneIndex, transformPoint, viewportMatrix } from "@lonyi/lloom-scene";
import { mountArtwork } from "./artwork.js";
import { address, isInstance } from "@lonyi/lloom-core";
import { stackedFrames } from "@lonyi/lloom-renderer-svg";
import type { Document, Element, Layer, Operation, Rectangle } from "@lonyi/lloom-core";
import { mountCanvasControls } from "./canvas-controls.js";

type Tool = "select" | "rect" | "text";
type Item = { layer: Layer; element: Element; index: number; path: string };
type Point = [number, number];

interface DesignOptions {
  layerId: string;
  selected?: string;
  stateLabel: string;
  box(document: Document, item: Element): Rectangle | undefined;
  close(layerId: string, index: number): void;
  commit(operation: Operation | "undo" | "redo"): Promise<Document | undefined>;
  history(): { undo: boolean; redo: boolean };
}

export function mountDesignView(host: HTMLElement, initial: Document, options: DesignOptions) {
  const dom = host.ownerDocument;
  function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, className = "", text = "") {
    const element = dom.createElement(tag);
    element.className = className;
    element.textContent = text;
    parent.append(element);
    return element;
  }

  function button(parent: HTMLElement, label: string, click: () => void, title = label) {
    const control = add(parent, "button", "", label);
    control.type = "button";
    control.title = title;
    control.onclick = click;
    return control;
  }

  const editor = add(host, "section", "rw-design");
  editor.setAttribute("aria-label", "编辑工作区");
  const header = add(editor, "header", "rw-design-bar");
  const tools = add(header, "div", "rw-design-tools");
  tools.setAttribute("role", "group");
  tools.setAttribute("aria-label", "画布工具");
  const history = add(header, "div", "rw-design-history");
  const back = button(header, "返回分层", () => {
    if (busy) closeAfterCommit = true;
    else options.close(activeLayer, selected?.index ?? -1);
  });
  back.className = "rw-design-back";
  const tree = add(editor, "aside", "rw-design-tree");
  tree.setAttribute("aria-label", "图层与对象");
  const context = add(tree, "div", "local-fd-context");
  const region = add(context, "div", "local-fd-region-field");
  add(region, "strong", "", initial.id);
  add(region, "span", "local-fd-size", `${initial.width} × ${initial.height}`);
  const state = add(tree, "div", "rw-design-state");
  add(state, "span", "", "状态");
  add(state, "strong", "", options.stateLabel);
  const objectList = add(tree, "div", "rw-design-tree-list");
  const workspace = add(editor, "div", "rw-design-workspace");
  const canvas = add(workspace, "div", "rw-design-viewport");
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "编辑画布");
  const pad = add(canvas, "div", "rw-design-pad");
  const artboard = add(pad, "div", "rw-design-artboard");
  const artwork = mountArtwork(artboard, { onError: error => { status.textContent = error.message; } });
  const compileScene = createSceneCompiler();
  const boundary = add(artboard, "div", "rw-design-boundary");
  const outline = add(artboard, "div", "rw-design-selection");
  const handle = add(outline, "span", "rw-design-handle");
  const panel = add(editor, "aside", "rw-design-properties");
  panel.setAttribute("aria-label", "属性");
  const rail = add(workspace, "div", "local-fd-rail");
  const status = add(editor, "div", "rw-design-status");
  status.setAttribute("role", "status");

  let model = initial;
  let layers: Layer[] = [];
  let items: Item[] = [];
  let itemsByPath = new Map<string, Item>();
  let sceneIndex: ReturnType<typeof createSceneIndex> | undefined;
  let selected: Item | undefined;
  let activeLayer = options.layerId;
  let tool: Tool = "select";
  let scale: number | undefined;
  let actualScale = 1;
  let frame: Rectangle = [0, 0, model.width, model.height];
  let busy = false;
  let closeAfterCommit = false;
  let gesture: {
    pointerId: number;
    start: Point;
    item?: Item;
    mode: "move" | "resize" | "rect" | "text";
    coords?: number[];
    end: Point;
  } | undefined;

  const toolButtons = ([
    ["select", "选择", "V"], ["rect", "矩形", "R"], ["text", "文字", "T"],
  ] as const).map(([id, label, shortcut]) => ({
    id, element: button(tools, label, () => setTool(id), `${label} (${shortcut})`),
  }));
  const undo = button(history, "撤销", () => void commit("undo"), "撤销");
  undo.setAttribute("aria-label", "撤销");
  const redo = button(history, "重做", () => void commit("redo"), "重做");
  redo.setAttribute("aria-label", "重做");
  const { scale: zoomValue } = mountCanvasControls(rail,
    factor => changeScale(actualScale * factor), () => changeScale(undefined));

  function fit() {
    actualScale = scale ?? Math.min(1, Math.max(1, canvas.clientWidth - 116) / frame[2],
      Math.max(1, canvas.clientHeight - 108) / frame[3]);
    artboard.style.width = `${frame[2] * actualScale}px`;
    artboard.style.height = `${frame[3] * actualScale}px`;
    zoomValue.textContent = `${Math.round(actualScale * 100)}%`;
  }

  function changeScale(value: number | undefined) {
    scale = value === undefined ? undefined : Math.min(8, Math.max(.05, value));
    fit();
  }

  function setTool(next: Tool) {
    tool = next;
    artboard.dataset.tool = tool;
    for (const { id, element } of toolButtons) element.setAttribute("aria-pressed", String(id === tool));
  }

  function paint(preview?: { item: Item; coords: number[] }) {
    const visible = preview ? layers.map(layer => layer === preview.item.layer ? {
      ...layer,
      elements: layer.elements.map((element, index) =>
        index === preview.item.index ? { ...element, coords: preview.coords } : element),
    } : layer) : layers;
    try {
      // Freeze the viewBox during a drag, even if a nested popup moves.
      const current = model;
      const area: Rectangle = preview ? frame : layers[0].portal ?? [0, 0, current.width, current.height];
      const fallback = () => stackedFrames(current, [visible], { area }).markups[0];
      if (preview) {
        artwork.update(() => compileScene(current, { layers: visible }), area, fallback);
      } else {
        const scene = compileScene(current, { layers: visible });
        artwork.update(scene, area, fallback);
        sceneIndex = createSceneIndex(scene);
        frame = area;
        fit();
        boundary.hidden = frame[0] === 0 && frame[1] === 0 && frame[2] === model.width && frame[3] === model.height;
        position(boundary, [0, 0, model.width, model.height]);
      }
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    }
  }

  function draw(box: Rectangle | undefined, resizable = false) {
    outline.hidden = !box;
    handle.hidden = !resizable;
    if (!box) return;
    position(outline, box);
  }

  function position(node: HTMLElement, [x, y, width, height]: Rectangle) {
    node.style.left = `${(x - frame[0]) / frame[2] * 100}%`;
    node.style.top = `${(y - frame[1]) / frame[3] * 100}%`;
    node.style.width = `${width / frame[2] * 100}%`;
    node.style.height = `${height / frame[3] * 100}%`;
  }

  function canvasBox(item: Item, element = item.element): Rectangle | undefined {
    const box = options.box(model, element);
    const origin = item.layer.portal;
    if (!box || !origin) return box;
    return [box[0] + origin[0], box[1] + origin[1], box[2], box[3]];
  }

  function drawSelected() {
    draw(selected && canvasBox(selected), selected?.element.coords?.length === 4);
  }

  const label = (item: Item) => item.element.id ??
    (item.element.type === "text" && typeof item.element.content === "string" ? item.element.content : item.element.type);

  const expanded = new Set([activeLayer]);
  const rows = new Map<string, HTMLButtonElement>();
  const layerRows = new Map<string, HTMLButtonElement>();
  function buildTree() {
    rows.clear();
    layerRows.clear();
    objectList.replaceChildren();
    add(objectList, "h2", "", "图层");
    for (const layer of layers) {
      const entry = button(objectList, (layer.portal ? "浮层 · " : "") + layer.name, () => {
        const opening = !expanded.has(layer.id);
        if (opening) expanded.add(layer.id);
        else expanded.delete(layer.id);
        buildTree();
        select(opening || selected?.layer === layer ? undefined : selected);
        layerRows.get(layer.id)?.focus({ preventScroll: true });
      });
      entry.setAttribute("aria-expanded", String(expanded.has(layer.id)));
      entry.className = "rw-design-layer";
      layerRows.set(layer.id, entry);
      for (const item of items.filter(item => item.layer === layer)) {
        const row = button(objectList, "", () => select(item), label(item));
        row.className = "rw-design-row";
        row.hidden = !expanded.has(layer.id);
        const symbol = add(row, "span", "", item.element.type === "text" ? "T" : isInstance(item.element) ? "◇" : "□");
        symbol.setAttribute("aria-hidden", "true");
        add(row, "span", "", label(item));
        rows.set(item.path, row);
      }
    }
  }

  function coordinateKeys(element: Element) {
    return element.type === "circle" ? ["x", "y", "r"] : ["x", "y", "width", "height"];
  }

  function field(group: HTMLElement, name: string, key: string, initialValue: number | string, item: Item) {
    const input = add(add(group, "label", "", name), "input");
    input.type = typeof initialValue === "number" ? "number" : "text";
    input.step = "any";
    input.value = String(initialValue);
    input.onkeydown = event => {
      if (event.key === "Enter") input.blur();
      if (event.key === "Escape") { input.value = String(initialValue); input.blur(); }
    };
    input.onchange = () => {
      const value = input.type === "number" ? input.valueAsNumber : input.value;
      if (value === initialValue) return;
      if (typeof value === "number" && (!Number.isFinite(value) || (["width", "height", "r", "size"].includes(key) && value <= 0))) {
        input.value = String(initialValue);
        status.textContent = "请输入有效数值，尺寸需大于零。";
        return;
      }
      void commit({ op: "update", target: item.path, set: { [key]: value } }, item.path);
    };
  }

  function properties() {
    panel.replaceChildren();
    add(panel, "h2", "", "属性");
    if (!selected) {
      add(panel, "p", "", `${frame[2]} × ${frame[3]}`);
      add(panel, "p", "", "选择画布或列表中的对象。");
      return;
    }
    const item = selected;
    add(panel, "h3", "rw-design-object-name", label(item));
    add(panel, "p", "rw-design-path", item.path);
    if (item.element.coords?.length) {
      add(panel, "h3", "", "位置与尺寸");
      const geometry = add(panel, "div", "rw-design-fields");
      const names = item.element.type === "circle" ? ["X", "Y", "半径"] : ["X", "Y", "宽度", "高度"];
      item.element.coords.forEach((value, index) => field(geometry, names[index], coordinateKeys(item.element)[index], value, item));
    }
    if (item.element.type === "text" && typeof item.element.content === "string") {
      add(panel, "h3", "", "文字");
      const text = add(panel, "div", "rw-design-fields");
      field(text, "内容", "content", item.element.content, item);
      const size = item.element.attrs?.size;
      if (typeof size !== "object") field(text, "字号", "size", typeof size === "number" ? size : 16, item);
    }
    if (item.element.type === "rect") {
      add(panel, "h3", "", "外观");
      const appearance = add(panel, "div", "rw-design-fields");
      const fill = item.element.attrs?.fill;
      const radius = item.element.attrs?.radius;
      if (typeof fill !== "object") field(appearance, "填充", "fill", String(fill ?? "#000000"), item);
      if (typeof radius !== "object") field(appearance, "圆角", "radius", typeof radius === "number" ? radius : 0, item);
    }
  }

  function select(item?: Item) {
    selected = item;
    if (item) {
      activeLayer = item.layer.id;
      if (!expanded.has(activeLayer)) {
        expanded.add(activeLayer);
        buildTree();
      }
    }
    for (const [path, row] of rows) row.setAttribute("aria-pressed", String(path === item?.path));
    for (const [id, row] of layerRows) row.setAttribute("aria-pressed", String(id === activeLayer));
    drawSelected();
    properties();
  }

  function update(document: Document, path?: string) {
    model = document;
    const current = document.layers.find(layer => layer.id === options.layerId);
    if (!current) throw new Error("当前图层已不存在");
    layers = [current];
    items = layers.flatMap(layer => layer.elements.map((element, index) => ({
      layer, element, index, path: address(model, layer, element, index),
    })).reverse());
    itemsByPath = new Map(items.map(item => [item.path, item]));
    buildTree();
    paint();
    select(items.find(item => item.path === path));
    const history = options.history();
    undo.disabled = !history.undo;
    redo.disabled = !history.redo;
  }

  async function commit(operation: Operation | "undo" | "redo", path = selected?.path) {
    if (busy) return;
    busy = true;
    status.textContent = "";
    const startSelection = selected?.path;
    const startTool = tool;
    let succeeded = false;
    try {
      const next = await options.commit(operation);
      if (next && editor.isConnected) {
        const currentSelection = selected?.path;
        const restoreCanvas = objectList.contains(dom.activeElement);
        const fields = [...panel.querySelectorAll("input")];
        const focused = fields.findIndex(field => field === dom.activeElement);
        update(next, currentSelection === startSelection ? path : currentSelection);
        if (restoreCanvas) canvas.focus({ preventScroll: true });
        panel.querySelectorAll("input")[focused]?.focus({ preventScroll: true });
        if (typeof operation !== "string" && operation.op === "insert") {
          setTool("select");
          if (startTool === "text") panel.querySelector<HTMLInputElement>("input[type=text]")?.focus();
        }
      }
      succeeded = Boolean(next);
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
      paint();
      drawSelected();
      properties();
    } finally {
      busy = false;
      if (closeAfterCommit) {
        closeAfterCommit = false;
        if (succeeded && editor.isConnected) options.close(activeLayer, selected?.index ?? -1);
      }
    }
  }

  function point(event: PointerEvent): Point {
    const rect = artboard.getBoundingClientRect();
    return transformPoint(viewportMatrix(frame, [rect.left, rect.top, rect.width, rect.height]),
      [event.clientX, event.clientY]);
  }

  const snap = (value: number) => Math.round(value * 10) / 10;
  function rectangle(start: Point, end: Point): Rectangle {
    return [snap(Math.min(start[0], end[0])), snap(Math.min(start[1], end[1])),
      snap(Math.abs(end[0] - start[0])), snap(Math.abs(end[1] - start[1]))];
  }

  function hit([x, y]: Point) {
    const node = sceneIndex?.hitTest([x, y], {
      include: entry => itemsByPath.has(entry.id),
      localBounds: entry => {
        const item = itemsByPath.get(entry.id);
        return item && options.box(model, item.element);
      },
    });
    return node && itemsByPath.get(node.id);
  }

  artboard.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0 || busy) return;
    canvas.focus({ preventScroll: true });
    const start = point(event);
    const resizing = event.target === handle;
    const item = resizing ? selected : tool === "select" ? hit(start) : undefined;
    if (tool === "select") select(item);
    gesture = { pointerId: event.pointerId, start, end: start, item,
      mode: tool === "select" ? resizing ? "resize" : "move" : tool };
    artboard.setPointerCapture(event.pointerId);
  };

  artboard.onpointermove = event => {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    gesture.end = point(event);
    if (gesture.mode === "rect") {
      draw(rectangle(gesture.start, gesture.end));
    } else if (gesture.item?.element.coords?.length) {
      const dx = gesture.end[0] - gesture.start[0], dy = gesture.end[1] - gesture.start[1];
      const { item } = gesture;
      const coords = [...item.element.coords!];
      if (gesture.mode === "resize") {
        coords[2] = Math.max(1, snap(coords[2] + dx));
        coords[3] = Math.max(1, snap(coords[3] + dy));
      } else {
        coords[0] = snap(coords[0] + dx);
        coords[1] = snap(coords[1] + dy);
      }
      gesture.coords = coords;
      paint({ item, coords });
      draw(canvasBox(item, { ...item.element, coords }), coords.length === 4);
    }
  };

  artboard.onpointerup = event => {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const finished = gesture;
    gesture = undefined;
    if (finished.mode === "rect" || finished.mode === "text") {
      const layer = layers.find(item => item.id === activeLayer)!;
      let count = 1;
      while (layer.elements.some(item => item.id === `${finished.mode}-${count}`)) count++;
      const id = `${finished.mode}-${count}`;
      const [left, top, width, height] = rectangle(finished.start, finished.end);
      const x = snap(left - (layer.portal?.[0] ?? 0));
      const y = snap(top - (layer.portal?.[1] ?? 0));
      const source = finished.mode === "rect"
        ? `rect ${id} (${x}, ${y}, ${width || 100}, ${height || 64}) { fill: "#b9d6ff" }`
        : `text ${id} (${x}, ${y}) "文字" { size: 16 }`;
      void commit({ op: "insert", target: address(model, layer), source }, address(model, layer, { id, type: finished.mode }));
    } else if (finished.item && finished.coords) {
      const { item, coords } = finished;
      const keys = coordinateKeys(item.element);
      const set = Object.fromEntries(coords.flatMap((value, index) =>
        value === item.element.coords?.[index] ? [] : [[keys[index], value]]));
      if (Object.keys(set).length) void commit({ op: "update", target: item.path, set }, item.path);
    }
  };

  function cancelGesture() {
    if (!gesture) return;
    const { pointerId } = gesture;
    gesture = undefined;
    if (artboard.hasPointerCapture(pointerId)) artboard.releasePointerCapture(pointerId);
    paint();
    drawSelected();
  }
  artboard.onpointercancel = cancelGesture;
  artboard.onlostpointercapture = cancelGesture;
  artboard.ondblclick = () => {
    if (selected?.element.type === "text") panel.querySelector<HTMLInputElement>("input[type=text]")?.focus();
  };
  editor.onkeydown = event => {
    if ((event.target as HTMLElement).matches("input")) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && (key === "z" || key === "y")) {
      event.preventDefault();
      void commit(key === "y" || event.shiftKey ? "redo" : "undo");
    } else if (key === "escape") {
      event.preventDefault();
      if (gesture) cancelGesture();
      else back.click();
    } else if (!event.altKey && !event.ctrlKey && !event.metaKey) {
      if (key === "v" || key === "r" || key === "t") setTool(key === "v" ? "select" : key === "r" ? "rect" : "text");
      if (key === "delete" && selected) void commit({ op: "remove", target: selected.path });
      if (selected?.element.coords?.length && ["arrowleft", "arrowright", "arrowup", "arrowdown"].includes(key)) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        const dx = key === "arrowleft" ? -step : key === "arrowright" ? step : 0;
        const dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0;
        void commit({ op: "update", target: selected.path, dx, dy });
      }
    }
  };
  const observer = new ResizeObserver(fit);
  observer.observe(canvas);
  update(initial, options.selected);
  setTool("select");
  canvas.focus({ preventScroll: true });
  return {
    selectionTarget: () => selected?.path ?? address(model, layers.find(layer => layer.id === activeLayer)),
    destroy() { observer.disconnect(); artwork.destroy(); },
  };
}
