import svgpath from "svgpath";
import { viewportMatrix, type Scene, type SceneNode } from "@lonyi/lloom-scene";

export type Rect = [number, number, number, number];
export type Point = [number, number];
export type Matrix = [number, number, number, number, number, number];
export type Color = [number, number, number, number];
export type Segment = ["M" | "L", number, number] | ["Q", number, number, number, number]
  | ["C", number, number, number, number, number, number] | ["Z"];
export interface Paint {
  fill: Color | null;
  stroke: Color | null;
  width: number;
  cap: "butt" | "round";
  join: "miter" | "round";
  dash: number[];
}
export type Command = { source?: string } & (
  | { op: "save" | "restore" | "endLayer" }
  | { op: "beginLayer"; opacity: number }
  | { op: "transform"; matrix: Matrix }
  | { op: "clipRect"; rect: Rect }
  | { op: "clipPath"; segments: Segment[] }
  | { op: "drawImage"; image: string; rect: Rect }
  | { op: "drawRect"; rect: Rect; radius: number; paint: Paint }
  | { op: "drawCircle"; center: Point; radius: number; paint: Paint }
  | { op: "drawPath"; segments: Segment[]; paint: Paint }
  | { op: "drawText"; text: string; at: Point; align: "start" | "center" | "end"; size: number; weight: number; paint: Paint }
);
export interface DisplayList {
  format: "lloom-drawing";
  version: 1;
  viewport: Rect;
  /** Optional embedded OpenType font, encoded as base64. */
  font?: string;
  /** Content IDs map to embedded base64 PNGs. */
  images?: Record<string, string>;
  commands: Command[];
}

export class UnsupportedDrawing extends Error {}

type Style = Partial<Record<string, string | number>>;
const black: Color = [0, 0, 0, 1];
function color(value: string | number | undefined, fallback: Color | null): Color | null {
  if (value === undefined) return fallback;
  const name = String(value).toLowerCase();
  if (name === "none") return null;
  if (name === "transparent") return [0, 0, 0, 0];
  if (!/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.test(name))
    throw new UnsupportedDrawing("Unsupported paint: " + value);
  let hex = name.slice(1);
  if (hex.length < 5) hex = [...hex].map(c => c + c).join("");
  const rgba = hex.match(/../g)!.map(c => parseInt(c, 16));
  return [rgba[0], rgba[1], rgba[2], (rgba[3] ?? 255) / 255];
}

function paint(style: Style): Paint {
  let fill = black as Color | null;
  for (const [key, value] of Object.entries(style))
    if (key === "fill" || key === "color") fill = color(value, black);
  return { fill, stroke: color(style.stroke, null), width: Math.max(0, Number(style.strokeWidth ?? 1)),
    cap: "butt", join: "miter", dash: [] };
}

function segments(data: string): Segment[] {
  const normalized = svgpath(data).abs().unshort().unarc();
  // svgpath keeps its parser error on the instance.
  const { err } = normalized as typeof normalized & { err: string };
  if (err) throw new UnsupportedDrawing(err);
  const result: Segment[] = [];
  normalized.iterate((segment, _index, x, y) => {
    switch (segment[0]) {
      case "H": result.push(["L", Number(segment[1]), y]); break;
      case "V": result.push(["L", x, Number(segment[1])]); break;
      case "Z": case "z": result.push(["Z"]); break;
      default: result.push(segment as Segment);
    }
  });
  return result;
}

export function compileDrawing(scene: Scene, viewport: Rect = scene.bounds): DisplayList {
  return buildDrawing(scene, viewport);
}

export function createDrawingCompiler() {
  const cache = new WeakMap<SceneNode, Command[]>();
  return (scene: Scene, viewport: Rect = scene.bounds) => buildDrawing(scene, viewport, cache);
}

