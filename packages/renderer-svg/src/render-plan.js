import { address, part, locate, bounds, layoutRegion, resolveStateLayers } from "@lonyi/lloom-core";
import { NAMESPACE, escapeXml, composeScene, stackedFrames, defaultLayers } from "./render.js";

const TILE_GAP = 24;
const TILE_CAPTION = 36;

function resolveIds(layers, ids, label) {
  if (!Array.isArray(ids)) throw new Error(`${label}需要 id 数组。`);
  if (ids.length === 0) throw new Error(`${label}至少需要一个图层 id。`);
  const seen = new Set();
  const byId = new Map(layers.map((layer) => [layer.id, layer]));
  return ids.map((id) => {
    if (typeof id !== "string" || !id.trim()) throw new Error(`${label}的 id 必须是非空字符串。`);
    if (seen.has(id)) throw new Error(`图层 id 重复：${id}`);
    seen.add(id);
    const layer = byId.get(id);
    if (!layer) throw new Error(`未知图层 id：${id}`);
    return layer;
  });
}

function tiledMarkup(region, panels, viewport, slots = panels.length, frameLayers) {
  const { bounds: box, markups } = stackedFrames(region, panels.map(panel => panel.layers), { viewport, frameLayers });
  const [, , LAYER_WIDTH, LAYER_HEIGHT] = box;
  const columns = Math.max(1, Math.ceil(Math.sqrt(slots)));
  const rows = Math.ceil(slots / columns);
  const tileHeight = LAYER_HEIGHT + TILE_CAPTION;
  const width = columns * LAYER_WIDTH + (columns - 1) * TILE_GAP;
  const height = rows * tileHeight + (rows - 1) * TILE_GAP;
  const tiles = panels
    .map((panel, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = column * (LAYER_WIDTH + TILE_GAP);
      const y = row * (tileHeight + TILE_GAP);
      const source = markups[index];
      return (
        `<g transform="translate(${x} ${y})">` +
        `<rect width="${LAYER_WIDTH}" height="${LAYER_HEIGHT}" fill="none" stroke="#c7d2df" stroke-width="2"/>` +
        source +
        `<text x="0" y="${LAYER_HEIGHT + 26}" fill="#243142" font-family="sans-serif" font-size="24">${escapeXml(panel.name)}</text>` +
        `</g>`
      );
    })
    .join("");
  return {
    markup: `<svg xmlns="${NAMESPACE}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${tiles}</svg>`,
    width,
    height,
  };
}

function renderPlan(doc, args = {}, { regionId, stateId } = {}) {
  const { target, area, labels, states, tiles, viewport } = args;
  if (viewport !== undefined && viewport !== "design" && viewport !== "visible")
    throw new Error("viewport 需要 visible 或 design");
  const path = target ?? part(regionId || doc.id);
  let { r, l, e } = locate(doc, path);
  if (args.width !== undefined || args.height !== undefined) {
    const resized = layoutRegion(r, args.width ?? r.width, args.height ?? r.height);
    ({ r, l, e } = locate({ regions: [resized] }, path));
  }
  const region = { ...r, regions: doc.regions };
  const current = !target && !args.layers && !states ? stateId : undefined;
  const state = args.state ?? current;
  if ([Boolean(l), !!args.layers, !!states, !!state].filter(Boolean).length > 1)
    throw new Error("请选择图层、状态或实例中的一种");
  const layers = l
    ? [e ? { ...l, elements: [e], connectionContext: l.elements } : l]
    : args.layers
      ? resolveIds(r.layers, args.layers, "渲染")
      : (resolveStateLayers(r, state) ?? defaultLayers(r));
  if (args.statePage && !states) throw new Error("状态分页需要选择对照状态");
  if (tiles || states) {
    if (area || labels || e || (states && tiles)) throw new Error("平铺或状态对照不支持裁剪、实例或编号");
    const panels = states
      ? states.map((id) => ({ name: id, layers: resolveStateLayers(r, id) }))
      : layers.map((layer) => ({ name: layer.name, layers: [layer] }));
    if (args.statePage) {
      const { offset, size } = args.statePage;
      if (!Number.isInteger(offset) || offset < 0 || offset >= panels.length ||
          !Number.isInteger(size) || size < 1 || size > 16) {
        throw new Error("状态分页范围无效，每页支持 1 至 16 项");
      }
      const page = panels.slice(offset, offset + size);
      const frameLayers = page.length === panels.length
        ? undefined
        : [...new Set(panels.flatMap(panel => panel.layers))];
      return tiledMarkup(region, page, viewport, Math.min(size, panels.length), frameLayers);
    }
    if (!panels.length || panels.length > 16) throw new Error("每次对照 1 至 16 项");
    return tiledMarkup(region, panels, viewport);
  }
  const elementBounds = e && bounds(e);
  const translated = elementBounds && l.portal
    ? [elementBounds[0] + l.portal[0], elementBounds[1] + l.portal[1], ...elementBounds.slice(2)]
    : elementBounds;
  const design = translated?.[2] ? translated : [0, 0, r.width, r.height];
  // The preview frame grows around Portal declarations. Explicit crops stay fixed.
  const scene = composeScene(region, layers, "fd", design);
  const box = area ?? (viewport === "design" ? design : scene.bounds);
  const [x, y, width, height] = box;
  const source = scene.hasPortals
    ? scene.body
    : `<svg xmlns="${NAMESPACE}" width="${r.width}" height="${r.height}" viewBox="0 0 ${r.width} ${r.height}" preserveAspectRatio="none">${scene.body}</svg>`;
  const legend = [];
  let overlay = "";
  if (labels) {
    const size = Math.max(width, height) / 48;
    for (const layer of layers)
      layer.elements.forEach((item, index) => {
        const rect = bounds(item);
        if (!rect || legend.length >= 60) return;
        const [a, b, w, h] = layer.portal
          ? [rect[0] + layer.portal[0], rect[1] + layer.portal[1], rect[2], rect[3]]
          : rect;
        if (a + w < x || b + h < y || a > x + width || b > y + height) return;
        const key = address(r, layer, item, e ? l.elements.indexOf(e) : index);
        const n = legend.push(key);
        const left = Math.max(a, x),
          top = Math.max(b, y);
        overlay +=
          `<rect x="${a}" y="${b}" width="${w}" height="${h}" fill="none" stroke="#c02662" stroke-width="${size / 10}"/>` +
          `<rect x="${left}" y="${top}" width="${2 * size}" height="${1.4 * size}" fill="#c02662"/>` +
          `<text x="${left + size}" y="${top + size}" font-size="${size}" fill="white" text-anchor="middle">${n}</text>`;
      });
  }
  const markup = `<svg xmlns="${NAMESPACE}" width="${width}" height="${height}" viewBox="${box.join(" ")}">${source}${overlay}</svg>`;
  return { markup, width, height, legend, ...(scene.hasPortals && { hasPortals: true }) };
}

export { renderPlan };
