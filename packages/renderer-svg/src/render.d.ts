import type { Document, Layer, Rectangle } from "@lonyi/lloom-core";
import type { RenderOptions } from "./types.js";

export function stackedFrames(region: Document, selections: Layer[][], options?: Pick<RenderOptions, "viewport" | "area"> & { frameLayers?: Layer[] }): {
  bounds: Rectangle; markups: string[];
};
export function stackedMarkup(region: Document, layers?: Layer[], prefix?: string, options?: Pick<RenderOptions, "viewport">): string;
export const NAMESPACE: string;
export function renderScene(scene: import("@lonyi/lloom-scene").Scene, box?: Rectangle): string;
