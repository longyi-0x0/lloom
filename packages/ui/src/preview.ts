import { resolveStateLayers } from "@lonyi/lloom-core";
import type { Document } from "@lonyi/lloom-core";
import { renderPlan, stackedFrames } from "@lonyi/lloom-renderer-svg";
import type { RenderResult } from "@lonyi/lloom-renderer-svg";
import { mountOrbit } from "./orbit.js";

export interface LayerStack {
  width: number;
  height: number;
  layers: readonly { name: string; markup: string }[];
}

export interface ComponentPreview extends RenderResult {
  stack?: LayerStack;
}

export function renderComponentPreview(document: Document, state?: string): ComponentPreview {
  const composite = renderPlan(document, { state });
  const layers = resolveStateLayers(document, state) ?? document.layers.filter(layer => !layer.portal);
  if (layers.length < 2) return composite;
  const { bounds: [, , width, height], markups } = stackedFrames(document, layers.map(layer => [layer]), {
    frameLayers: layers,
  });
  return { ...composite, stack: { width, height, layers: layers.map(({ name }, index) => ({ name, markup: markups[index] })) } };
}

export function createSvgImage(document: DocumentType, markup: string, label = "") {
  const image = document.createElement("img");
  image.alt = label;
  image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(markup.toWellFormed());
  return image;
}

type DocumentType = HTMLElement["ownerDocument"];

export function mountLayerStack(container: HTMLElement, stack: LayerStack, label: string) {
  const document = container.ownerDocument;
  const stage = document.createElement("div");
  stage.className = "lloom-layer-stack";
  stage.tabIndex = 0;
  stage.setAttribute("role", "group");
  stage.setAttribute("aria-label", label);
  stage.style.setProperty("--lloom-layer-ratio", String(stack.width / stack.height));
  const scene = document.createElement("div");
  scene.className = "lloom-layer-stack-scene";
  for (const [index, layer] of stack.layers.entries()) {
    const plane = createSvgImage(document, layer.markup, layer.name);
    plane.draggable = false;
    plane.style.setProperty("--lloom-layer-depth", String(0.5 - index / Math.max(1, stack.layers.length - 1)));
    scene.append(plane);
  }
  stage.append(scene);
  container.append(stage);
  const orbit = mountOrbit(stage, { active: () => true, initial: { tilt: 24, rotation: -12 } });
  stage.addEventListener("keydown", event => orbit.handleKey(event));
  return {
    reset: orbit.reset,
    destroy() {
      orbit.destroy();
      stage.remove();
    },
  };
}
