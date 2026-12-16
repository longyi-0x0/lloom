import runtime from "./runtime.cjs";

export type * from "./types.js";

export const {
  readDocument, readDocuments, readSourceRegions, writeDocument, replaceRegion, isInstance, mergeEditedVisible, scrubStates,
  address, part, bounds, locate, referenceMap, inspect, read, outline, query, check,
  resolveStateLayers, revision, proposePatch,
} = runtime;
