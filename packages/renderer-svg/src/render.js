import { connectorPoints, geometryBounds, icons, isInstance, layoutInstance, part, resolveStateLayers } from "@lonyi/lloom-core";

const NAMESPACE = "http://www.w3.org/2000/svg";

function escapeXml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const attributes = { fill: "fill", color: "fill", radius: "rx", size: "font-size", weight: "font-weight",
  align: "text-anchor", stroke: "stroke", strokeWidth: "stroke-width", opacity: "opacity" };

function shape(item, resolve) {
  const [x, y, w, h] = item.coords;
  const geometry = {
    rect: `x="${x}" y="${y}" width="${w}" height="${h}"`,
    circle: `cx="${x}" cy="${y}" r="${w}"`,
    text: `x="${x}" y="${y}"`,
    path: `d="${escapeXml(resolve(item.content))}"`,
  };
  const style = new Map();
  for (const [name, raw] of Object.entries(item.attrs)) {
    const value = resolve(raw);
    style.set(attributes[name], name === "align" && value === "center" ? "middle" : value);
  }
  const attrs = [...style].map(([key, value]) => ` ${key}="${escapeXml(value)}"`).join("");
  const body = item.type === "text" ? escapeXml(resolve(item.content)) : "";
  return `<${item.type} ${geometry[item.type]}${attrs}>${body}</${item.type}>`;
}

