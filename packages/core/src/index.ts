import runtime from "./runtime.cjs";

export type * from "./types.js";

export const {
  readDocument, readDocuments, readSourceRegions, writeDocument, replaceRegion, isInstance, mergeEditedVisible, scrubStates,
  address, part, bounds, geometryBounds, locate, referenceMap, inspect, read, outline, query, check,
  resolveStateId, resolveStateLayers, resolveEvents, revision, proposePatch, icons, connectorPoints, layoutRegion, layoutInstance,
} = runtime;
