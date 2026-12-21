import type { SvgValidator } from "@lonyi/lloom-extension-api";
import type {
  Document, DocumentOptions, Element, Layer, ObjectDescription, PatchInput, PatchProposal,
  Rectangle, Reference, Region, RegionInput, ResolvedEvent, SourceRegion, Value,
} from "./types.js";

export function readDocument(source: string, regionId?: string, options?: DocumentOptions): Document;
export function readDocuments(source: string, options?: DocumentOptions): Document[];
export function readSourceRegions(source: string): SourceRegion[];
export function layoutRegion(region: Document, width: number, height: number, path?: string): Document;
export function layoutRegion(region: Region, width: number, height: number, path?: string): Region;
export function resolveSlot(region: Region, item: Element, fills?: Element["fills"]): Element & { inline?: Region };
export function layoutInstance(region: Region, instance: Element, path?: string): Region;
export function writeDocument(document: RegionInput | Document | { regions: Region[] }, options?: DocumentOptions): string;
export function replaceRegion(source: string, definition: string, options?: DocumentOptions): { id: string; after: string };
export function isInstance(element: Pick<Element, "type">): boolean;
export function mergeEditedVisible(document: Document, stateId: string | undefined, editedTopFirst: Layer[]): Document;
export function scrubStates(states: Region["states"], layerIds: Set<string>): Region["states"];
export function part(id: string): string;
export function address(region: Region, layer?: Layer, element?: Element, index?: number): string;
export function bounds(element: Element): Rectangle | undefined;
export function geometryBounds(element: Element): Rectangle | undefined;
export const icons: Readonly<Record<string, string>>;
type Point = [number, number];
export function connectorPoints(element: Element, siblings: Map<string, Element>, getBounds: typeof geometryBounds):
  { start: Point; end: Point; controlA?: Point; controlB?: Point; elbows?: Point[] } | undefined;
export function locate(document: Document, target: string): {
  path: string; r: Region; l?: Layer; e?: Element; node: Region | Layer | Element; list: (Region | Layer | Element)[]; index: number;
};
export function referenceMap(document: Document): {
  definitions: { id: string; width: number; height: number; layers: number }[];
  references: Reference[];
};
export function inspect(document: Document, target: string): Omit<ObjectDescription, "states"> & {
  definitionReferences: number; sites: string[]; states?: Region["states"] | string[];
  events?: Region["events"];
  props?: Region["props"]; minSize?: Region["minSize"]; maxSize?: Region["maxSize"]; attrs?: Element["attrs"]; content?: Value; bounds?: Rectangle;
  slots?: Record<string, string | null>; fills?: Record<string, string | { elements: number }>; slot?: true;
  definition?: string; sharedBy?: number;
};
export function read(document: Document, options: { target: string; offset?: number }): {
  target: string; source: string; nextOffset: number | null;
};
export function outline(document: Document, options: { target?: string; depth?: number }): ObjectDescription[];
export function query(document: Document, options: {
  target?: string; type?: string; name?: string; area?: Rectangle; state?: string;
}): ObjectDescription[];
export function check(document: Document, target?: string, size?: { width?: number; height?: number }): { target: string; warning: string; box?: Rectangle }[];
export function resolveStateId(region: Region, stateId?: string): string | undefined;
export function resolveStateLayers(region: Region, stateId?: string): Layer[] | null;
export function resolveEvents(region: Region, stateId?: string): ResolvedEvent[];
export function revision(source: string): Promise<string>;
export function proposePatch(input: PatchInput, validateSvg?: SvgValidator, documentOptions?: DocumentOptions): Promise<PatchProposal>;
