export function mountCanvasControls(rail: HTMLElement, host: HTMLElement,
  zoom: (factor: number) => void, fit: () => void,
) {
  const dom = host.ownerDocument;
  const group = dom.createElement("div");
  group.className = "rw-canvas-controls";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "画布缩放");
  rail.append(group);

  function button(parent: HTMLElement, text: string, label: string, action: () => void) {
    const control = dom.createElement("button");
    control.type = "button";
    control.textContent = text;
    control.title = label;
    control.setAttribute("aria-label", label);
    control.onclick = action;
    parent.append(control);
    return control;
  }

  button(group, "+", "放大", () => zoom(1.25));
  button(group, "−", "缩小", () => zoom(1 / 1.25));
  const scale = button(host, "", "适应画布", fit);
  scale.className = "rw-canvas-scale";
  return { group, scale };
}