function textBox(item, resolve) {
  const [x, y, width, height] = item.coords;
  const { content, lineHeight, wrap, ...attrs } = item.attrs;
  const requestedSize = Number(resolve(attrs.size) ?? 16);
  const size = Number.isFinite(requestedSize) && requestedSize > 0 ? requestedSize : 16;
  const step = lineHeight ?? size * 1.25;
  const lines = [];
  for (const paragraph of String(resolve(content)).split("\n")) {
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
  const align = resolve(attrs.align);
  const anchor = align === "end" ? width : align === "center" || align === "middle" ? width / 2 : 0;
  const text = lines.slice(0, Math.max(0, Math.floor(height / step))).map((line, index) =>
    shape({ type: "text", coords: [anchor, index * step + size], content: line, attrs }, resolve)).join("");
  return `<svg x="${x}" y="${y}" width="${width}" height="${height}" overflow="hidden">${text}</svg>`;
}

function icon(item, resolve) {
  const [x, y, width, height] = item.coords;
  const color = escapeXml(resolve(item.attrs.color) ?? "#243142");
  const strokeWidth = escapeXml(resolve(item.attrs.strokeWidth) ?? 2);
  const opacity = escapeXml(resolve(item.attrs.opacity) ?? 1);
  return `<svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="0 0 24 24" opacity="${opacity}"><path d="${icons[item.attrs.name]}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function connector(item, siblings, resolve) {
  const points = connectorPoints(item, siblings, geometryBounds);
  if (!points) return "";
  const { start, end, controlA, controlB, elbows } = points;
  const route = elbows ? elbows.map(point => "L" + point.join(" ")).join(" ") : "";
  const command = controlA ? "C" + [controlA, controlB, end].map(point => point.join(" ")).join(" ") : route + "L" + end.join(" ");
  const stroke = escapeXml(resolve(item.attrs.stroke) ?? "#435e65");
  const strokeWidth = Number(resolve(item.attrs.strokeWidth) ?? 2);
  const opacity = escapeXml(resolve(item.attrs.opacity) ?? 1);
  const dash = item.attrs.dash ? ` stroke-dasharray="${escapeXml(item.attrs.dash)}"` : "";
  const line = `<path d="M${start.join(" ")} ${command}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}"${dash}/>`;
  const previous = [controlB, ...(elbows ?? []).slice().reverse(), controlA, start]
    .find(point => point && (point[0] !== end[0] || point[1] !== end[1]));
  let arrow = "";
  if (previous && item.attrs.end === "arrow") {
    const angle = Math.atan2(end[1] - previous[1], end[0] - previous[0]) * 180 / Math.PI;
    const length = Math.max(6, strokeWidth * 4);
    arrow = `<path d="M0 0 L-${length} -${length / 2} L-${length} ${length / 2}Z" transform="translate(${end.join(" ")}) rotate(${angle})" fill="${stroke}"/>`;
  }
  const label = resolve(item.attrs.label);
  const middle = controlA
    ? start.map((value, index) => (value + 3 * controlA[index] + 3 * controlB[index] + end[index]) / 8)
    : elbows?.[1] ?? start.map((value, index) => (value + end[index]) / 2);
  const caption = label === undefined ? "" : `<text x="${middle[0]}" y="${middle[1] - 6}" text-anchor="middle" font-size="12" fill="${stroke}">${escapeXml(label)}</text>`;
  return `<g opacity="${opacity}">${line}${arrow}${caption}</g>`;
}

// Scope SVG paint servers, masks and local links to each layer instance.
function scopeIds(source, prefix) {
  return source.replace(/(\s(?:id\s*=\s*["']|(?:xlink:)?href\s*=\s*["']#)|url\(\s*["']?#)([^"'\s)]+)/g,
    (_, start, id) => start + prefix + id);
}

const defaultLayers = region => region.layers.filter(layer => !layer.portal);

function unionBounds([x, y, width, height], [left, top, w, h]) {
  const minX = Math.min(x, left), minY = Math.min(y, top);
  return [minX, minY, Math.max(x + width, left + w) - minX, Math.max(y + height, top + h) - minY];
}

function composeScene(region, layers, prefix = "fd", frame = [0, 0, region.width, region.height]) {
  const definitions = new Map(region.regions.map(r => [r.id, r]));
  const pending = [];
  let bounds = frame;
  let serial = 0;
  let remaining = 16000000;
  const frameAt = ([x, y, sx, sy], left, top, scaleX = 1, scaleY = 1) =>
    [x + left * sx, y + top * sy, sx * scaleX, sy * scaleY];

  function compose(selected, props, transform, path) {
    const drawElements = (items, scope, current, parent, context = items) => {
      const siblings = new Map(context.filter(item => item.id).map(item => [item.id, item]));
      return items.map((item, i) => {
        const index = context === items ? i : context.indexOf(item);
        const site = parent + "." + (item.id ? part(item.id) : "@" + index);
        return draw(item, scope, current, siblings, site);
      }).join("");
    };
    const draw = (item, scope, current, siblings, site) => {
      const resolve = value => value?.prop ? props[value.prop] : value;
      if (item.type === "group") {
        const [x, y] = item.coords;
        const childTransform = frameAt(current, x, y);
        return `<g transform="translate(${x} ${y})">${drawElements(item.elements, scope, childTransform, site)}</g>`;
      }
      if (!isInstance(item)) {
        const markup = item.type === "svg" ? scopeIds(item.source, scope)
          : item.type === "icon" ? icon(item, resolve)
          : item.type === "connector" ? connector(item, siblings, resolve)
          : item.type === "text" && item.coords.length === 4 ? textBox(item, resolve)
          : shape(item, resolve);
        remaining -= markup.length;
        if (remaining < 0) throw new Error("Region 渲染内容过大");
        return markup;
      }
      const child = layoutInstance(definitions.get(item.type), item, site);
      const [x, y, width, height] = item.coords;
      const values = Object.fromEntries(Object.entries(item.attrs).map(([key, value]) => [key, resolve(value)]));
      const visible = resolveStateLayers(child, values.state) ?? defaultLayers(child);
      const childTransform = frameAt(current, x, y, width / child.width, height / child.height);
      const body = compose(visible, { ...child.props, ...values }, childTransform, site);
      return `<svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="0 0 ${child.width} ${child.height}" preserveAspectRatio="none" overflow="hidden">${body}</svg>`;
    };
    const markup = [];
    for (const layer of [...selected].reverse()) {
      if (layer.portal) {
        const [x, y] = layer.portal;
        pending.push({ layer, transform: frameAt(transform, x, y), props, path });
      } else {
        const scope = prefix + ++serial + "-";
        markup.push(drawElements(layer.elements, scope, transform, path + "." + part(layer.id), layer.connectionContext));
      }
    }
    return markup.join("");
  }

  const ordinary = compose(layers, region.props, [0, 0, 1, 1], part(region.id));
  const floating = [];
  for (let index = 0; index < pending.length; index++) {
    const { layer, transform, props, path } = pending[index];
    const [x, y, sx, sy] = transform;
    const [, , width, height] = layer.portal;
    const viewport = [x, y, width * sx, height * sy];
    if (!viewport.every(Number.isFinite) || viewport[2] <= 0 || viewport[3] <= 0)
      throw new Error("浮层变换超出数值范围");
    bounds = unionBounds(bounds, viewport);
    if (!bounds.every(Number.isFinite)) throw new Error("可见边界超出数值范围");
    const body = compose([{ ...layer, portal: undefined }], props, transform, path);
    floating.push(`<svg x="${x}" y="${y}" width="${viewport[2]}" height="${viewport[3]}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" overflow="hidden">${body}</svg>`);
  }
  const body = floating.length
    ? `<svg width="${region.width}" height="${region.height}" viewBox="0 0 ${region.width} ${region.height}" overflow="hidden">${ordinary}</svg>${floating.join("")}`
    : ordinary;
  return { body, hasPortals: floating.length > 0, bounds };
}

// A common frame keeps the design origin and scale stable across state previews.
function stackedFrames(region, selections, options = {}) {
  const design = [0, 0, region.width, region.height];
  const scenes = selections.map((layers, index) =>
    composeScene(region, layers, options.prefix ?? ("tile" + index + "-")));
  const bounds = options.area ?? (options.viewport === "design" ? design :
    options.frameLayers ? composeScene(region, options.frameLayers).bounds :
    scenes.reduce((frame, scene) => unionBounds(frame, scene.bounds), design));
  const markups = scenes.map(scene =>
    `<svg xmlns="${NAMESPACE}" width="${bounds[2]}" height="${bounds[3]}" viewBox="${bounds.join(" ")}" preserveAspectRatio="none">${scene.body}</svg>`);
  return { bounds, markups };
}

function stackedMarkup(region, layers = defaultLayers(region), prefix = "fd", options = {}) {
  return stackedFrames(region, [layers], { ...options, prefix }).markups[0];
}

export { stackedFrames, stackedMarkup, composeScene, defaultLayers, escapeXml, NAMESPACE };