function buildDrawing(scene: Scene, viewport: Rect, cache?: WeakMap<SceneNode, Command[]>): DisplayList {
  const commands: Command[] = [];
  const emit = (command: Command, source?: string) => commands.push(source ? { ...command, source } : command);
  function scoped(matrix: Matrix, clip: Rect | undefined, draw: () => void) {
    emit({ op: "save" });
    emit({ op: "transform", matrix });
    if (clip) emit({ op: "clipRect", rect: [...clip] });
    draw();
    emit({ op: "restore" });
  }
  function translucent(value: unknown, draw: () => void) {
    const opacity = Math.max(0, Math.min(1, Number(value ?? 1)));
    if (opacity !== 1) emit({ op: "beginLayer", opacity });
    draw();
    if (opacity !== 1) emit({ op: "endLayer" });
  }
  function text(text: string, at: Point, style: Style, source: string) {
    const align = style.align === "center" || style.align === "middle" ? "center" : style.align === "end" ? "end" : "start";
    const size = Number(style.size ?? 16), weight = Number(style.weight ?? 400);
    const line = text.replace(/[\t\n\r ]+/gu, " ").replace(/^ | $/gu, "");
    emit({ op: "drawText", text: line, at, align, size: size > 0 ? size : 16, weight, paint: paint(style) }, source);
  }
  function walk(nodes: readonly SceneNode[]) {
    for (const node of nodes) {
      try {
        if (!cache || "children" in node) {
          draw(node);
          continue;
        }
        const existing = cache.get(node);
        if (existing) {
          for (const command of existing) commands.push(command);
          continue;
        }
        const start = commands.length;
        draw(node);
        cache.set(node, commands.slice(start));
      } catch (error) {
        if (!(error instanceof UnsupportedDrawing)) throw error;
        throw new UnsupportedDrawing(node.source + ": " + error.message);
      }
    }
  }
  function draw(node: SceneNode) {
    if (node.type === "group") return scoped([1, 0, 0, 1, ...node.offset], undefined, () => walk(node.children));
    if (node.type === "instance") return scoped(viewportMatrix(node.frame, node.clip), node.clip, () => {
      for (const layer of node.children) walk(layer.children);
    });
    if (node.type === "svg") throw new UnsupportedDrawing("Embedded SVG requires the SVG compatibility renderer");
    if (node.type === "connector") {
      const g = node.geometry;
      if (!g) return;
      return translucent(g.opacity, () => {
        const stroke = { ...paint({ fill: "none", stroke: g.stroke, strokeWidth: g.strokeWidth }),
          dash: g.dash ? String(g.dash).split(/\s+/).map(Number) : [] };
        emit({ op: "drawPath", segments: segments(g.path), paint: stroke }, node.id);
        if (g.arrow) {
          const { origin, angle, path } = g.arrow;
          const r = angle * Math.PI / 180;
          scoped([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), ...origin], undefined,
            () => emit({ op: "drawPath", segments: segments(path), paint: paint({ fill: g.stroke }) }, node.id));
        }
        if (g.caption) text(String(g.caption.text), [g.caption.x, g.caption.y], { fill: g.stroke, size: g.caption.size, align: g.caption.align }, node.id);
      });
    }
    const [x, y, w, h] = node.coords;
    if (node.type === "icon") {
      const s = Math.min(w, h) / node.viewSize;
      return scoped([s, 0, 0, s, x + (w - s * node.viewSize) / 2, y + (h - s * node.viewSize) / 2],
        [(s * node.viewSize - w) / (2 * s), (s * node.viewSize - h) / (2 * s), w / s, h / s],
        () => translucent(node.opacity, () => emit({ op: "drawPath", segments: segments(node.path),
          paint: { ...paint({ fill: "none", stroke: node.stroke, strokeWidth: node.strokeWidth }), cap: node.cap, join: node.join } }, node.id)));
    }
    if (node.type === "textBox") return scoped([1, 0, 0, 1, x, y], [0, 0, w, h], () => {
      for (const line of node.lines) translucent(node.style.opacity, () => text(line.text, [line.x, line.y], node.style, node.id));
    });
    translucent(node.attrs.opacity, () => {
      const style = paint(node.attrs);
      switch (node.type) {
        case "rect": emit({ op: "drawRect", rect: [x, y, w, h], radius: Math.max(0, Math.min(w / 2, h / 2, Number(node.attrs.radius ?? 0))), paint: style }, node.id); break;
        case "circle": emit({ op: "drawCircle", center: [x, y], radius: w, paint: style }, node.id); break;
        case "path": emit({ op: "drawPath", segments: segments(node.content), paint: style }, node.id); break;
        case "text": text(node.content, [x, y], node.attrs, node.id); break;
      }
    });
  }
  scoped(viewportMatrix(scene.frame, scene.clip), scene.clip, () => {
    for (const layer of scene.children) walk(layer.children);
  });
  for (const portal of scene.portals)
    scoped(viewportMatrix(portal.frame, portal.clip), portal.clip, () => walk(portal.children));
  return { format: "lloom-drawing", version: 1, viewport: [...viewport], commands };
}

export { decodeDrawing, encodeDrawing, validateDrawing } from "./validate.js";
export { drawingDamage } from "./damage.js";
