import {
  geometryBounds, isInstance, resolveSlot, layoutInstance, layoutRegion, part, resolveStateId, resolveStateLayers,
  type Document, type Element, type Layer, type Rectangle, type Region, type Value,
} from "@lonyi/lloom-core";
import { primitive, type Primitive } from "./primitives.js";

interface Identity {
  id: string;
  source: string;
  bounds?: Rectangle;
}

interface Viewport {
  frame: Rectangle;
  clip: Rectangle;
}

export interface SceneLayer extends Identity {
  type: "layer";
  name: string;
  children: SceneNode[];
}

export interface Portal extends Identity, Viewport {
  type: "portal";
  ownerId: string;
  name: string;
  children: SceneNode[];
}

export type SceneNode = Identity & (
  | Primitive
  | { type: "group"; offset: [number, number]; children: SceneNode[] }
  | (Viewport & { type: "instance"; inline?: true; inlineOwner?: string; region: string; state: string | null; children: SceneLayer[] })
);

export interface Scene extends Viewport {
  id: string;
  state: string | null;
  bounds: Rectangle;
  children: SceneLayer[];
  portals: Portal[];
}

export interface SceneOptions {
  width?: number;
  height?: number;
  state?: string;
  /** Current state override keyed by the concrete scene instance ID. */
  instanceState?: (id: string) => string | undefined;
  layers?: (Layer & { connectionContext?: Element[] })[];
  /** Initial visible bounds for a partial selection. */
  bounds?: Rectangle;
}

export const defaultLayers = (region: Region) => region.layers.filter(layer => !layer.portal);

export function unionBounds([x, y, width, height]: Rectangle, [left, top, w, h]: Rectangle): Rectangle {
  const minX = Math.min(x, left), minY = Math.min(y, top);
  return [minX, minY, Math.max(x + width, left + w) - minX, Math.max(y + height, top + h) - minY];
}

type Transform = [x: number, y: number, sx: number, sy: number];

function frameAt([x, y, sx, sy]: Transform, left: number, top: number, scaleX = 1, scaleY = 1): Transform {
  return [x + left * sx, y + top * sy, sx * scaleX, sy * scaleY];
}

type PrimitiveNode = Identity & Primitive;
type PrimitiveCache = WeakMap<Element, { key: string; node: PrimitiveNode }>;

export function compileScene(document: Document, options: SceneOptions = {}): Scene {
  return buildScene(document, options);
}

/** Retains primitive nodes across edits that preserve the input Element identity. */
export function createSceneCompiler() {
  const cache: PrimitiveCache = new WeakMap();
  return (document: Document, options: SceneOptions = {}) => buildScene(document, options, cache);
}

