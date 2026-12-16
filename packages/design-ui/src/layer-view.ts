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

const defaultOrbit = { tilt: 0, rotation: 0 };

export function mountFdLayerView(
  root: HTMLElement,
  initialLayers: readonly FdLayer[],
  onChange: (state: FdViewState) => void,
  onEdit: (layers: readonly FdLayer[]) => void,
  referencesByLayer: ReadonlyMap<string, readonly FdLayerReference[]>,
  controls: { views: HTMLElement; layer: HTMLElement; childRegion: HTMLButtonElement; workspace: HTMLElement; canvas: HTMLElement },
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

  const modes = document.createElement("div");
  modes.className = "fd-view-modes";
  modes.setAttribute("role", "group");
  modes.setAttribute("aria-label", "视角");
  const stackMode = button("分层", () => onChange({ ...state, mode: "stack" }));
  const topMode = button("合成", () => onChange({ ...state, mode: "top" }));
  const resetOrbit = button("↺", () => setOrbit(defaultOrbit));
  resetOrbit.title = "重置视角";
  resetOrbit.setAttribute("aria-label", "重置视角");
  resetOrbit.className = "fd-orbit-reset";
  controls.canvas.append(resetOrbit);
  modes.append(topMode, stackMode);
  controls.views.append(modes);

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
  const back = button("", () => returnToOverview(true));
  back.className = "fd-layer-return";
  const open = button("打开图层", () => openLayer(state.layerId));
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
  actions.append(rename, up, down, remove);
  layerMenu.append(trigger, actions);
  management.append(back, renameForm, open, controls.childRegion, layerMenu, confirmation);
  controls.layer.append(layerHeader, layerList, management);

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
        const referenceTarget = button("", () => onChange({ mode: "stack", layerId: id }));
        referenceTarget.className = "fd-layer-target fd-layer-reference-target";
        referenceTarget.dataset.elementIndex = String(elementIndex);
        referenceTarget.setAttribute("aria-label", `打开 Region ${label}`);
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
  let orbit = defaultOrbit;
  let gesture: { pointerId: number; x: number; y: number; start: typeof orbit } | undefined;
  let didDrag = false;
  let tilesScroll = 0;

  function setOrbit({ tilt, rotation }: typeof orbit) {
    const offset = rotation - defaultOrbit.rotation;
    orbit = {
      tilt: Math.max(0, Math.min(85, tilt)),
      rotation: defaultOrbit.rotation + ((offset + 180) % 360 + 360) % 360 - 180,
    };
    stage.style.setProperty("--fd-orbit-tilt", `${orbit.tilt}deg`);
    stage.style.setProperty("--fd-orbit-rotation", `${orbit.rotation}deg`);
  }

  function endOrbit() {
    if (!gesture) return;
    const { pointerId } = gesture;
    gesture = undefined;
    stage.classList.remove("is-orbiting");
    if (stage.hasPointerCapture(pointerId)) stage.releasePointerCapture(pointerId);
  }

  function update(next: FdViewState) {
    const previous = state;
    if (previous.mode === "tiles" && next.mode !== "tiles") tilesScroll = scene.scrollTop;
    if (next.mode !== state.mode) stage.dataset.previousMode = state.mode;
    if (next.mode !== "stack") endOrbit();
    state = next;
    overviewMode = state.mode === "detail" ? state.overviewMode ?? overviewMode : state.mode;
    const detail = state.mode === "detail";
    const index = layers.findIndex(layer => layer.id === state.layerId);
    const selected = layers[index];
    stage.dataset.mode = state.mode;
    const overviewLabel = { stack: "分层", top: "合成", tiles: "平铺" }[overviewMode];
    backdrop.hidden = !detail;
    backdrop.setAttribute("aria-label", `返回${overviewLabel}视角`);
    back.textContent = `‹ 返回${overviewLabel}`;
    back.hidden = !detail;
    stackMode.setAttribute("aria-pressed", String(overviewMode === "stack"));
    topMode.setAttribute("aria-pressed", String(overviewMode === "top"));
    resetOrbit.hidden = state.mode !== "stack";
    add.hidden = detail;
    open.hidden = detail;
    controls.childRegion.hidden = !detail;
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
      layerButtons.get(id)?.remove();
      layerButtons.delete(id);
    }

    layers.forEach((layer, index) => {
      let row = layerButtons.get(layer.id);
      if (!row) {
        row = button("", () => onChange({ ...state, layerId: layer.id }));
        row.className = "fd-layer-row";
        const label = document.createElement("span");
        row.append(label);
        layerButtons.set(layer.id, row);
      }
      row.firstElementChild!.textContent = layer.portal ? "浮层 · " + layer.name : layer.name;
      row.title = layer.name;
      if (layerList.children[index] !== row) layerList.insertBefore(row, layerList.children[index] ?? null);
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
      if (scene.children[index] !== slot) scene.insertBefore(slot, scene.children[index] ?? null);
    });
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
    if (restoreFocus) entries.get(state.layerId)?.target.focus({ preventScroll: true });
  }

  function openLayer(id: string) {
    onChange({ mode: "detail", layerId: id, overviewMode });
    back.focus({ preventScroll: true });
  }

  stage.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    didDrag = false;
    if (state.mode !== "stack" || resetOrbit.contains(event.target as Node)) return;
    gesture = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, start: orbit };
  });
  stage.addEventListener("pointermove", event => {
    if (event.pointerId !== gesture?.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!didDrag) {
      if (Math.hypot(dx, dy) < 5) return;
      stage.setPointerCapture(event.pointerId);
      stage.classList.add("is-orbiting");
      didDrag = true;
    }
    setOrbit({ tilt: gesture.start.tilt + dy * 0.35, rotation: gesture.start.rotation + dx * 0.45 });
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    stage.addEventListener(type, event => {
      if (event.pointerId === gesture?.pointerId && (type !== "lostpointercapture" || event.target === stage)) endOrbit();
    });
  }
  stage.addEventListener("pointerleave", event => {
    if (!didDrag && event.pointerId === gesture?.pointerId) endOrbit();
  });
  for (const type of ["click", "dblclick"] as const) {
    stage.addEventListener(type, event => {
      if (!didDrag || !event.detail) return;
      event.preventDefault();
      event.stopPropagation();
    }, true);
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
    if (state.mode === "stack" &&
        (event.target === resetOrbit || (event.target as HTMLElement).classList.contains("fd-layer-target"))) {
      const horizontal = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      const vertical = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      if (horizontal || vertical) {
        event.preventDefault();
        setOrbit({ tilt: orbit.tilt + vertical * 8, rotation: orbit.rotation + horizontal * 12 });
        return;
      }
    }
    if (event.key !== "Escape" || state.mode !== "detail") return;
    event.preventDefault();
    event.stopPropagation();
    returnToOverview(true);
  }, { signal: listeners.signal });

  stage.append(backdrop, scene);
  root.replaceChildren(stage);
  setOrbit(defaultOrbit);
  syncLayers();

  return {
    update,
    viewport() {
      return { orbit, tilesScroll: state.mode === "tiles" ? scene.scrollTop : tilesScroll };
    },
    restoreViewport(view: { orbit: typeof orbit; tilesScroll: number }) {
      setOrbit(view.orbit);
      tilesScroll = view.tilesScroll;
      if (state.mode === "tiles") scene.scrollTop = tilesScroll;
    },
    focusLayer,
    destroy() {
      endOrbit();
      listeners.abort();
      stage.remove();
    },
  };
}

export { mountFdReferences, type FdDefinition, type FdReference } from "./references.js";
