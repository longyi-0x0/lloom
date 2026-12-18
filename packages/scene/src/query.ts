import type { Rectangle } from "@lonyi/lloom-core";
import type { Portal, Scene, SceneLayer, SceneNode } from "./index.js";

export type Point = [number, number];
export type Matrix = [number, number, number, number, number, number];
type Node = SceneLayer | SceneNode | Portal;

const identity: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply([a, b, c, d, x, y]: Matrix, [e, f, g, h, u, v]: Matrix): Matrix {
  return [a * e + c * f, b * e + d * f, a * g + c * h, b * g + d * h, a * u + c * v + x, b * u + d * v + y];
}
export function transformPoint([a, b, c, d, x, y]: Matrix, [u, v]: Point): Point {
  return [a * u + c * v + x, b * u + d * v + y];
}
export function invert([a, b, c, d, x, y]: Matrix): Matrix | undefined {
  const det = a * d - b * c;
  if (!det || !Number.isFinite(det)) return;
  return [d / det, -b / det, -c / det, a / det, (c * y - d * x) / det, (b * x - a * y) / det];
}
export function viewportMatrix(frame: Rectangle, clip: Rectangle): Matrix {
  const sx = frame[2] / clip[2], sy = frame[3] / clip[3];
  return [sx, 0, 0, sy, frame[0] - clip[0] * sx, frame[1] - clip[1] * sy];
}
export function transformRect(matrix: Matrix, [x, y, w, h]: Rectangle): Rectangle {
  const points = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(point => transformPoint(matrix, point as Point));
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const left = Math.min(...xs), top = Math.min(...ys);
  return [left, top, Math.max(...xs) - left, Math.max(...ys) - top];
}
function intersect(a: Rectangle, b: Rectangle): Rectangle | undefined {
  const x = Math.max(a[0], b[0]), y = Math.max(a[1], b[1]);
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - x, h = Math.min(a[1] + a[3], b[1] + b[3]) - y;
  if (w >= 0 && h >= 0) return [x, y, w, h];
}
function contains(rect: Rectangle | undefined, [x, y]: Point) {
  return rect && x >= rect[0] && y >= rect[1] && x <= rect[0] + rect[2] && y <= rect[1] + rect[3];
}

export function createSceneIndex(scene: Scene) {
  const entries = new Map<string, { node: Node; world: Matrix; parent: Matrix; bounds?: Rectangle; clip?: Rectangle }>();
  function walk(node: Node, parent: Matrix, clip: Rectangle | undefined) {
    const local = "frame" in node ? viewportMatrix(node.frame, node.clip)
      : node.type === "group" ? [1, 0, 0, 1, ...node.offset] as Matrix : identity;
    const world = multiply(parent, local);
    const activeClip = "clip" in node && clip ? intersect(clip, transformRect(world, node.clip)) : clip;
    const bounds = "frame" in node ? transformRect(world, node.clip)
      : node.bounds ? transformRect(parent, node.bounds) : undefined;
    entries.set(node.id, { node, world, parent, clip: activeClip, bounds });
    if ("children" in node) for (const child of node.children) walk(child, world, activeClip);
  }
  const root = viewportMatrix(scene.frame, scene.clip);
  for (const layer of scene.children) walk(layer, root, scene.frame);
  for (const portal of scene.portals) walk(portal, identity, portal.frame);
  const reverse = [...entries.values()].reverse();
  return {
    findById: (id: string) => entries.get(id)?.node,
    getSource: (id: string) => entries.get(id)?.node.source,
    getWorldTransform: (id: string) => entries.get(id)?.world,
    getWorldBounds: (id: string) => entries.get(id)?.bounds,
    getVisibleBounds(id: string) {
      const entry = entries.get(id);
      return entry?.bounds && entry.clip ? intersect(entry.bounds, entry.clip) : undefined;
    },
    hitTest(point: Point, options?: { include?: (node: Node) => boolean; localBounds?: (node: Node) => Rectangle | undefined }) {
      for (const { node, parent, bounds, clip } of reverse) {
        if (!contains(clip, point) || (options?.include && !options.include(node))) continue;
        const local = options?.localBounds?.(node);
        const box = options?.localBounds ? local && transformRect(parent, local) : bounds;
        if (contains(box, point)) return node;
      }
    },
  };
}
