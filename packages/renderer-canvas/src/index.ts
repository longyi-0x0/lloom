import { drawingDamage, validateDrawing, type Color, type Command, type DisplayList, type Paint, type Segment } from "@lonyi/lloom-drawing";

export interface CanvasOptions {
  pixelRatio?: number;
  width?: number;
  height?: number;
  /** A family already loaded in the target document. */
  fontFamily?: string;
  images?: ReadonlyMap<string, CanvasImageSource>;
}

function css([r, g, b, a]: Color) {
  return `rgba(${r},${g},${b},${a})`;
}

const paths = new WeakMap<Segment[], Path2D>();
const shapes = new WeakMap<Command, Path2D>();

function shapeFor(cmd: Extract<Command, { radius: number }>): Path2D {
  const existing = shapes.get(cmd);
  if (existing) return existing;
  const path = new Path2D();
  if (cmd.op === "drawRect") {
    const [x, y, w, h] = cmd.rect;
    const r = Math.min(cmd.radius, w / 2, h / 2);
    if (!r) path.rect(x, y, w, h);
    else {
      path.moveTo(x + r, y);
      path.arcTo(x + w, y, x + w, y + h, r);
      path.arcTo(x + w, y + h, x, y + h, r);
      path.arcTo(x, y + h, x, y, r);
      path.arcTo(x, y, x + w, y, r);
      path.closePath();
    }
  } else path.arc(...cmd.center, cmd.radius, 0, Math.PI * 2);
  shapes.set(cmd, path);
  return path;
}
function pathFor(command: Extract<Command, { segments: unknown }>): Path2D {
  const existing = paths.get(command.segments);
  if (existing) return existing;
  const path = new Path2D();
  for (const segment of command.segments) {
    switch (segment[0]) {
      case "M": path.moveTo(segment[1], segment[2]); break;
      case "L": path.lineTo(segment[1], segment[2]); break;
      case "Q": path.quadraticCurveTo(segment[1], segment[2], segment[3], segment[4]); break;
      case "C": path.bezierCurveTo(segment[1], segment[2], segment[3], segment[4], segment[5], segment[6]); break;
      case "Z": path.closePath(); break;
    }
  }
  paths.set(command.segments, path);
  return path;
}

function paint(ctx: CanvasRenderingContext2D, style: Paint, fill: () => void, stroke: () => void) {
  if (style.fill) {
    ctx.fillStyle = css(style.fill);
    fill();
  }
  if (style.stroke && style.width > 0) {
    ctx.strokeStyle = css(style.stroke);
    ctx.lineWidth = style.width;
    ctx.lineCap = style.cap;
    ctx.lineJoin = style.join;
    ctx.miterLimit = 4;
    ctx.setLineDash(style.dash);
    stroke();
  }
}

export function drawToContext(target: CanvasRenderingContext2D, drawing: DisplayList, options: CanvasOptions = {}) {
  validateDrawing(drawing);
  if (drawing.font && !options.fontFamily) throw new Error("Load the drawing font before rendering");
  for (const cmd of drawing.commands)
    if (cmd.op === "drawImage" && !options.images?.has(cmd.image)) throw new Error("Load image " + cmd.image + " before rendering");
  const [x, y, width, height] = drawing.viewport;
  const sx = target.canvas.width / width, sy = target.canvas.height / height;
  const scopes: { ctx: CanvasRenderingContext2D; opacity?: number }[] = [];
  let ctx = target;
  target.save();
  try {
    target.setTransform(sx, 0, 0, sy, -x * sx, -y * sy);
    target.globalAlpha = 1;
    target.globalCompositeOperation = "source-over";
    for (const cmd of drawing.commands) {
      switch (cmd.op) {
        case "save": ctx.save(); scopes.push({ ctx }); break;
        case "restore": scopes.pop(); ctx.restore(); break;
        case "transform": ctx.transform(...cmd.matrix); break;
        case "clipRect":
          ctx.beginPath();
          ctx.rect(...cmd.rect);
          ctx.clip();
          break;
        case "clipPath": ctx.clip(pathFor(cmd)); break;
        case "drawImage": ctx.drawImage(options.images!.get(cmd.image)!, ...cmd.rect); break;
        case "beginLayer": {
          const surface = target.canvas.ownerDocument.createElement("canvas");
          surface.width = target.canvas.width;
          surface.height = target.canvas.height;
          const layer = surface.getContext("2d");
          if (!layer) throw new Error("Cannot allocate Canvas composition layer");
          layer.setTransform(ctx.getTransform());
          scopes.push({ ctx, opacity: cmd.opacity });
          ctx = layer;
          break;
        }
        case "endLayer": {
          const surface = ctx.canvas;
          const parent = scopes.pop()!;
          ctx = parent.ctx;
          ctx.save();
          try {
            ctx.resetTransform();
            ctx.globalAlpha = parent.opacity!;
            ctx.drawImage(surface, 0, 0);
          } finally {
            ctx.restore();
          }
          break;
        }
        case "drawText":
          ctx.font = `${cmd.weight} ${cmd.size}px ${options.fontFamily ?? "serif"}`;
          ctx.textAlign = cmd.align;
          ctx.textBaseline = "alphabetic";
          ctx.direction = "ltr";
          paint(ctx, cmd.paint, () => ctx.fillText(cmd.text, ...cmd.at), () => ctx.strokeText(cmd.text, ...cmd.at));
          break;
        case "drawRect": case "drawCircle": case "drawPath": {
          const path = cmd.op === "drawPath" ? pathFor(cmd) : shapeFor(cmd);
          paint(ctx, cmd.paint, () => ctx.fill(path), () => ctx.stroke(path));
          break;
        }
      }
    }
  } finally {
    for (const scope of scopes.reverse()) if (scope.opacity === undefined) scope.ctx.restore();
    target.restore();
  }
}

