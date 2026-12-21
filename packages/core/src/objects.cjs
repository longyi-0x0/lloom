const { resolveSlot, isInstance, walkElements, writeElement, writeRegion } = require("./document.cjs");
const { resolveStateLayers } = require("./state.cjs");

const { part, elementPart, address, findNamedElement } = require("./paths.cjs");
const { exceeds, layoutInstance, layoutRegion, sizeWarnings } = require("./coordinates.cjs");

function locate(doc, target) {
  const parts = target.split(".");
  if (parts.some((p) => !p)) throw new Error("请使用定义路径 Region.Layer.Element");
  if (parts[2]?.startsWith("@") && (parts.length !== 3 || !/^@(0|[1-9]\d*)$/.test(parts[2])))
    throw new Error("匿名元素需要从零开始的下标");
  const [rid, lid, ...ids] = parts.map(decodeURIComponent);
  const r = doc.regions.find((item) => item.id === rid);
  const l = r?.layers.find((item) => item.id === lid);
  const named = parts[2]?.startsWith("@") ? undefined : findNamedElement(l, ids);
  const e = parts[2]?.startsWith("@") ? l?.elements[Number(ids[0].slice(1))] : named?.element;
  if (e?.id && parts[2]?.startsWith("@")) throw new Error("命名元素请使用 " + address(r, l, e));
  if (!r || (lid && !l) || (ids.length && !e)) throw new Error("未知对象 " + target);
  const node = e || l || r;
  const list = named?.list ?? (e ? l.elements : l ? r.layers : doc.regions);
  const index = list.indexOf(node);
  const path = ids.length > 1 ? [rid, lid, ...ids].map(part).join(".") : address(r, l, e, index);
  return { r, l, e, node, list, index, path };
}

function bounds(e) {
  if (!e.coords?.length) return;
  const [x, y, w, h] = e.coords;
  if (e.type === "circle") return [x - w, y - w, 2 * w, 2 * w];
  if (e.type === "text" && e.coords.length === 2) return [x, y, 0, 0]; // baseline anchor only
  return e.coords;
}

function intersects([x, y, w, h], [left, top, width, height]) {
  return x <= left + width && left <= x + w && y <= top + height && top <= y + h;
}

function geometryBounds(element) {
  if (element.type !== "group") return bounds(element);
  const [offsetX, offsetY] = element.coords;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const child of element.elements) {
    const box = geometryBounds(child);
    if (!box) continue;
    const [x, y, width, height] = box;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + width);
    bottom = Math.max(bottom, y + height);
  }
  if (left === Infinity) return;
  return [offsetX + left, offsetY + top, right - left, bottom - top];
}

// Read declaration sites once per definition, independent of active states and reuse.
function referenceMap(doc) {
  const definitions = doc.regions.map(({ id, width, height, layers }) => ({
    id, width, height, layers: layers.length,
  }));
  const references = [];
  for (const r of doc.regions) {
    for (const l of r.layers) {
      l.elements.forEach((e, i) => {
        if (!isInstance(e)) return;
        references.push({
          from: r.id, to: e.type, layer: l.id, instance: e.id ?? "@" + i,
          coords: e.coords, state: e.attrs.state, target: address(r, l, e, i),
        });
      });
    }
  }
  return { definitions, references };
}

function describe(r, l, e, i, target = address(r, l, e, i)) {
  if (e) return { target, type: e.type, coords: e.coords, characters: e.source?.length };
  if (l) return {
    target, name: l.name, elements: l.elements.length,
    ...(l.annotations && { annotations: l.annotations }),
    ...(l.portal && { type: "portal", coords: l.portal }),
  };
  return {
    target, ...(r.name && { name: r.name }), ...(r.description !== undefined && { description: r.description }),
    ...(r.annotations && { annotations: r.annotations }),
    size: [r.width, r.height], layers: r.layers.length, states: r.states.map((s) => s.id),
  };
}

function slotSummary(slots) {
  return Object.fromEntries(Object.entries(slots).map(([name, fill]) =>
    [name, fill?.elements ? { elements: fill.elements.length } : fill?.type ?? null]));
}

function inspect(doc, target) {
  const { r, l, e, index, path } = locate(doc, target);
  const { references } = referenceMap(doc);
  const sites = references.filter(site => site.to === r.id).map(site => site.target);
  return {
    ...describe(r, l, e, index, path),
    ...(!l && r.events && { events: r.events }),
    definitionReferences: sites.length,
    sites: sites.slice(0, 32),
    ...(e
      ? {
          ...(e.slot && { slot: true }), ...(e.fills && { fills: slotSummary(e.fills) }),
          attrs: e.attrs,
          content: e.content,
          bounds: bounds(e),
          ...(isInstance(e) && { definition: part(e.type), sharedBy: references.filter(site => site.to === e.type).length }),
        }
      : l
        ? { states: r.states.filter((s) => s.layers.includes(l.id)).map((s) => s.id) }
        : { ...(r.slots && { slots: slotSummary(r.slots) }), props: r.props, states: r.states, ...(r.minSize && { minSize: r.minSize }), ...(r.maxSize && { maxSize: r.maxSize }) }),
  };
}

