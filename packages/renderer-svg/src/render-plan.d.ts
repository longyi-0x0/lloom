import type { Document } from "@lonyi/lloom-core";
import type { RenderOptions, RenderResult } from "./types.js";

export function renderPlan(document: Document, options?: RenderOptions, selection?: {
  regionId?: string; stateId?: string;
}): RenderResult;
