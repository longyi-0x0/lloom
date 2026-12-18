import { validateDrawing, type Color, type DisplayList, type Paint } from "@lonyi/lloom-drawing";
import { NAMESPACE } from "./render.js";

function textEscape(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function paintAttributes(paint: Paint) {
  const color = (name: string, value: Color | null) => value
    ? ` ${name}="rgb(${value.slice(0, 3).join(",")})" ${name}-opacity="${value[3]}"`
    : ` ${name}="none"`;
  return color("fill", paint.fill) + color("stroke", paint.stroke) +
    ` stroke-width="${paint.width}" stroke-linejoin="${paint.join}" stroke-linecap="${paint.cap}"` +
    (paint.dash.length ? ` stroke-dasharray="${paint.dash.join(" ")}"` : "");
}

export function renderDrawingSvg(drawing: DisplayList) {
  validateDrawing(drawing);
  const [, , width, height] = drawing.viewport;
  const body: string[] = [];
  const scopes = [0];
  let clips = 0;
  const close = () => body.push("</g>".repeat(scopes.pop()!));
  function group(attrs: string) {
    body.push(`<g ${attrs}>`);
    scopes[scopes.length - 1]++;
  }
  if (drawing.font) body.push(`<style>@font-face{font-family:LloomDrawing;src:url(data:font/otf;base64,${drawing.font})}</style>`);
  for (const cmd of drawing.commands) {
    switch (cmd.op) {
      case "save": scopes.push(0); break;
      case "restore": case "endLayer": close(); break;
      case "beginLayer": scopes.push(0); group(`opacity="${cmd.opacity}"`); break;
      case "transform": group(`transform="matrix(${cmd.matrix.join(" ")})"`); break;
      case "clipRect": case "clipPath": {
        const id = "clip-" + ++clips;
        let geometry;
        if (cmd.op === "clipPath") geometry = `<path d="${cmd.segments.map(s => s.join(" ")).join(" ")}"/>`;
        else {
          const [x, y, w, h] = cmd.rect;
          geometry = `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
        }
        body.push(`<defs><clipPath id="${id}">${geometry}</clipPath></defs>`);
        group(`clip-path="url(#${id})"`);
        break;
      }
      case "drawRect": {
        const [x, y, w, h] = cmd.rect;
        body.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w / 2, h / 2, cmd.radius)}"${paintAttributes(cmd.paint)}/>`);
        break;
      }
      case "drawCircle":
        body.push(`<circle cx="${cmd.center[0]}" cy="${cmd.center[1]}" r="${cmd.radius}"${paintAttributes(cmd.paint)}/>`);
        break;
      case "drawPath":
        body.push(`<path d="${cmd.segments.map(s => s.join(" ")).join(" ")}"${paintAttributes(cmd.paint)}/>`);
        break;
      case "drawImage": {
        const [x, y, w, h] = cmd.rect;
        body.push(`<image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" href="data:image/png;base64,${drawing.images![cmd.image]}"/>`);
        break;
      }
      case "drawText":
        body.push(`<text x="${cmd.at[0]}" y="${cmd.at[1]}" text-anchor="${cmd.align === "center" ? "middle" : cmd.align}" font-size="${cmd.size}" font-weight="${cmd.weight}" font-family="${drawing.font ? "LloomDrawing" : "serif"}" xml:space="preserve"${paintAttributes(cmd.paint)}>${textEscape(cmd.text)}</text>`);
        break;
    }
  }
  close();
  return `<svg xmlns="${NAMESPACE}" width="${width}" height="${height}" viewBox="${drawing.viewport.join(" ")}">${body.join("")}</svg>`;
}
