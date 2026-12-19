import { resolveStateLayers } from "@lonyi/lloom-core";
import { compileScene, defaultLayers, unionBounds } from "@lonyi/lloom-scene";

const NAMESPACE = "http://www.w3.org/2000/svg";

function escapeXml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const attributes = { fill: "fill", color: "fill", radius: "rx", size: "font-size", weight: "font-weight",
  align: "text-anchor", stroke: "stroke", strokeWidth: "stroke-width", opacity: "opacity" };

function shape(item) {
  const [x, y, w, h] = item.coords;
  const geometry = {
    rect: `x="${x}" y="${y}" width="${w}" height="${h}"`,
    circle: `cx="${x}" cy="${y}" r="${w}"`,
    text: `x="${x}" y="${y}"`,
    path: `d="${escapeXml(item.content)}"`,
  };
  const style = new Map();
  for (const [name, value] of Object.entries(item.attrs)) {
    style.set(attributes[name], name === "align" && value === "center" ? "middle" : value);
  }
  const attrs = [...style].map(([key, value]) => ` ${key}="${escapeXml(value)}"`).join("");
  const body = item.type === "text" ? escapeXml(item.content) : "";
  return `<${item.type} ${geometry[item.type]}${attrs}>${body}</${item.type}>`;
}

// Scope SVG paint servers, masks and local links to each layer instance.
function scopeIds(source, prefix) {
  return source.replace(/(\s(?:id\s*=\s*["']|(?:xlink:)?href\s*=\s*["']#)|url\(\s*["']?#)([^"'\s)]+)/g,
    (_, start, id) => start + prefix + id);
}

function connector(geometry) {
  if (!geometry) return "";
  const { path, strokeWidth, arrow, caption } = geometry;
  const stroke = escapeXml(geometry.stroke);
  const dash = geometry.dash ? ` stroke-dasharray="${escapeXml(geometry.dash)}"` : "";
  const line = `<path d="${path}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}"${dash}/>`;
  const tip = arrow ? `<path d="${arrow.path}" transform="translate(${arrow.origin.join(" ")}) rotate(${arrow.angle})" fill="${stroke}"/>` : "";
  const label = caption ? `<text x="${caption.x}" y="${caption.y}" text-anchor="middle" font-size="${caption.size}" fill="${stroke}">${escapeXml(caption.text)}</text>` : "";
  return `<g opacity="${escapeXml(geometry.opacity)}">${line}${tip}${label}</g>`;
}

function primitive(item, scope) {
  if (item.type === "svg") return scopeIds(item.resource, scope);
  if (item.type === "connector") return connector(item.geometry);
  if (item.type === "icon") {
    const [x, y, width, height] = item.coords;
    return `<svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="0 0 ${item.viewSize} ${item.viewSize}" opacity="${escapeXml(item.opacity)}"><path d="${item.path}" fill="none" stroke="${escapeXml(item.stroke)}" stroke-width="${escapeXml(item.strokeWidth)}" stroke-linecap="${item.cap}" stroke-linejoin="${item.join}"/></svg>`;
  }
  if (item.type === "textBox") {
    const [x, y, width, height] = item.coords;
    const text = item.lines.map(line =>
      shape({ type: "text", coords: [line.x, line.y], content: line.text, attrs: item.style })).join("");
    return `<svg x="${x}" y="${y}" width="${width}" height="${height}" overflow="hidden">${text}</svg>`;
  }
  return shape(item);
}

function viewport(node, body) {
  const [x, y, width, height] = node.frame;
  return `<svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="${node.clip.join(" ")}" preserveAspectRatio="none" overflow="hidden">${body}</svg>`;
}

function sceneBody(scene, prefix) {
  let serial = 0;
  let remaining = 16000000;
  function layer(node) {
    return elements(node.children, prefix + ++serial + "-");
  }
  function elements(nodes, scope) {
    return nodes.map(node => {
      if (node.type === "group")
        return `<g transform="translate(${node.offset.join(" ")})">${elements(node.children, scope)}</g>`;
      if (node.type === "instance") return viewport(node, node.children.map(layer).join(""));
      const markup = primitive(node, scope);
      remaining -= markup.length;
      if (remaining < 0) throw new Error("Region 渲染内容过大");
      return markup;
    }).join("");
  }
  const ordinary = scene.children.map(layer).join("");
  if (!scene.portals.length) return ordinary;
  const floating = scene.portals.map(node => viewport(node, layer(node))).join("");
  return `<svg width="${scene.frame[2]}" height="${scene.frame[3]}" viewBox="${scene.clip.join(" ")}" overflow="hidden">${ordinary}</svg>${floating}`;
}

function renderScene(scene, box = scene.bounds, overlay = "") {
  const body = sceneBody(scene, "fd");
  const source = scene.portals.length ? body :
    `<svg xmlns="${NAMESPACE}" width="${scene.frame[2]}" height="${scene.frame[3]}" viewBox="${scene.clip.join(" ")}" preserveAspectRatio="none">${body}</svg>`;
  return `<svg xmlns="${NAMESPACE}" width="${box[2]}" height="${box[3]}" viewBox="${box.join(" ")}">${source}${overlay}</svg>`;
}

// A common frame keeps the design origin and scale stable across state previews.
function stackedFrames(region, selections, options = {}) {
  const design = [0, 0, region.width, region.height];
  const scenes = selections.map(layers => compileScene(region, { layers }));
  const bounds = options.area ?? (options.viewport === "design" ? design :
    options.frameLayers ? compileScene(region, { layers: options.frameLayers }).bounds :
    scenes.reduce((frame, scene) => unionBounds(frame, scene.bounds), design));
  const markups = scenes.map((scene, index) =>
    `<svg xmlns="${NAMESPACE}" width="${bounds[2]}" height="${bounds[3]}" viewBox="${bounds.join(" ")}" preserveAspectRatio="none">${sceneBody(scene, options.prefix ?? ("tile" + index + "-"))}</svg>`);
  return { bounds, markups };
}

function stackedMarkup(region, layers = resolveStateLayers(region) ?? defaultLayers(region), prefix = "fd", options = {}) {
  return stackedFrames(region, [layers], { ...options, prefix }).markups[0];
}

export { stackedFrames, stackedMarkup, renderScene, defaultLayers, escapeXml, NAMESPACE };