function buildScene(document: Document, options: SceneOptions, cache?: PrimitiveCache): Scene {
  const { width, height, layers, state } = options;
  if (layers && (state || width !== undefined || height !== undefined))
    throw new Error("指定已布局图层时不能同时指定尺寸或状态");
  const root = width === undefined && height === undefined ? document :
    layoutRegion(document, width ?? document.width, height ?? document.height);
  const definitions = new Map(document.regions.map(r => [r.id, r]));
  const frame: Rectangle = [0, 0, root.width, root.height];
  const scene: Scene = {
    id: part(root.id), state: layers ? null : resolveStateId(root, state) ?? null, frame, clip: [...frame],
    bounds: [...(options.bounds ?? frame)], children: [], portals: [],
  };
  type Context = {
    owner: string;
    region: Region;
    props: Region["props"];
    world: Transform;
    fills?: Element["fills"];
    caller?: Context;
    fillSource?: string;
    inlineSource?: string;
  };
  const pending: { layer: Layer; context: Context }[] = [];
  // Limit expansion before any backend allocates output.
  let remaining = 16000000;
  function consume(size: number) {
    remaining -= size;
    if (remaining < 0) throw new Error("Region 渲染内容过大");
  }

  function elements(items: Element[], parent: Identity, context: Context, original = items): SceneNode[] {
    const siblings = new Map(original.filter(item => item.id).map(item => [item.id!, item]));

    return items.map((item, i): SceneNode => {
      const index = original === items ? i : original.indexOf(item);
      const suffix = "." + (item.id ? part(item.id) : "@" + index);
      const box = geometryBounds(item);
      const ref: Identity = { id: parent.id + suffix, source: parent.source + suffix, ...(box && { bounds: [...box] }) };
      consume(32 + ref.id.length);
      if (item.type === "group") {
        const [x, y] = item.coords!;
        const children = elements(item.elements!, ref, { ...context, world: frameAt(context.world, x, y) });
        return { ...ref, type: "group", offset: [x, y], children };
      }
      // Names come from the caller. The placement supplies geometry and paint order.
      const scope = item.slot ? context.caller ?? context : context;
      const binding = item.slot ? resolveSlot(context.region, item, context.fills) : undefined;
      if (binding) item = binding;
      const resolve = (value: Value): string | number =>
        typeof value === "object" ? scope.props[value.prop] as string | number : value;
      const attrs: Record<string, string | number> = Object.fromEntries(Object.entries(item.attrs ?? {}).map(([key, value]) => [key, resolve(value)]));
      if (!isInstance(item)) {
        const content = item.content === undefined ? undefined : resolve(item.content);
        consume(item.source?.length ?? String(content ?? attrs.content ?? "").length);
        if (!cache || item.type === "connector") return { ...ref, ...primitive(item, attrs, content, siblings) };
        const key = JSON.stringify([ref.id, ref.source, item.type, item.coords, attrs, content, item.source]);
        const existing = cache.get(item);
        if (existing?.key === key) return existing.node;
        const node = { ...ref, ...primitive(item, attrs, content, siblings) };
        cache.set(item, { key, node });
        return node;
      }
      const child = layoutInstance(binding?.inline ?? definitions.get(item.type)!, item, ref.id);
      const [x, y, w, h] = item.coords!;
      const state = binding?.inline ? undefined : resolveStateId(child, options.instanceState?.(ref.id) ?? (attrs.state as string | undefined));
      const fillSource = binding ? (context.fillSource ?? ref.source) + "." + part(items[i].type) : ref.source;
      const children = compose(resolveStateLayers(child, state) ?? defaultLayers(child), {
        owner: ref.id, region: child, caller: scope, fills: item.fills,
        fillSource, inlineSource: binding?.inline ? fillSource : undefined,
        props: binding?.inline ? scope.props : { ...child.props, ...attrs },
        world: frameAt(context.world, x, y, w / child.width, h / child.height),
      });
      return { ...ref, type: "instance", ...(binding?.inline && { inline: true as const, inlineOwner: scope.owner }), region: child.id, state: state ?? null,
        frame: [x, y, w, h], clip: [0, 0, child.width, child.height], children };
    });
  }

  function layerData(layer: Layer & { connectionContext?: Element[] }, context: Context) {
    const suffix = "." + part(layer.id);
    const ref = { id: context.owner + suffix, source: context.inlineSource ?? part(context.region.id) + suffix };
    return { ...ref, name: layer.name, children: elements(layer.elements, ref, context, layer.connectionContext) };
  }

  function compose(selected: Layer[], context: Context): SceneLayer[] {
    const result: SceneLayer[] = [];
    for (const layer of [...selected].reverse()) {
      consume(32);
      if (layer.portal) pending.push({ layer, context });
      else result.push({ type: "layer", ...layerData(layer, context) });
    }
    return result;
  }

  scene.children = compose(layers ?? resolveStateLayers(root, state) ?? defaultLayers(root), {
    owner: scene.id, region: root, props: root.props, world: [0, 0, 1, 1],
  });
  // A portal may itself enqueue more portals. Keep discovery order across instances.
  for (const { layer, context } of pending) {
    const [left, top, w, h] = layer.portal!;
    const world = frameAt(context.world, left, top);
    const [x, y, sx, sy] = world;
    const frame: Rectangle = [x, y, w * sx, h * sy];
    if (!frame.every(Number.isFinite) || frame[2] <= 0 || frame[3] <= 0)
      throw new Error("浮层变换超出数值范围");
    scene.bounds = unionBounds(scene.bounds, frame);
    if (!scene.bounds.every(Number.isFinite)) throw new Error("可见边界超出数值范围");
    scene.portals.push({ type: "portal", ownerId: context.owner, frame, clip: [0, 0, w, h],
      ...layerData(layer, { ...context, world }) });
  }
  return scene;
}

export { createSceneIndex, invert, multiply, transformPoint, transformRect, viewportMatrix } from "./query.js";
export type { Matrix, Point } from "./query.js";
export { frameScene, planScene, selectScene } from "./plan.js";
export type { ScenePlanOptions } from "./plan.js";
