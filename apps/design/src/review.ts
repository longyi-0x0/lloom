import { isInstance } from "@lonyi/lloom-core";
import type { Document, Element, Layer } from "@lonyi/lloom-core";
import { visibleLayers } from "@lonyi/lloom-editor";
import { stackedMarkup } from "@lonyi/lloom-renderer-svg";
import { createSvgImage } from "@lonyi/lloom-ui/stage";

export function append<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, label?: string) {
  const element = parent.ownerDocument.createElement(tag);
  if (label !== undefined) element.textContent = label;
  parent.append(element);
  return element;
}

export function action(parent: HTMLElement, label: string, activate: (event: MouseEvent) => void) {
  const button = append(parent, "button", label);
  button.type = "button";
  button.onclick = activate;
  return button;
}

export function reviewStates(document: Document) {
  return document.states.length ? document.states : [{ id: "", name: "全部图层" }];
}

export function reviewArtwork(parent: HTMLElement, document: Document, stateId: string) {
  const svg = stackedMarkup(document, visibleLayers(document, stateId), "review", { viewport: "design" });
  const image = createSvgImage(parent.ownerDocument, svg);
  image.alt = "";
  parent.append(image);
  return image;
}

export function mountLayerInspection(
  parent: HTMLElement, document: Document, stateId: string, expanded: Set<string>,
  selected?: string, select?: (layer: Layer) => void,
) {
  const included = new Set(visibleLayers(document, stateId).map(layer => layer.id));
  const heading = append(parent, "header");
  heading.className = "review-layer-heading";
  append(heading, "h2", "图层");
  append(heading, "span", `${included.size} / ${document.layers.length}`);
  const list = append(parent, "div");
  list.className = "review-layer-list";
  function mountObjects(parent: HTMLElement, items: Element[]) {
    const tree = append(parent, "ul");
    for (const item of [...items].reverse()) {
      const row = append(tree, "li");
      const icon = append(row, "span", item.type === "text" ? "T" : isInstance(item) ? "◇" : "□");
      icon.setAttribute("aria-hidden", "true");
      append(row, "span", item.id ?? item.type);
      if (item.elements?.length) mountObjects(row, item.elements);
    }
    return tree;
  }
  for (const layer of [...document.layers].reverse()) {
    const row = append(list, "div");
    const active = included.has(layer.id);
    const button = action(row, layer.name, () => {
      if (expanded.has(layer.id)) expanded.delete(layer.id);
      else expanded.add(layer.id);
      update();
      select?.(layer);
    });
    button.className = "review-layer-row";
    button.disabled = !active;
    button.dataset.layerId = layer.id;
    if (selected === layer.id) button.dataset.selected = "";
    const objects = mountObjects(row, layer.elements);
    function update() {
      const open = active && expanded.has(layer.id);
      button.setAttribute("aria-expanded", String(open));
      objects.hidden = !open;
    }
    if (!active) {
      append(button, "small", "未包含");
      button.setAttribute("aria-label", `${layer.name}（未包含在当前状态）`);
    }
    update();
  }
}

export function mountStateStrip(
  parent: HTMLElement, document: Document, states: ReturnType<typeof reviewStates>, current: string,
  select: (id: string, focus: boolean) => void,
  thumbnail: (button: HTMLButtonElement, id: string) => void = (button, id) => reviewArtwork(button, document, id),
) {
  const strip = append(parent, "nav");
  strip.className = "review-strip";
  strip.setAttribute("aria-label", "状态缩略图");
  const next = (offset: number) => {
    const index = states.findIndex(state => state.id === current);
    select(states[(index + offset + states.length) % states.length].id, true);
  };
  const arrow = (name: string, symbol: string, offset: number) => {
    const button = action(strip, symbol, () => next(offset));
    button.setAttribute("aria-label", name);
  };
  if (states.length > 1) arrow("上一个状态", "‹", -1);
  for (const { id, name } of states) {
    const button = action(strip, "", () => select(id, true));
    button.dataset.thumbnail = id;
    button.setAttribute("aria-pressed", String(id === current));
    thumbnail(button, id);
    append(button, "span", name);
  }
  if (states.length > 1) arrow("下一个状态", "›", 1);
  return next;
}

export function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}
