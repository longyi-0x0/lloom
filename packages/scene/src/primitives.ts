import { connectorPoints, geometryBounds, icons, type Element } from "@lonyi/lloom-core";

type Scalar = string | number;
export type Attributes = Partial<Record<string, Scalar>>;
export type Primitive =
  | { type: "svg"; resource: string }
  | { type: "connector"; geometry: ReturnType<typeof connector> }
  | { type: "icon"; coords: number[]; path: string; viewSize: number; stroke: Scalar; strokeWidth: Scalar;
      opacity: Scalar; cap: "round"; join: "round" }
  | ({ type: "textBox"; coords: number[] } & ReturnType<typeof textLines>)
  | { type: "text" | "path"; coords: number[]; attrs: Attributes; content: string }
  | { type: "rect" | "circle"; coords: number[]; attrs: Attributes };

function textLines(width: number, height: number, attrs: Attributes) {
  const { content, lineHeight, wrap, ...style } = attrs;
  const requestedSize = Number(style.size ?? 16);
  const size = Number.isFinite(requestedSize) && requestedSize > 0 ? requestedSize : 16;
  const step = Number(lineHeight ?? size * 1.25);
  const lines = [];
  for (const paragraph of String(content).split("\n")) {
    if (wrap !== "true") { lines.push(paragraph); continue; }
    let line = "";
    let measured = 0;
    for (const ch of paragraph) {
      const advance = /[^\u0000-\u00ff]/u.test(ch) ? size : size * 0.6;
      if (line && measured + advance > width) {
        lines.push(line.trimEnd());
        line = "";
        measured = 0;
      }
      if (!line && /\s/u.test(ch)) continue;
      line += ch;
      measured += advance;
    }
    lines.push(line);
  }
  const align = style.align;
  const anchor = align === "end" ? width : align === "center" || align === "middle" ? width / 2 : 0;
  return {
    style,
    lines: lines.slice(0, Math.max(0, Math.floor(height / step))).map((text, i) =>
      ({ text, x: anchor, y: i * step + size })),
  };
}

function connector(item: Element, attrs: Attributes, siblings: Map<string, Element>) {
  const points = connectorPoints(item, siblings, geometryBounds);
  if (!points) return null;
  const { start, end, controlA, controlB, elbows } = points;
  const route = elbows ? elbows.map(point => "L" + point.join(" ")).join(" ") : "";
  const command = controlA && controlB ? "C" + [controlA, controlB, end].map(point => point.join(" ")).join(" ")
    : route + "L" + end.join(" ");
  const strokeWidth = Number(attrs.strokeWidth ?? 2);
  const previous = [controlB, ...(elbows ?? []).slice().reverse(), controlA, start]
    .find(point => point && (point[0] !== end[0] || point[1] !== end[1]));
  const length = Math.max(6, strokeWidth * 4);
  const arrow = previous && attrs.end === "arrow" ? {
    path: `M0 0 L-${length} -${length / 2} L-${length} ${length / 2}Z`,
    origin: end as [number, number],
    angle: Math.atan2(end[1] - previous[1], end[0] - previous[0]) * 180 / Math.PI,
  } : null;
  const middle = controlA && controlB
    ? start.map((value, i) => (value + 3 * controlA[i] + 3 * controlB[i] + end[i]) / 8)
    : elbows?.[1] ?? start.map((value, i) => (value + end[i]) / 2);
  return {
    path: `M${start.join(" ")} ${command}`, stroke: attrs.stroke ?? "#435e65", strokeWidth,
    opacity: attrs.opacity ?? 1, dash: attrs.dash ?? null, arrow,
    caption: attrs.label === undefined ? null : { text: attrs.label, x: middle[0], y: middle[1] - 6, size: 12, align: "center" as const },
  };
}

export function primitive(item: Element, attrs: Attributes, content: string | number | undefined, siblings: Map<string, Element>): Primitive {
  const coords = item.coords?.slice() ?? [];
  switch (item.type) {
    case "svg": return { type: "svg", resource: item.source! };
    case "connector": return { type: "connector", geometry: connector(item, attrs, siblings) };
    case "icon": return {
      type: "icon", coords, path: icons[attrs.name!], viewSize: 24,
      stroke: attrs.color ?? "#243142", strokeWidth: attrs.strokeWidth ?? 2, opacity: attrs.opacity ?? 1,
      cap: "round", join: "round",
    };
    case "text":
      if (coords.length === 4) return { type: "textBox", coords, ...textLines(coords[2], coords[3], attrs) };
      return { type: "text", coords, attrs, content: String(content) };
    case "path": return { type: "path", coords, attrs, content: String(content) };
    case "rect": return { type: "rect", coords, attrs };
    case "circle": return { type: "circle", coords, attrs };
    default: throw new Error("未知图元：" + item.type);
  }
}
