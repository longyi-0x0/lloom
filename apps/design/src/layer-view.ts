import { mountOrbit, type OrbitAngles } from "@lonyi/lloom-ui/orbit";
import type { Rectangle } from "@lonyi/lloom-core";

export interface FdLayer {
  portal?: Rectangle;
  id: string;
  name: string;
}

export interface FdViewState {
  mode: "stack" | "top" | "tiles" | "detail";
  layerId: string;
  overviewMode?: Exclude<FdViewState["mode"], "detail">;
}

export interface FdLayerReference {
  elementIndex: number;
  label: string;
  box: readonly [left: number, top: number, width: number, height: number];
}

export function mountFdLayerView(
  root: HTMLElement,
  initialLayers: readonly FdLayer[],
  onChange: (state: FdViewState) => void,
  onEdit: (layers: readonly FdLayer[]) => void,
  referencesByLayer: ReadonlyMap<string, readonly FdLayerReference[]>,
  controls: {
    layer: HTMLElement; childRegion: HTMLButtonElement; workspace: HTMLElement; canvas: HTMLElement; allLayers: readonly FdLayer[];
    mountObjects(container: HTMLElement, id: string, select: () => void): void;
    expanded: Set<string>; clearSelection(): void; },
) {
  const document = root.ownerDocument;
  const stage = document.createElement("div");
  stage.className = "fd-layer-view";

  function button(label: string, action: (event: MouseEvent) => void) {
    const element = document.createElement("button");
    element.type = "button";
    element.textContent = label;
    element.addEventListener("click", action);
    return element;
  }

  const backdrop = button("", () => returnToOverview(document.activeElement === backdrop));
  backdrop.className = "fd-layer-backdrop";

  const scene = document.createElement("div");
  scene.className = "fd-layer-scene";

  const toggle = button("", () => onChange({ ...state, mode: state.mode === "stack" ? "top" : "stack" }));
  toggle.className = "fd-view-toggle";
  const resetOrbit = button("重置视角", () => orbit.reset());
  resetOrbit.title = "重置视角";
  resetOrbit.setAttribute("aria-label", "重置视角");
  resetOrbit.className = "fd-orbit-reset";
  controls.canvas.prepend(resetOrbit);
  controls.canvas.prepend(toggle);

  const layerHeader = document.createElement("div");
  layerHeader.className = "fd-layer-heading";
  const heading = document.createElement("h2");
  heading.textContent = "图层";
  layerHeader.append(heading);
  const layerList = document.createElement("div");
  layerList.className = "fd-layer-list";
  const layerButtons = new Map<string, HTMLButtonElement>();
  const management = document.createElement("div");
  management.className = "fd-layer-controls";
  management.setAttribute("role", "group");
  management.setAttribute("aria-label", "图层管理");
  function focusLayer() { layerButtons.get(state.layerId)?.focus({ preventScroll: true }); }
  const renameForm = document.createElement("form");
  renameForm.className = "fd-layer-rename";
  renameForm.hidden = true;
  const name = document.createElement("input");
  name.type = "text";
  name.required = true;
  name.setAttribute("aria-label", "图层名称");
  const saveName = document.createElement("button");
  saveName.type = "submit";
  saveName.textContent = "确认";
  const rename = button("重命名", () => {
    closeActions();
    renameForm.hidden = false;
    name.focus();
    name.select();
  });
  renameForm.append(name, saveName);
  function closeRename() {
    renameForm.hidden = true;
  }
  renameForm.addEventListener("submit", event => {
    event.preventDefault();
    const value = name.value.trim();
    if (!value) {
      name.value = layers.find(layer => layer.id === state.layerId)?.name ?? "";
      name.select();
      return;
    }
    closeRename();
    editLayer(state.layerId, layer => value === layer.name ? layer : { ...layer, name: value });
    focusLayer();
  });

  let serial = 0;
  const add = button("＋", () => {
    let id: string;
    do { id = `layer-${++serial}`; } while (layers.some(layer => layer.id === id));
    const layer = { id, name: `新图层 ${serial}` };
    edit([layer, ...layers]);
    openLayer(id);
  });
  add.className = "fd-layer-add";
  add.setAttribute("aria-label", "新增图层");
  add.title = "新增图层";
  layerHeader.append(add);

  function move(offset: number) {
    const from = layers.findIndex(layer => layer.id === state.layerId);
    const to = from + offset;
    if (!layers[to]) return;
    const next = [...layers];
    [next[from], next[to]] = [next[to], next[from]];
    edit(next);
  }

  const up = button("上移", () => { closeActions(); move(-1); });
  const down = button("下移", () => { closeActions(); move(1); });
  const layerMenu = document.createElement("details");
  layerMenu.className = "lloom-menu";
  const trigger = document.createElement("summary");
  trigger.textContent = "···";
  trigger.setAttribute("aria-label", "图层操作");
  function closeActions() {
    layerMenu.open = false;
    trigger.focus();
  }
  const actions = document.createElement("div");
  actions.className = "lloom-menu-panel";
  const confirmation = document.createElement("div");
  confirmation.className = "fd-layer-confirm";
  confirmation.hidden = true;
  const deleteLabel = document.createElement("span");
  const remove = button("删除", () => {
    const layer = layers.find(item => item.id === state.layerId);
    if (layers.length < 2 || !layer) return;
    deleteLabel.textContent = `删除「${layer.name}」？`;
    layerMenu.hidden = true;
    layerMenu.open = false;
    confirmation.hidden = false;
    cancelDelete.focus();
  });
  const cancelDelete = button("取消", () => {
    layerMenu.hidden = false;
    confirmation.hidden = true;
    trigger.focus();
  });
  const confirmDelete = button("确认删除", () => {
    const index = layers.findIndex(layer => layer.id === state.layerId);
    if (layers.length < 2 || index < 0) return;
    const next = layers.filter((_, layerIndex) => layerIndex !== index);
    edit(next);
    onChange({ mode: state.mode, layerId: next[Math.min(index, next.length - 1)].id });
    layerMenu.hidden = false;
    confirmation.hidden = true;
    focusLayer();
  });
  remove.className = confirmDelete.className = "fd-layer-delete";
  confirmation.append(deleteLabel, cancelDelete, confirmDelete);
  const editSelected = button("编辑图层", () => {
    closeActions();
    openLayer(state.layerId);
  });
  actions.append(editSelected, controls.childRegion, rename, up, down, remove);
  layerMenu.append(trigger, actions);
  layerHeader.insertBefore(layerMenu, add);
  management.append(renameForm, confirmation);
  controls.layer.append(layerHeader, management, layerList);

  function createEntry(id: string) {
    const slot = document.createElement("div");
    slot.className = "fd-layer-slot";

    const plane = document.createElement("div");
    plane.className = "fd-layer-plane";
    plane.setAttribute("role", "group");

    const surface = document.createElement("div");
    surface.className = "fd-layer-surface";

    const target = button("", event => {
      if (state.mode === "top" && event.detail) return;
      openLayer(id);
    });
    target.className = "fd-layer-target";
    target.addEventListener("dblclick", () => {
      if (state.mode === "top") openLayer(id);
    });

    const caption = document.createElement("span");
    caption.className = "fd-layer-caption";
    caption.setAttribute("aria-hidden", "true");
    plane.append(surface, target);
    slot.append(plane, caption);

    const references = referencesByLayer?.get(id);
    if (references?.length) {
      const overlay = document.createElement("div");
      overlay.className = "fd-layer-references";
      plane.append(overlay);

      const details = document.createElement("details");
      details.className = "fd-layer-reference-list";
      const summary = document.createElement("summary");
      summary.textContent = `${references.length} 处引用`;
      const list = document.createElement("ul");
      details.append(summary, list);
      slot.append(details);

      let selected: { card: HTMLElement; control: HTMLButtonElement } | undefined;
      for (const { elementIndex, label, box: [left, top, width, height] } of references) {
        const card = document.createElement("div");
        card.className = "fd-layer-reference";
        card.style.left = `${left}%`;
        card.style.top = `${top}%`;
        card.style.width = `${width}%`;
        card.style.height = `${height}%`;
        const tag = document.createElement("span");
        tag.textContent = `↳ ${label}`;
        const referenceTarget = button("", () => openLayer(id));
        referenceTarget.className = "fd-layer-target fd-layer-reference-target";
        referenceTarget.dataset.elementIndex = String(elementIndex);
        referenceTarget.setAttribute("aria-label", `编辑图层中的 ${label}`);
        referenceTarget.title = label;
        card.append(tag, referenceTarget);
        overlay.append(card);

        const item = document.createElement("li");
        const control = button(`↳ ${label}`, () => {
          const next = selected?.control === control ? undefined : { card, control };
          selected?.card.classList.remove("is-located");
          selected?.control.setAttribute("aria-pressed", "false");
          selected = next;
          if (next) {
            card.classList.add("is-located");
            control.setAttribute("aria-pressed", "true");
            onChange({ mode: "tiles", layerId: id });
          }
        });
        control.setAttribute("aria-pressed", "false");
        item.append(control);
        list.append(item);
      }
    }
    return { slot, plane, caption, target };
  }

  let layers = initialLayers;
  let state: FdViewState = { mode: "top", layerId: layers[0]?.id ?? "" };
  let overviewMode: Exclude<FdViewState["mode"], "detail"> = "top";
  const entries = new Map<string, ReturnType<typeof createEntry>>();
  let tilesScroll = 0;
  const orbit = mountOrbit(stage, {
    active: () => state.mode === "stack",
    tiltProperty: "--fd-orbit-tilt",
    rotationProperty: "--fd-orbit-rotation",
  });

  function update(next: FdViewState) {
    const previous = state;
    if (previous.mode === "tiles" && next.mode !== "tiles") tilesScroll = scene.scrollTop;
    if (next.mode !== state.mode) stage.dataset.previousMode = state.mode;
    if (next.mode !== "stack") orbit.stop();
    state = next;
    overviewMode = state.mode === "detail" ? state.overviewMode ?? overviewMode : state.mode;
    const detail = state.mode === "detail";
    const index = layers.findIndex(layer => layer.id === state.layerId);
    const selected = layers[index];
    stage.dataset.mode = state.mode;
    const overviewLabel = { stack: "分层", top: "合成", tiles: "平铺" }[overviewMode];
    backdrop.hidden = !detail;
    backdrop.setAttribute("aria-label", `返回${overviewLabel}视角`);
    trigger.title = selected ? `图层操作 · ${selected.name}` : "图层操作";
    toggle.hidden = detail;
    toggle.textContent = state.mode === "stack" ? "合成" : "分层";
    toggle.title = "切换到" + toggle.textContent;
    resetOrbit.hidden = state.mode !== "stack";
    add.hidden = detail;
    editSelected.disabled = controls.childRegion.disabled = !selected;
    if (previous.mode !== state.mode || previous.layerId !== state.layerId) {
      closeRename();
      layerMenu.open = false;
      layerMenu.hidden = false;
      confirmation.hidden = true;
    }
    name.value = selected?.name ?? "";
    up.disabled = index < 1;
    down.disabled = index < 0 || index === layers.length - 1;
    remove.disabled = layers.length < 2;
    for (const [id, { slot, target }] of entries) {
      const current = id === state.layerId;
      const extracted = detail && current;
      layerButtons.get(id)?.setAttribute("aria-pressed", String(current));
      slot.classList.toggle("is-extracted", extracted);
      slot.classList.toggle("is-current", !detail && current);
      slot.setAttribute("aria-hidden", String(detail && !extracted));
      target.hidden = detail || (state.mode === "top" && !current);
    }
    if (state.mode === "tiles" && previous.mode !== "tiles") scene.scrollTop = tilesScroll;
  }

  function syncLayers() {
    const referenceDepth = Math.min(0.13, 0.45 / Math.max(1, layers.length - 1));
    stage.dataset.twoLayers = String(layers.length === 2);
    stage.style.setProperty("--fd-reference-depth", String(referenceDepth));
    stage.style.setProperty("--fd-stack-depth", String((layers.length > 1 ? 1 : 0) + referenceDepth));
    const ids = new Set(layers.map(layer => layer.id));
    for (const [id, entry] of entries) {
      if (ids.has(id)) continue;
      entry.slot.remove();
      entries.delete(id);
      layerButtons.get(id)?.parentElement?.remove();
      controls.expanded.delete(id);
      layerButtons.delete(id);
    }

    layers.forEach((layer, index) => {
      let row = layerButtons.get(layer.id);
      if (!row) {
        const group = document.createElement("div");
        const objects = document.createElement("div");
        objects.className = "fd-layer-objects";
        const select = () => onChange({ ...state, layerId: layer.id });
        const toggle = (expanded: boolean) => {
          objects.hidden = !expanded;
          row!.setAttribute("aria-expanded", String(expanded));
          if (expanded && !objects.childElementCount) controls.mountObjects(objects, layer.id, select);
        };
        row = button("", () => {
          const opening = objects.hidden;
          if (opening) controls.expanded.add(layer.id);
          else controls.expanded.delete(layer.id);
          toggle(opening);
          controls.clearSelection();
          select();
        });
        group.append(row, objects);
        toggle(controls.expanded.has(layer.id));
        row.className = "fd-layer-row";
        const label = document.createElement("span");
        row.append(label);
        layerButtons.set(layer.id, row);
      }
      row.firstElementChild!.textContent = layer.portal ? "浮层 · " + layer.name : layer.name;
      row.title = layer.name;
      if (layerList.children[index] !== row.parentElement) layerList.insertBefore(row.parentElement!, layerList.children[index] ?? null);
      let entry = entries.get(layer.id);
      if (!entry) {
        entry = createEntry(layer.id);
        entries.set(layer.id, entry);
      }
      const { slot, plane, caption, target } = entry;
      const depth = layers.length > 1 ? 0.5 - index / (layers.length - 1) : 0;
      slot.style.setProperty("--fd-depth", String(depth));
      plane.setAttribute("aria-label", `${layer.name}画布`);
      caption.textContent = layer.name;
      target.setAttribute("aria-label", `打开图层 ${layer.name}`);
      target.dataset.layerName = layer.name;
      target.title = `编辑图层 · ${layer.name}`;
      if (scene.children[index] !== slot) scene.insertBefore(slot, scene.children[index] ?? null);
    });
    layerList.querySelectorAll('[data-included="false"]').forEach(row => row.remove());
    for (const layer of controls.allLayers) {
      if (ids.has(layer.id) || initialLayers.some(item => item.id === layer.id)) continue;
      const row = button("", () => {});
      row.className = "fd-layer-row";
      row.disabled = true;
      row.dataset.included = "false";
      row.setAttribute("aria-label", `${layer.name}（未包含在当前状态）`);
      const label = document.createElement("span");
      label.textContent = layer.name;
      const visibility = document.createElement("span");
      visibility.className = "fd-layer-visibility";
      visibility.textContent = "隐藏";
      row.append(label, visibility);
      const position = controls.allLayers.indexOf(layer);
      layerList.insertBefore(row, layerList.children[position] ?? null);
    }
    update(state);
  }

  function edit(next: readonly FdLayer[]) {
    layers = next;
    syncLayers();
    onEdit(layers);
  }

  function editLayer(id: string, apply: (layer: FdLayer) => FdLayer) {
    const next = layers.map(layer => layer.id === id ? apply(layer) : layer);
    if (next.some((layer, index) => layer !== layers[index])) edit(next);
  }

  function returnToOverview(restoreFocus: boolean) {
    onChange({ ...state, mode: overviewMode });
    if (restoreFocus) focusLayer();
  }

  function openLayer(id: string) {
    if (state.mode === "detail") return;
    onChange({ mode: "detail", layerId: id, overviewMode: "stack" });
  }

  const listeners = new AbortController();
  const { workspace } = controls;
  workspace.addEventListener("pointerdown", event => {
    if (!layerMenu.contains(event.target as Node)) layerMenu.open = false;
  }, { signal: listeners.signal });
  workspace.addEventListener("keydown", event => {
    if (event.defaultPrevented || (event.target as HTMLElement).closest("dialog")) return;
    if (event.key === "Escape" && !renameForm.hidden) {
      closeRename();
      focusLayer();
      event.preventDefault();
      return;
    }
    if (event.key === "Escape" && !confirmation.hidden) {
      cancelDelete.click();
      event.preventDefault();
      return;
    }
    if (event.key === "Escape" && layerMenu.open) {
      closeActions();
      event.preventDefault();
      return;
    }
    if ((event.target === resetOrbit || (event.target as HTMLElement).classList.contains("fd-layer-target")) &&
        orbit.handleKey(event, -1)) return;
    if (event.key !== "Escape" || state.mode !== "detail") return;
    event.preventDefault();
    event.stopPropagation();
    returnToOverview(true);
  }, { signal: listeners.signal });

  stage.append(backdrop, scene);
  root.replaceChildren(stage);
  syncLayers();

  return {
    update,
    viewport() {
      return { orbit: orbit.angles, tilesScroll: state.mode === "tiles" ? scene.scrollTop : tilesScroll };
    },
    restoreViewport(view: { orbit: OrbitAngles; tilesScroll: number }) {
      orbit.set(view.orbit);
      tilesScroll = view.tilesScroll;
      if (state.mode === "tiles") scene.scrollTop = tilesScroll;
    },
    focusLayer,
    destroy() {
      orbit.destroy();
      listeners.abort();
      stage.remove();
    },
  };
}

export { mountFdReferences, type FdDefinition, type FdReference } from "./references.js";
