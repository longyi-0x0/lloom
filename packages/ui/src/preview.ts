import { resolveStateLayers } from "@lonyi/lloom-core";
import type { Document, SourceRegion } from "@lonyi/lloom-core";
import { renderPlan, stackedFrames } from "@lonyi/lloom-renderer-svg";
import type { RenderResult } from "@lonyi/lloom-renderer-svg";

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

export function buildRegionPreview(source: string, region: SourceRegion, document?: Document, problem?: string) {
  const lineAt = (offset: number) => source.slice(0, offset).split("\n").length;
  const [start, end] = region.range;
  const line = lineAt(start);
  const diagnostics: { line: number; message: string }[] = [];
  type Item = { preview?: ComponentPreview; problem?: string };
  function render(line: number, state?: string): Item {
    if (!document) return {};
    try {
      return { preview: renderComponentPreview(document, state) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      diagnostics.push({ line, message });
      return { problem: message };
    }
  }
  const states = region.states.map(state => {
    const firstLine = lineAt(state.range[0]);
    return {
      id: state.id,
      name: state.name,
      ...(state.default && { default: true as const }),
      ...(state.annotations && { annotations: state.annotations }),
      firstLine,
      lastLine: lineAt(state.range[1] - 1),
      ...render(firstLine, state.id),
    };
  });
  const component = {
    id: region.id,
    name: region.name ?? region.id,
    ...(region.annotations && { annotations: region.annotations }),
    description: region.description,
    width: document?.width,
    height: document?.height,
    line,
    source: source.slice(start, end),
    problem,
    states,
    ...(states.length ? {} : render(line)),
  };
  return { component, diagnostics };
}