export function createCanvasRenderer(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is unavailable");
  const context = ctx;
  let generation = 0;
  let disposed = false;
  let previous: { drawing: DisplayList; options: CanvasOptions } | undefined;

  function draw(drawing: DisplayList, options: CanvasOptions) {
    const ratio = options.pixelRatio ?? 1;
    if (!Number.isFinite(ratio) || ratio <= 0) throw new Error("Invalid Canvas pixel ratio");
    const width = Math.max(1, Math.round((options.width ?? drawing.viewport[2]) * ratio));
    const height = Math.max(1, Math.round((options.height ?? drawing.viewport[3]) * ratio));
    if (!Number.isFinite(width * height) || width > 16384 || height > 16384 || width * height > 16_777_216)
      throw new Error("Canvas pixel budget exceeded");
    if (context.isContextLost?.()) throw new Error("Canvas 2D context is lost");
    const prior = previous;
    previous = undefined;
    const unchangedTarget = canvas.width === width && canvas.height === height && prior
      && prior.options.images === options.images && prior.options.fontFamily === options.fontFamily;
    const damage = unchangedTarget ? drawingDamage(prior.drawing, drawing) : undefined;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    if (damage === undefined) {
      context.clearRect(0, 0, width, height);
      drawToContext(context, drawing, options);
    } else if (damage) {
      const [x, y, w, h] = drawing.viewport;
      const [left, top, dw, dh] = damage;
      const sx = width / w, sy = height / h;
      const x0 = Math.max(0, Math.floor((left - x) * sx) - 2);
      const y0 = Math.max(0, Math.floor((top - y) * sy) - 2);
      const x1 = Math.min(width, Math.ceil((left + dw - x) * sx) + 2);
      const y1 = Math.min(height, Math.ceil((top + dh - y) * sy) + 2);
      if (x1 > x0 && y1 > y0) {
        context.save();
        try {
          context.resetTransform();
          context.beginPath();
          context.rect(x0, y0, x1 - x0, y1 - y0);
          context.clip();
          context.clearRect(x0, y0, x1 - x0, y1 - y0);
          drawToContext(context, drawing, options);
        } finally {
          context.restore();
        }
      }
    }
    previous = { drawing, options };
  }

  function start() {
    if (disposed) throw new Error("Canvas renderer is disposed");
    return ++generation;
  }

  return {
    render(drawing: DisplayList, options: CanvasOptions = {}) {
      start();
      draw(drawing, options);
    },
    async renderWithResources(drawing: DisplayList, options: CanvasOptions = {}) {
      const current = start();
      validateDrawing(drawing);
      const images = new Map<string, ImageBitmap>();
      let face: FontFace | undefined;
      try {
        if (drawing.font) {
          face = new FontFace("LloomEmbedded" + ++fontSerial, decode(drawing.font));
          await face.load();
          if (current !== generation) return;
          canvas.ownerDocument.fonts.add(face);
        }
        let totalPixels = 0;
        for (const [id, encoded] of Object.entries(drawing.images ?? {})) {
          if (current !== generation) return;
          const bytes = decode(encoded);
          const view = new DataView(bytes.buffer);
          if (bytes.length < 24 || !imageSizeAllowed(view.getUint32(16), view.getUint32(20)))
            throw new Error("PNG pixel budget exceeded for " + id);
          totalPixels += view.getUint32(16) * view.getUint32(20);
          if (totalPixels > 16_777_216) throw new Error("PNG resource pixel budget exceeded");
          images.set(id, await createImageBitmap(new Blob([bytes], { type: "image/png" })));
        }
        if (current === generation) draw(drawing, { ...options, images, fontFamily: face?.family ?? options.fontFamily });
      } finally {
        if (face) canvas.ownerDocument.fonts.delete(face);
        for (const image of images.values()) image.close();
      }
    },
    dispose() {
      disposed = true;
      previous = undefined;
      generation++;
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}

let fontSerial = 0;
const decode = (data: string) => Uint8Array.from(atob(data), char => char.charCodeAt(0));
const imageSizeAllowed = (width: number, height: number) =>
  width > 0 && height > 0 && width <= 16384 && height <= 16384 && width * height <= 16_777_216;
