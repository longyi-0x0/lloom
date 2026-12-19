import { compileDrawing, createDrawingCompiler, type DisplayList, type Rect } from "@lonyi/lloom-drawing";
import { createCanvasRenderer } from "@lonyi/lloom-renderer-canvas";
import { renderScene } from "@lonyi/lloom-renderer-svg";
import type { Scene } from "@lonyi/lloom-scene";

export function mountArtwork(parent: HTMLElement, options: {
  contain?: boolean;
  decorate?: (drawing: DisplayList, scale: number) => DisplayList;
  onError?: (error: Error) => void;
} = {}) {
  const document = parent.ownerDocument;
  const view = document.defaultView!;
  const canvas = document.createElement("canvas");
  const fallback = document.createElement("img");
  for (const element of [canvas, fallback]) {
    element.setAttribute("aria-hidden", "true");
    element.style.cssText = "width:100%;height:100%;pointer-events:none;display:none";
    if (options.contain) element.style.objectFit = "contain";
    parent.append(element);
  }
  fallback.alt = "";
  fallback.draggable = false;
  const compile = createDrawingCompiler();
  let renderer: ReturnType<typeof createCanvasRenderer> | undefined;
  let job = 0;
  let drawing: ReturnType<typeof compileDrawing> | undefined;
  let input: { scene: Scene | (() => Scene); box: Rect; legacy?: () => string } | undefined;
  let lastSize = "";
  let media: MediaQueryList | undefined;

  function paint() {
    job = 0;
    if (!input) return;
    const { box, legacy } = input;
    const { width, height, left, top, right, bottom } = parent.getBoundingClientRect();
    if (!width || !height) return;
    const pixelRatio = view.devicePixelRatio || 1;
    // Match the bitmap to the device pixels the browser uses to composite the frame.
    const pixelWidth = Math.round(right * pixelRatio) - Math.round(left * pixelRatio);
    const pixelHeight = Math.round(bottom * pixelRatio) - Math.round(top * pixelRatio);
    const size = [width, height, pixelWidth, pixelHeight, pixelRatio].join("/");
    if (size === lastSize) return;
    lastSize = size;
    let scene: Scene;
    try {
      scene = typeof input.scene === "function" ? input.scene() : input.scene;
      input.scene = scene;
    } catch (error) {
      options.onError?.(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    try {
      if (view.location && new URLSearchParams(view.location.search).get("renderer") === "svg")
        throw new Error("SVG renderer requested");
      drawing ??= compile(scene, box);
      renderer ??= createCanvasRenderer(canvas);
      const scale = Math.min(width / box[2], height / box[3]);
      const artwork = options.decorate?.(drawing, scale) ?? drawing;
      renderer.render(artwork, {
        width: options.contain ? box[2] * scale : pixelWidth / pixelRatio,
        height: options.contain ? box[3] * scale : pixelHeight / pixelRatio,
        pixelRatio,
      });
      fallback.style.display = "none";
      canvas.style.display = "block";
      parent.dataset.renderer = "canvas";
      delete parent.dataset.rendererError;
    } catch (error) {
      try {
        const markup = legacy?.() ?? renderScene(scene, box);
        fallback.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(markup.toWellFormed());
      } catch (fallbackError) {
        options.onError?.(fallbackError instanceof Error ? fallbackError : new Error(String(fallbackError)));
        return;
      }
      canvas.style.display = "none";
      fallback.style.display = "block";
      parent.dataset.renderer = "svg";
      parent.dataset.rendererError = String(error);
    }
  }

  function schedule() {
    if (!job) job = view.requestAnimationFrame(paint);
  }

  function onDensityChange() {
    media?.removeEventListener("change", onDensityChange);
    media = view.matchMedia(`(resolution: ${view.devicePixelRatio}dppx)`);
    media.addEventListener("change", onDensityChange);
    schedule();
  }

  function onContextChange(event: Event) {
    event.preventDefault();
    lastSize = "";
    schedule();
  }

  const observer = new view.ResizeObserver(schedule);
  observer.observe(parent);
  onDensityChange();
  canvas.addEventListener("contextlost", onContextChange);
  canvas.addEventListener("contextrestored", onContextChange);
  return {
    update(scene: Scene | (() => Scene), box: Rect, legacy?: () => string) {
      input = { scene, box, legacy };
      drawing = undefined;
      lastSize = "";
      schedule();
    },
    destroy() {
      view.cancelAnimationFrame(job);
      observer.disconnect();
      media?.removeEventListener("change", onDensityChange);
      canvas.removeEventListener("contextlost", onContextChange);
      canvas.removeEventListener("contextrestored", onContextChange);
      renderer?.dispose();
      canvas.remove();
      fallback.remove();
    },
  };
}
