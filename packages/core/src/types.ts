import type { ImportResolver } from "@lonyi/lloom-extension-api";

export type Value = string | number | { prop: string };
export type Rectangle = [x: number, y: number, width: number, height: number];
export interface CoordinateRule {
  kind: "center" | "end" | "toEnd" | "percent" | "column" | "row";
  value: number;
  token?: string;
  initial: number;
  basis: number;
}

export interface Element {
  id?: string;
  type: string;
  coords?: number[];
  coordRules?: Record<number, CoordinateRule>;
  slot?: true;
  fills?: Record<string, { elements: Element[] } | RegionFill>;
  scale?: true;
  attrs?: Record<string, Value>;
  content?: Value;
  source?: string;
  elements?: Element[];
}

export interface Layer {
  portal?: Rectangle;
  coordRules?: Record<number, CoordinateRule>;
  id: string;
  name: string;
  annotations?: Annotation[];
  elements: Element[];
}

export interface State {
  default?: true;
  id: string;
  name: string;
  annotations?: Annotation[];
  layers: string[];
}

export type EventBinding = {
  type: string;
  /** Region-relative object path, with each ID escaped by part(). Omit for the Region itself. */
  target?: string;
  state?: string;
  alias?: string;
  annotations?: Annotation[];
};

export interface ResolvedEvent extends EventBinding {
  /** Public event name after applying the optional alias. */
  name: string;
}

export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;
export interface JsonObject {
  [key: string]: JsonValue;
}

export type Annotation = {
  name: string;
  argument?: string | JsonObject;
  conditional?: boolean;
};

export type RegionFill = Pick<Element, "type" | "attrs" | "fills">;

export interface Region {
  slots?: Record<string, RegionFill | null>;
  id: string;
  name?: string;
  description?: string;
  annotations?: Annotation[];
  width: number;
  height: number;
  inheritedSize?: true;
  minSize?: [width: number | null, height: number | null];
  maxSize?: [width: number | null, height: number | null];
  col?: [columns: number, margin: number, gap: number];
  row?: [rows: number, margin: number, gap: number];
  props: Record<string, Value>;
  layers: Layer[];
  states: State[];
  events?: EventBinding[];
}

export interface Document extends Region {
  conditions?: { name: string; values: string[]; selected: string }[];
  regions: Region[];
}

export interface SourceRegion extends Pick<Region, "id" | "name" | "description" | "annotations" | "inheritedSize"> {
  range: [start: number, end: number];
  states: (Pick<State, "id" | "name" | "annotations" | "default"> & { range: [start: number, end: number] })[];
  events?: (EventBinding & { range: [start: number, end: number] })[];
}

export type RegionInput = Omit<Region, "props" | "layers"> & {
  props?: Region["props"];
  layers: (Omit<Layer, "elements"> & { elements?: Element[] })[];
};

export interface ObjectDescription {
  target: string;
  type?: string;
  coords?: number[];
  characters?: number;
  name?: string;
  description?: string;
  annotations?: Annotation[];
  elements?: number;
  size?: [number, number];
  layers?: number;
  states?: string[];
  via?: string;
}

export interface Reference {
  from: string;
  to: string;
  layer: string;
  instance: string;
  coords: number[];
  state?: string;
  target: string;
}

export type Operation =
  | { op: "update"; target: string; set?: Record<string, string | number | null>; dx?: number; dy?: number }
  | { op: "svg"; target: string; before: string; text: string }
  | { op: "insert"; target: string; source: string; index?: number }
  | { op: "replace"; target: string; source: string }
  | { op: "remove"; target: string }
  | { op: "move"; target: string; to: string; index?: number }
  | { op: "state"; target: string; id: string; name?: string; layers: string[] | null }
  | { op: "extract"; target: string; start: number; count: number; name: string; id: string };

export interface PatchInput {
  source: string;
  baseRevision: string;
  operations: Operation[];
}

export interface PatchProposal {
  baseRevision: string;
  after: string;
  summary: Pick<Operation, "op" | "target">[];
}


export type TokenValue = number | string | { [field: string]: TokenValue };

/** Called synchronously for an active declaration with no explicit size, before import names are remapped. */
export type RegionSizeResolver = (
  region: Readonly<Pick<Region, "id" | "name" | "description"> & { annotations: readonly Annotation[] }>,
  moduleId: string,
) => { width: number; height: number } | undefined;

export interface DocumentOptions {
  resolveRegionSize?: RegionSizeResolver;
  /** When provided, report and skip declarations whose size could not be resolved. */
  onRegionSizeError?: (error: Error, moduleId: string) => void;
  inspectTokens?: (name: string, variants: ReadonlyMap<string, TokenValue>) => void;
  conditions?: Record<string, string>;
  id?: string;
  resolveImport?: ImportResolver;
}
