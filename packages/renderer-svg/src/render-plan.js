import { frameScene, selectScene } from "@lonyi/lloom-scene";
import { address, bounds, resolveStateLayers } from "@lonyi/lloom-core";
import { NAMESPACE, escapeXml, renderScene, stackedFrames } from "./render.js";

const TILE_GAP = 24;
const TILE_CAPTION = 36;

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

function renderPlan(doc, args = {}, selection = {}) {
  const { area, labels, states, tiles, viewport } = args;
  const selected = selectScene(doc, args, selection);
  const { r, l, e, region, layers } = selected;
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
  const { scene, box } = frameScene(selected, args);
  const [x, y, width, height] = box;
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
  const markup = renderScene(scene, box, overlay);
  return { markup, width, height, legend, ...(scene.portals.length && { hasPortals: true }) };
}

export { renderPlan };
