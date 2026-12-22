import { createElement, type ComponentProps, type ComponentType, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import type { Args, PreviewInput, PreviewOptions, PreviewRender } from "@lonyi/lloom-preview/sdk";

type Component = ComponentType<any>;

type DirectPreview<C extends Component> = PreviewOptions<ComponentProps<C>, ReactNode> & {
  component: C;
  render?: never;
};
type RenderPreview<A extends Args> = PreviewOptions<A, ReactNode> & {
  render: PreviewRender<A, ReactNode>;
  component?: never;
};

export type Preview<A extends Args = Args> = DirectPreview<Component> | RenderPreview<A>;

export function definePreview<C extends Component>(preview: DirectPreview<C>): DirectPreview<C>;
export function definePreview<A extends Args>(preview: RenderPreview<A>): RenderPreview<A>;
export function definePreview(preview: Preview): Preview {
  return preview;
}

export function defineSetup(setup: { wrap?: (children: ReactNode) => ReactNode }) {
  return setup;
}

/** @internal Browser adapter. */
export function mountPreview(
  element: HTMLElement, preview: Preview, input: PreviewInput<Args, ReactNode>,
  render: PreviewRender<Args, ReactNode> | undefined, setup?: ReturnType<typeof defineSetup>,
) {
  const root = createRoot(element);
  try {
    const node = render ? render(input) : createElement(preview.component!, input.args);
    flushSync(() => root.render(setup?.wrap ? setup.wrap(node) : node));
  } catch (error) {
    root.unmount();
    throw error;
  }
  return () => root.unmount();
}
