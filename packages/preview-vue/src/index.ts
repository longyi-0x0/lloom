import { createApp, h, type Component, type VNodeChild } from "vue";
import type { Args, PreviewInput, PreviewOptions, PreviewRender } from "@lonyi/lloom-preview/sdk";

type ComponentArgs<C> = C extends new (...args: any[]) => { $props: infer Props }
  ? Props : C extends (props: infer Props, ...args: any[]) => unknown ? Props : Args;
type DirectPreview<C extends Component> = PreviewOptions<ComponentArgs<C>, VNodeChild> & {
  component: C;
  render?: never;
};
type RenderPreview<A extends Args> = PreviewOptions<A, VNodeChild> & {
  render: PreviewRender<A, VNodeChild>;
  component?: never;
};

export type Preview<A extends Args = Args> = DirectPreview<Component> | RenderPreview<A>;

export function definePreview<C extends Component>(preview: DirectPreview<C>): DirectPreview<C>;
export function definePreview<A extends Args>(preview: RenderPreview<A>): RenderPreview<A>;
export function definePreview(preview: Preview): Preview {
  return preview;
}

export function defineSetup(setup: {
  wrap?: (children: VNodeChild) => VNodeChild;
  configure?: (app: ReturnType<typeof createApp>) => void;
}) {
  return setup;
}

/** @internal Browser adapter. */
export function mountPreview(
  element: HTMLElement, preview: Preview, input: PreviewInput<Args, VNodeChild>,
  render: PreviewRender<Args, VNodeChild> | undefined, setup?: ReturnType<typeof defineSetup>,
) {
  const app = createApp({
    render() {
      const node = render ? render(input) : h(preview.component!, input.args);
      return setup?.wrap ? setup.wrap(node) : node;
    },
  });
  app.config.errorHandler = error => { throw error; };
  setup?.configure?.(app);
  app.mount(element);
  return () => app.unmount();
}
