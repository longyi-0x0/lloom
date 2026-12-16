import type { LayerStack } from "./preview.js";
import { mountOrbit } from "./orbit.js";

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
