import { resolveEvents, resolveStateId, type Rectangle, type Region, type ResolvedEvent } from "@lonyi/lloom-core";
import { renderScene } from "@lonyi/lloom-renderer-svg";
import { createSceneIndex, type Scene } from "@lonyi/lloom-scene";
import { stateAction } from "./prototype.mjs";
import { action, append } from "./review.js";

export function stateGraph(region: Region, initial = resolveStateId(region) ?? "") {
  const states = initial ? region.states : [{ id: "", name: "普通图层" }, ...region.states];
  const edges: { from: string; to: string; binding: ResolvedEvent }[] = [];
  const outputs = new Map<string, ResolvedEvent>();
  const diagnostics = new Set<string>();
  for (const state of states) {
    for (const binding of resolveEvents(region, state.id)) {
      const target = stateAction(region, binding);
      if (target === null) diagnostics.add(binding.name + " · 无效的 @setState");
      if (typeof target === "string") edges.push({ from: state.id, to: target, binding });
      if (target === undefined && !outputs.has(binding.name)) outputs.set(binding.name, binding);
    }
  }
  return { initial, states, edges, outputs, diagnostics };
}

export function sceneImage(parent: HTMLElement, scene: Scene, box = scene.frame) {
  const image = append(parent, "img");
  image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(renderScene(scene, box).toWellFormed());
  image.alt = "";
  image.draggable = false;
  return image;
}

export interface Camera { pitch: number; rotation: number; distance: number; x: number; y: number }

export function mountSpatial(parent: HTMLElement, scene: Scene, camera: Camera, selected: string | undefined) {
  const viewport = append(parent, "div");
  viewport.className = "page-spatial";
  viewport.tabIndex = 0;
  viewport.setAttribute("aria-label", "3D 图层");
  const stack = append(viewport, "div");
  stack.className = "page-planes";
  stack.style.setProperty("--ratio", String(scene.frame[2] / scene.frame[3]));
  const planes = [...scene.children, ...scene.portals];
  const bounds = selected && createSceneIndex(scene).getVisibleBounds(selected);
  for (const [index, layer] of planes.entries()) {
    const plane = append(stack, "div");
    plane.className = "page-plane";
    plane.style.setProperty("--depth", String(index - (planes.length - 1) / 2));
    const included = selected === layer.id || !!selected?.startsWith(layer.id + ".");
    plane.classList.toggle("selected", included);
    sceneImage(plane, {
      ...scene, children: layer.type === "layer" ? [layer] : [], portals: layer.type === "portal" ? [layer] : [],
    });
    append(plane, "span", layer.name);
    if (included && bounds) {
      const outline = append(plane, "div");
      outline.className = "page-plane-selection";
      const [x, y, width, height] = bounds;
      Object.assign(outline.style, { left: x / scene.frame[2] * 100 + "%", top: y / scene.frame[3] * 100 + "%",
        width: width / scene.frame[2] * 100 + "%", height: height / scene.frame[3] * 100 + "%" });
    }
  }
  const controls = append(parent, "label", "层距");
  controls.className = "page-distance";
  const distance = append(controls, "input");
  Object.assign(distance, { type: "range", min: "0", max: "60", value: String(camera.distance) });
  distance.oninput = () => { camera.distance = distance.valueAsNumber; update(); };
  const update = () => {
    for (const [key, value] of Object.entries(camera)) viewport.style.setProperty("--camera-" + key, String(value));
  };
  let drag: (Camera & { startX: number; startY: number; pan: boolean }) | undefined;
  viewport.onpointerdown = event => {
    if (event.button !== 0) return;
    drag = { ...camera, startX: event.clientX, startY: event.clientY, pan: event.shiftKey };
    viewport.setPointerCapture(event.pointerId);
  };
  viewport.onpointermove = event => {
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (drag.pan) Object.assign(camera, { x: drag.x + dx, y: drag.y + dy });
    else Object.assign(camera, { pitch: Math.max(-70, Math.min(70, drag.pitch - dy / 2)), rotation: drag.rotation + dx / 2 });
    update();
  };
  viewport.onlostpointercapture = () => { drag = undefined; };
  viewport.onkeydown = event => {
    const offsets: Record<string, [number, number]> = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] };
    const offset = offsets[event.key];
    if (!offset) return;
    event.preventDefault();
    event.stopPropagation();
    const [dx, dy] = offset;
    if (event.shiftKey) Object.assign(camera, { x: camera.x + dx, y: camera.y + dy });
    else Object.assign(camera, { pitch: Math.max(-70, Math.min(70, camera.pitch - dy)), rotation: camera.rotation + dx });
    update();
  };
  update();
}

export interface GraphLayout { zoom: number; left: number; top: number }