function read(doc, { target, offset = 0 }) {
  const { r, l, e } = locate(doc, target);
  const source = e ? writeElement(e) : l ? writeRegion({ ...r, layers: [l], states: [], events: [] }) : writeRegion(r);
  let end = Math.min(offset + 4000, source.length);
  if (/[\uDC00-\uDFFF]/.test(source.charAt(end))) end--;
  return { target, source: source.slice(offset, end), nextOffset: end < source.length ? end : null };
}

function outline(doc, { target, depth = 1 }) {
  const rows = [];
  const expanded = new Map();
  function visit(r, remaining, via) {
    if (expanded.get(r) >= remaining) return;
    expanded.set(r, remaining);
    rows.push({ ...describe(r), via });
    if (!remaining) return;
    for (const l of r.layers) {
      rows.push(describe(r, l));
      l.elements.forEach((e, i) => {
        if (!isInstance(e) && !e.id && remaining < 2) return;
        const brief = describe(r, l, e, i);
        rows.push(brief);
        if (remaining > 1 && isInstance(e)) visit(locate(doc, part(e.type)).r, remaining - 1, brief.target);
      });
    }
  }
  if (target) visit(locate(doc, target).r, depth);
  else for (const r of doc.regions) visit(r, depth);
  return rows;
}

function query(doc, { target, type, name, area, state }) {
  const rows = [];
  const restrict = target && locate(doc, target);
  for (const r of restrict ? [restrict.r] : doc.regions) {
    if (state && !restrict && !r.states.some(s => s.id === state)) continue;
    const layers = resolveStateLayers(r, state) ?? r.layers;
    for (const l of layers) {
      if (restrict?.l && l !== restrict.l) continue;
      const elements = restrict?.e ? [restrict.e] : l.elements;
      elements.forEach((e, i) => {
        if (type && e.type !== type) return;
        if (name && ![e.id, e.type, e.content, l.name].some((s) => typeof s === "string" && s.includes(name)))
          return;
        if (area && (!bounds(e) || !intersects(bounds(e), area))) return;
        rows.push(describe(r, l, e, i, restrict?.e ? restrict.path : undefined));
      });
    }
  }
  return rows;
}

function check(doc, target, { width, height } = {}) {
  const problems = [];
  const byId = new Map(doc.regions.map((r) => [r.id, r]));
  const used = new Set();
  function mark(r) {
    if (used.has(r)) return;
    used.add(r);
    for (const fill of Object.values(r.slots ?? {})) if (fill) mark(byId.get(fill.type));
    for (const layer of r.layers)
      for (const item of walkElements(layer.elements, true))
        if (isInstance(item)) mark(byId.get(item.type));
  }
  mark(doc.regions[0]);
  const scoped = target || width !== undefined || height !== undefined;
  function checkFrame(r, path, layers, fills) {
    for (const warning of sizeWarnings(r)) problems.push({ target: path, warning });
    for (const layer of layers) {
      const w = layer.portal?.[2] ?? r.width, h = layer.portal?.[3] ?? r.height;
      const parent = path + "." + part(layer.id);
      layer.elements.forEach((item, index) => {
        const site = parent + "." + elementPart(item, index);
        const box = geometryBounds(item);
        if (box) {
          const [x, y, bw, bh] = box;
          if (exceeds(0, x, w) || exceeds(0, y, h) || exceeds(x + bw, w) || exceeds(y + bh, h))
            problems.push({ target: site, warning: "超出画布", box });
        }
        checkItem(item, site, r, fills);
      });
    }
  }
  function checkItem(item, site, r, fills) {
    if (item.elements) {
      item.elements.forEach((child, i) => checkItem(child, site + "." + elementPart(child, i), r, fills));
      return;
    }
    if (item.slot) item = resolveSlot(r, item, fills);
    if (!isInstance(item)) return;
    const child = item.inline ?? byId.get(item.type);
    const [, , w, h] = item.coords;
    if (item.scale && Math.abs((w * child.height) / (h * child.width) - 1) > 0.001)
      problems.push({ target: site, warning: "非等比缩放" });
    const instance = layoutInstance(child, item, site);
    // An unscoped check already visits each definition at its declared size.
    if (!scoped && instance === child && !item.fills) return;
    const layers = resolveStateLayers(instance, item.attrs.state) ?? instance.layers.filter(l => !l.portal);
    checkFrame(instance, site, layers, item.fills);
  }
  const roots = scoped ? [locate(doc, target || part(doc.id)).r] : doc.regions;
  for (const r of roots) {
    const path = part(r.id);
    for (const name of Object.keys(r.slots ?? {}))
      if (byId.has(name)) problems.push({ target: path, warning: "插槽遮蔽同名 Region " + name });
    if (!used.has(r)) problems.push({ target: path, warning: "入口未引用" });
    const frame = layoutRegion(r, width ?? r.width, height ?? r.height, path);
    checkFrame(frame, path, resolveStateLayers(frame) ?? frame.layers);
  }
  return problems;
}

module.exports = { referenceMap, address, part, locate, bounds, geometryBounds, inspect, read, outline, query, check };
