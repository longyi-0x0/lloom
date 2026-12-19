import { bounds, layoutRegion, locate, part, resolveStateId, resolveStateLayers,
  type Document, type Layer, type Rectangle } from "@lonyi/lloom-core";
import { compileScene, defaultLayers } from "./index.js";

export interface ScenePlanOptions {
  target?: string;
  state?: string;
  layers?: string[];
  width?: number;
  height?: number;
  viewport?: "visible" | "design";
  area?: Rectangle;
}

function resolveIds(layers: Layer[], ids: string[], label: string) {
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

export function selectScene(doc: Document, args: ScenePlanOptions & { states?: string[] }, {
  regionId, stateId,
}: { regionId?: string; stateId?: string } = {}) {
  const { target, states, viewport } = args;
  if (viewport !== undefined && viewport !== "design" && viewport !== "visible")
    throw new Error("viewport 需要 visible 或 design");
  const path = target ?? part(regionId || doc.id);
  let { r, l, e } = locate(doc, path);
  if (args.width !== undefined || args.height !== undefined) {
    const resized = layoutRegion(r, args.width ?? r.width, args.height ?? r.height);
    ({ r, l, e } = locate({ ...resized, regions: [resized] }, path));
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
  return { r, l, e, region, layers, state: l || args.layers || states ? undefined : resolveStateId(r, state) };
}

export function frameScene({ l, e, region, layers, state }: ReturnType<typeof selectScene>, args: ScenePlanOptions) {
  const elementBounds = e && bounds(e);
  const translated: Rectangle | undefined = elementBounds && l?.portal
    ? [elementBounds[0] + l.portal[0], elementBounds[1] + l.portal[1], elementBounds[2], elementBounds[3]]
    : elementBounds;
  const design: Rectangle = translated && translated[2] ? translated : [0, 0, region.width, region.height];
  // The preview frame grows around Portal declarations. Explicit crops stay fixed.
  const scene = compileScene(region, { layers, bounds: design });
  scene.state = state || null;
  return { scene, box: args.area ?? (args.viewport === "design" ? design : scene.bounds) };
}

export function planScene(doc: Document, args: ScenePlanOptions = {}) {
  return frameScene(selectScene(doc, args), args);
}