export function mountMachine(
  parent: HTMLElement, graph: ReturnType<typeof stateGraph>,
  preview: (state: string) => { scene: Scene; box: Rectangle },
  current: string, layout: GraphLayout, open: (state: string) => void, inspect: (binding: ResolvedEvent) => void,
) {
  const heading = append(parent, "header");
  heading.className = "page-machine-heading";
  append(heading, "h2", "状态机");
  append(heading, "span", `${graph.states.filter(item => item.id).length} 个状态 · ${graph.edges.length} 条转换`);
  const scroll = append(parent, "div");
  scroll.className = "page-machine-scroll";
  scroll.tabIndex = 0;
  scroll.setAttribute("aria-label", "状态机图");
  const diagram = append(scroll, "div");
  diagram.className = "page-machine-diagram";
  const columns = Math.min(graph.states.length, 3);
  const columnWidth = 307;
  const rowHeight = 440;
  const width = 180 + (columns - 1) * columnWidth + 64;
  const height = rowHeight * Math.ceil(graph.states.length / columns) + 45;
  Object.assign(diagram.style, { width: width + "px", height: height + "px", zoom: layout.zoom });
  const positions = new Map(graph.states.map((state, index) =>
    [state.id, { x: 32 + (index % columns) * columnWidth, y: 34 + Math.floor(index / columns) * rowHeight }]));
  const svg = parent.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  diagram.append(svg);
  for (const [index, { from, to, binding }] of graph.edges.entries()) {
    const start = positions.get(from)!;
    const end = positions.get(to)!;
    const direction = Math.sign(end.x - start.x) || 1;
    const yOffset = direction > 0 ? 152 : 251;
    const startX = start.x + (direction > 0 ? 180 : 0);
    const endX = end.x + (direction > 0 ? 0 : 180);
    const startY = start.y + yOffset;
    const endY = end.y + yOffset + (from === to ? 44 : 0);
    const path = parent.ownerDocument.createElementNS(svg.namespaceURI, "path");
    const turn = from === to ? startX + 48 : (startX + endX) / 2;
    const targetX = from === to ? startX : endX;
    const arrow = (from === to ? -1 : direction) * 6;
    path.setAttribute("d", `M ${startX} ${startY} C ${turn} ${startY} ${turn} ${endY} ${targetX} ${endY} m ${-arrow} -5 l ${arrow} 5 l ${-arrow} 5`);
    svg.append(path);
    if (from === to || (start.y === end.y && Math.abs(start.x - end.x) === columnWidth)) {
      const label = action(diagram, binding.type + " → " + binding.name, () => inspect(binding));
      label.className = "page-machine-edge";
      Object.assign(label.style, { left: turn + "px", top: startY - 26 - (index % 2) * 2 + "px" });
    }
  }
  for (const { id, name } of graph.states) {
    const { x, y } = positions.get(id)!;
    const node = action(diagram, "", () => open(id));
    node.className = "page-machine-node";
    node.setAttribute("aria-label", "俯瞰 · " + name);
    node.setAttribute("aria-pressed", String(id === current));
    Object.assign(node.style, { left: x + "px", top: y + "px" });
    const caption = append(node, "span", name);
    if (id === graph.initial && id) append(caption, "small", "初态");
    if (id) append(caption, "code", id);
    const { scene, box } = preview(id);
    sceneImage(node, scene, box);
    append(node, "span", "俯瞰 ↗");
    if (!graph.edges.some(edge => edge.from === id || edge.to === id) && graph.states.length > 1)
      append(node, "small", "无局部转换").className = "page-machine-no-transition";
  }
  scroll.onscroll = () => { layout.left = scroll.scrollLeft; layout.top = scroll.scrollTop; };
  parent.ownerDocument.defaultView!.requestAnimationFrame(() => scroll.scrollTo(layout.left, layout.top));
  let pan: { x: number; y: number } | undefined;
  scroll.onpointerdown = event => {
    if (event.button !== 0 || (event.target as Element).closest("button")) return;
    pan = { x: event.clientX + scroll.scrollLeft, y: event.clientY + scroll.scrollTop };
    scroll.setPointerCapture(event.pointerId);
  };
  scroll.onpointermove = event => { if (pan) scroll.scrollTo(pan.x - event.clientX, pan.y - event.clientY); };
  scroll.onlostpointercapture = () => { pan = undefined; };
  const tools = append(parent, "footer");
  tools.className = "page-machine-zoom";
  for (const [label, factor] of [["缩小状态机", 0.8], ["放大状态机", 1.25]] as const) {
    const button = action(tools, factor < 1 ? "−" : "＋", () => {
      layout.zoom = Math.max(0.5, Math.min(2.5, layout.zoom * factor));
      diagram.style.zoom = String(layout.zoom);
    });
    button.setAttribute("aria-label", label);
  }
}
