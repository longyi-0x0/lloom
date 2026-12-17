import type { ImportResolver } from "@lonyi/lloom-extension-api";

export type Value = string | number | { prop: string };
export type Rectangle = [x: number, y: number, width: number, height: number];

export interface Element {
  id?: string;
  type: string;
  coords?: number[];
  attrs?: Record<string, Value>;
  content?: Value;
  source?: string;
  elements?: Element[];
}

export interface Layer {
  portal?: Rectangle;
  id: string;
  name: string;
  annotations?: Annotation[];
  elements: Element[];
}

export interface State {
  id: string;
  name: string;
  annotations?: Annotation[];
  layers: string[];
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

export interface Region {
  id: string;
  name?: string;
  description?: string;
  annotations?: Annotation[];
  width: number;
  height: number;
  inheritedSize?: true;
  props: Record<string, Value>;
  layers: Layer[];
  states: State[];
}

export interface Document extends Region {
  conditions?: { name: string; values: string[]; selected: string }[];
  regions: Region[];
}

export interface SourceRegion extends Pick<Region, "id" | "name" | "description" | "annotations"> {
  range: [start: number, end: number];
  states: (Pick<State, "id" | "name" | "annotations"> & { range: [start: number, end: number] })[];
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

export interface DocumentOptions {
  devices?: Readonly<Record<string, Pick<ProjectDevice, "width" | "height">>>;
  onDeviceError?: (error: Error, importer: string) => void;
  inspectTokens?: (name: string, variants: ReadonlyMap<string, TokenValue>) => void;
  conditions?: Record<string, string>;
  id?: string;
  resolveImport?: ImportResolver;
}

export interface ProjectDevice {
  width: number;
  height: number;
  safeArea: { top: number; right: number; bottom: number; left: number };
  radius: number;
  overlay?: string;
  chrome?: "phone";
}

export interface DesignProject {
  name: string;
  devices: Record<string, ProjectDevice>;
}
