import type { Rectangle } from "@lonyi/lloom-core";

export interface RenderOptions {
  width?: number;
  height?: number;
  viewport?: "visible" | "design";
  target?: string;
  area?: Rectangle;
  labels?: boolean;
  state?: string;
  states?: string[];
  statePage?: { offset: number; size: number };
  layers?: string[];
  tiles?: boolean;
}

export interface RenderResult {
  markup: string;
  width: number;
  height: number;
  legend?: string[];
  hasPortals?: boolean;
}
