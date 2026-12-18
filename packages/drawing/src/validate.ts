import type { DisplayList } from "./index.js";

const number = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e12;
const positive = (v: unknown) => number(v) && v > 0;
const nonnegative = (v: unknown) => number(v) && v >= 0;
const unit = (v: unknown) => number(v) && v >= 0 && v <= 1;
const tuple = (v: unknown, length: number): v is number[] => Array.isArray(v) && v.length === length && v.every(number);
const rect = (v: unknown) => tuple(v, 4) && positive(v[2]) && positive(v[3]);
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const color = (v: unknown) => v === null || tuple(v, 4) && v.slice(0, 3).every(c => Number.isInteger(c) && c >= 0 && c <= 255) && unit(v[3]);
const paint = (v: unknown) => object(v) && color(v.fill) && color(v.stroke) && nonnegative(v.width)
  && (v.cap === "butt" || v.cap === "round") && (v.join === "miter" || v.join === "round")
  && Array.isArray(v.dash) && v.dash.length <= 256 && v.dash.every(nonnegative);

function path(v: unknown): boolean {
  if (!Array.isArray(v) || v.length > 100000 || (v.length && v[0]?.[0] !== "M")) return false;
  const lengths = new Map([["M", 2], ["L", 2], ["Q", 4], ["C", 6], ["Z", 0]]);
  return v.every(s => Array.isArray(s) && lengths.get(s[0]) === s.length - 1 && s.slice(1).every(number));
}

const encoded = (v: unknown): v is string => typeof v === "string" && v.length > 0
  && v.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(v);
const imageId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,96}$/.test(v);

export function validateDrawing(data: unknown): asserts data is DisplayList {
  if (!object(data) || data.format !== "lloom-drawing" || data.version !== 1 || !rect(data.viewport)
      || !Array.isArray(data.commands) || data.commands.length > 500000)
    throw new Error("Invalid lloom drawing header");
  if (data.font !== undefined && (!encoded(data.font) || data.font.length > 16000000))
    throw new Error("Invalid embedded font");
  const images = data.images;
  if (images !== undefined) {
    if (!object(images)) throw new Error("Invalid image resources");
    let total = 0;
    for (const [id, png] of Object.entries(images)) {
      if (!imageId(id) || !encoded(png) || !png.startsWith("iVBORw0KGgo") || (total += png.length) > 16000000)
        throw new Error("Invalid embedded PNG " + id);
    }
  }
  const stack: string[] = [];
  let layers = 0;
  data.commands.forEach((cmd: unknown, i) => {
    if (!object(cmd)) throw new Error("Invalid drawing command " + i);
    let valid: boolean;
    switch (cmd.op) {
      case "save": stack.push("save"); valid = true; break;
      case "restore": valid = stack.pop() === "save"; break;
      case "beginLayer": stack.push("layer"); valid = unit(cmd.opacity) && ++layers <= 8; break;
      case "endLayer": valid = stack.pop() === "layer"; layers--; break;
      case "transform": valid = tuple(cmd.matrix, 6); break;
      case "clipRect": valid = rect(cmd.rect); break;
      case "clipPath": valid = path(cmd.segments); break;
      case "drawImage": valid = rect(cmd.rect) && imageId(cmd.image) && object(images) && Object.hasOwn(images, cmd.image); break;
      case "drawRect": valid = rect(cmd.rect) && nonnegative(cmd.radius) && paint(cmd.paint); break;
      case "drawCircle": valid = tuple(cmd.center, 2) && positive(cmd.radius) && paint(cmd.paint); break;
      case "drawPath": valid = path(cmd.segments) && paint(cmd.paint); break;
      case "drawText": valid = typeof cmd.text === "string" && cmd.text.length <= 1000000 && tuple(cmd.at, 2)
        && positive(cmd.size) && number(cmd.weight) && (cmd.align === "start" || cmd.align === "center" || cmd.align === "end")
        && paint(cmd.paint); break;
      default: valid = false;
    }
    if (!valid || stack.length > 256 || (cmd.source !== undefined && typeof cmd.source !== "string"))
      throw new Error("Invalid drawing command " + i + " (" + String(cmd.op) + ")");
  });
  if (stack.length) throw new Error("Unbalanced drawing scopes");
}

const maxJsonBytes = 32_000_000;

function checkJsonSize(json: string) {
  if (json.length > maxJsonBytes) throw new Error("Drawing JSON exceeds size limit");
  let bytes = json.length;
  for (let i = 0; i < json.length; i++) {
    const unit = json.charCodeAt(i);
    if (unit < 0x80) continue;
    if (unit < 0x800) bytes++;
    else if (unit >= 0xd800 && unit <= 0xdbff &&
      json.charCodeAt(i + 1) >= 0xdc00 && json.charCodeAt(i + 1) <= 0xdfff) {
      bytes += 2;
      i++;
    } else bytes += 2;
    if (bytes > maxJsonBytes) throw new Error("Drawing JSON exceeds size limit");
  }
}

export function decodeDrawing(json: string): DisplayList {
  checkJsonSize(json);
  const data: unknown = JSON.parse(json);
  validateDrawing(data);
  return data;
}

export function encodeDrawing(drawing: DisplayList): string {
  validateDrawing(drawing);
  const json = JSON.stringify(drawing);
  checkJsonSize(json);
  return json;
}
