export interface ObjectSchema {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
  oneOf?: { required: string[] }[];
  additionalProperties?: boolean;
}

export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: ObjectSchema;
  readonly outputSchema: ObjectSchema;
  readonly annotations?: { readOnlyHint: boolean; destructiveHint?: boolean; openWorldHint: boolean };
}

export type ToolValue = string | number | boolean | null | ToolValue[] | ToolObject;
export type ToolObject = { [key: string]: ToolValue };
export type ToolHandler = (input: ToolObject) => ToolObject | Promise<ToolObject>;

export class ToolRegistry {
  private readonly tools = new Map<string, { definition: ToolDefinition; execute: ToolHandler }>();

  register(definition: ToolDefinition, execute: ToolHandler): void {
    if (this.tools.has(definition.name)) throw new Error("Tool already registered: " + definition.name);
    this.tools.set(definition.name, { definition, execute });
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name)?.definition;
  }

  list(): ToolDefinition[] {
    return Array.from(this.tools.values(), ({ definition }) => definition);
  }

  async invoke(name: string, input: ToolObject): Promise<ToolObject> {
    const tool = this.tools.get(name);
    if (!tool) throw new Error("Unknown tool: " + name);
    return tool.execute(input);
  }
}

const string = { type: "string" };
const number = { type: "number" };
const file = { type: "string", minLength: 1, description: "Local .lloom path. Use an absolute path when possible." };
const target = { type: "string", minLength: 1, description: "Reuse the exact target from outline or query, e.g. Panel.Main.card. Anonymous elements use @index and can shift after edits." };
const proposalId = { type: "string", minLength: 1, description: "Session-scoped ID returned by propose. Use instead of file when previewing." };
const rectangle = { type: "array", items: number, minItems: 4, maxItems: 4 };
const localReadOnly = { readOnlyHint: true, openWorldHint: false };

function object(properties: ObjectSchema["properties"], required: string[]): ObjectSchema {
  return { type: "object", properties, required, additionalProperties: false };
}

const operationNames = ["update", "svg", "insert", "replace", "remove", "move", "state", "extract"];
const index = { type: "integer", minimum: 0 };
const source = { type: "string", description: "lloom source" };

function operation(op: string, properties: ObjectSchema["properties"] = {}, required: string[] = []) {
  return object({ op: { const: op }, target, ...properties }, ["op", "target", ...required]);
}

const operations = {
  type: "array",
  minItems: 1,
  maxItems: 100,
  description: "Operations run in order against the result of the preceding operation. Coordinates use design units.",
  items: {
    oneOf: [
      operation("update", {
        set: { type: "object", description: "Field names depend on the target type. Null removes an override.", additionalProperties: { type: ["string", "number", "null"] } },
        dx: { ...number, description: "Horizontal displacement in design units" },
        dy: { ...number, description: "Vertical displacement in design units" },
      }),
      operation("svg", { before: { ...string, description: "A unique exact match in the target SVG" }, text: string }, ["before", "text"]),
      operation("insert", { source, index: { ...index, description: "Zero-based position. Omit to append." } }, ["source"]),
      operation("replace", { source }, ["source"]),
      operation("remove"),
      operation("move", { to: target, index }, ["to"]),
      operation("state", {
        id: string, name: string, layers: { description: "Layer IDs in bottom-to-top order. Null deletes the state.", type: ["array", "null"], items: string },
      }, ["id", "layers"]),
      operation("extract", { start: index, count: { ...index, minimum: 1 }, name: string, id: string }, ["start", "count", "name", "id"]),
    ],
  },
};

const outputPath = { ...string, minLength: 1 };
const galleryStates = { enum: ["default", "all"] };
const state = { ...string, minLength: 1 };
const viewport = { enum: ["visible", "design"] };
const layoutSize = {
  width: { ...number, exclusiveMinimum: 0, description: "Override the Region layout width." },
  height: { ...number, exclusiveMinimum: 0, description: "Override the Region layout height." },
};
const layoutChecks = ["overlap", "spacing", "alignment", "occlusion", "text-overflow"];
const guideTopic = { enum: ["project", "design", "composition", "editing", "verification"] };
const annotation = { type: "object", properties: {
  name: string, argument: { type: ["string", "object"] }, conditional: { type: "boolean" },
}, required: ["name"], additionalProperties: false };
const stateDescription = object({
  id: string, name: string, default: { const: true }, layers: { type: "array", items: string },
  annotations: { type: "array", items: annotation },
}, ["id", "name", "layers"]);
const eventDescription = { type: "object", properties: {
  type: string, target: string, state: string, alias: string,
  annotations: { type: "array", items: annotation },
}, required: ["type"], additionalProperties: false };

const outlineRow = object({
  target,
  type: string,
  coords: { type: "array", items: number },
  characters: index,
  name: string,
  description: string,
  annotations: { type: "array", items: annotation },
  elements: index,
  size: { type: "array", items: number, minItems: 2, maxItems: 2 },
  layers: index,
  states: { type: "array", items: string },
  via: string,
}, ["target"]);

const diagnosticRows = { type: "array", items: object({
  target, warning: string, code: string, severity: { enum: ["warning"] }, box: rectangle,
}, ["target", "warning"]) };

export const toolDefinitions = {
  guide: {
    name: "lloom.guide",
    description: "Get a single-file starter or one bundled reference. Use project for lloom.design.json, @setState and event-driven page flows, design for UI review, composition for DSL, default state and on events, editing for scoped patches, verification for batch previews.",
    annotations: localReadOnly,
    inputSchema: object({ topic: guideTopic }, []),
    outputSchema: {
      ...object({
        repository: string,
        syntax: string,
        examples: string,
        skill: string,
        starterSource: { ...string, description: "Complete UTF-8 example with a screen, reusable component, states and Gallery groups." },
        steps: { type: "array", items: string },
        topic: guideTopic,
        reference: { ...string, description: "Bundled Markdown for the requested topic." },
      }, ["repository", "syntax", "examples"]),
      oneOf: [{ required: ["starterSource", "steps"] }, { required: ["topic", "reference"] }],
    },
  },
  check: {
    name: "lloom.check",
    annotations: localReadOnly,
    description: "Check layout diagnostics for a file or an unsaved proposal. When given a target, check its containing Region.",
    inputSchema: object({ file, proposalId, target, ...layoutSize }, []),
    outputSchema: object({
      revision: string,
      rows: diagnosticRows,
    }, ["revision", "rows"]),
  },
  outline: {
    name: "lloom.outline",
    annotations: localReadOnly,
    description: "List Regions, layers and named elements. Reuse returned targets and revision for inspect and propose. A target selects its containing Region.",
    inputSchema: object({ file, target, depth: { ...index, maximum: 5, description: "Default 1. Use 2 to include anonymous elements and expand instances." } }, ["file"]),
    outputSchema: object({
      revision: string,
      rows: { type: "array", items: outlineRow },
    }, ["revision", "rows"]),
  },
  inspect: {
    name: "lloom.inspect",
    annotations: localReadOnly,
    description: "Read properties, content, bounds and references. Inspect a Region for its states, default flag and event declarations. Optionally read DSL source in chunks.",
    inputSchema: object({ file, target, sourceOffset: { ...index, description: "Omit for properties only. Start at 0 and repeat with nextOffset." } }, ["file", "target"]),
    outputSchema: object({
      revision: string,
      object: object({
        target, type: string, coords: { type: "array", items: number }, characters: index,
        name: string, description: string,
        annotations: { type: "array", items: annotation },
        elements: index, size: { type: "array", items: number, minItems: 2, maxItems: 2 }, layers: index,
        states: { type: "array", items: { oneOf: [string, stateDescription] } },
        via: string, definitionReferences: index, sites: { type: "array", items: string },
        events: { type: "array", items: eventDescription },
        props: { type: "object", additionalProperties: { type: ["string", "number", "object"] } },
        minSize: { type: "array", items: { type: ["number", "null"] }, minItems: 2, maxItems: 2 },
        maxSize: { type: "array", items: { type: ["number", "null"] }, minItems: 2, maxItems: 2 },
        attrs: { type: "object", additionalProperties: { type: ["string", "number", "object"] } },
        content: { type: ["string", "number", "object"] }, bounds: { ...rectangle },
        definition: string, sharedBy: index,
      }, ["target"]),
      source: string,
      nextOffset: { type: ["integer", "null"] },
    }, ["revision", "object"]),
  },
  query: {
    name: "lloom.query",
    annotations: localReadOnly,
    description: "Find elements including anonymous ones. Combine filters for scope, type, name, bounding area and state.",
    inputSchema: object({
      file, target, type: string, name: { ...string, description: "Case-sensitive substring of id, type, text content or layer name" },
      area: { ...rectangle, description: "[x, y, width, height] in layer coordinates. Matches intersecting bounds." },
      state: { ...string, description: "State ID. With a target, use a state of its containing Region." },
    }, ["file"]),
    outputSchema: object({ revision: string, rows: { type: "array", items: outlineRow } }, ["revision", "rows"]),
  },
  render: {
    name: "lloom.render",
    annotations: localReadOnly,
    description: "Render a file or unsaved proposal. Omit state to preview the Region's default state, falling back to ordinary layers. Compare selected or all states on a common frame. Choose png for a visual preview or svg for markup (default).",
    inputSchema: object({
      file, proposalId, target,
      ...layoutSize,
      state: { ...string, description: "State ID for the selected Region. Do not combine with a layer or element target." },
      states: {
        description: "State IDs in comparison order, or all for declaration order. Use a Region target or omit it for the entry Region. Cannot be combined with state.",
        oneOf: [
          { type: "array", items: { type: "string", minLength: 1 }, minItems: 1, uniqueItems: true },
          { const: "all" },
        ],
      },
      offset: { ...index, description: "Comparison offset (default 0). To continue, pass nextOffset from the previous page with the same state selection." },
      pageSize: { ...index, minimum: 1, maximum: 16, description: "States per comparison page (default 4)." },
      viewport: { enum: ["visible", "design"], description: "Visible content bounds or the design viewport." }, format: { enum: ["svg", "png"] },
    }, []),
    outputSchema: object({
      markup: string, width: number, height: number,
      comparison: object({
        target, total: index, offset: index, nextOffset: { type: ["integer", "null"] },
        baseline: { ...string, description: "ID of the first state in the full selection" },
        panels: { type: "array", items: object({
          id: string, name: string,
          layers: { type: "array", items: string, description: "Active layer IDs in bottom-to-top order" },
          addedLayers: { type: "array", items: string },
          removedLayers: { type: "array", items: string },
          reordered: { type: "boolean", description: "Whether shared layers have a different relative order than the baseline" },
        }, ["id", "name", "layers", "addedLayers", "removedLayers", "reordered"]) },
      }, ["target", "total", "offset", "nextOffset", "baseline", "panels"]),
    }, ["width", "height"]),
  },
  renderSource: {
    name: "lloom.render_source",
    annotations: localReadOnly,
    description: "Render a self-contained lloom source string without reading or writing a design file. Regions must declare their sizes.",
    inputSchema: object({
      source,
      target: { ...target, description: "Region path. Defaults to the first Region." },
      state,
      ...layoutSize,
      viewport,
      format: { enum: ["svg", "png"] },
    }, ["source"]),
    outputSchema: object({
      markup: string, width: number, height: number,
      target, state: { type: ["string", "null"] },
      diagnostics: diagnosticRows,
    }, ["width", "height", "target", "state", "diagnostics"]),
  },
  gallery: {
    name: "lloom.gallery",
    annotations: localReadOnly,
    description: "List locally declared @gallery Regions and their states. Optionally render a page as a contact sheet.",
    inputSchema: object({
      file, proposalId, group: string, states: galleryStates, offset: index,
      pageSize: { ...index, minimum: 1, maximum: 16 }, format: { enum: ["svg", "png"] },
    }, []),
    outputSchema: object({
      rows: { type: "array", items: object({
        target, name: string, group: { type: "array", items: string }, state,
        states: { type: "array", items: object({ id: string, name: string }, ["id", "name"]) },
      }, ["target", "name", "group", "states"]) },
      total: index, nextOffset: { type: ["integer", "null"] },
      markup: string, width: number, height: number,
    }, ["rows", "total", "nextOffset"]),
  },
  export: {
    name: "lloom.export",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    description: "On request, write PNG, SVG, or offline Gallery HTML to new local files. For batch image export use targets gallery and an existing outputDir.",
    inputSchema: object({
      file, proposalId, format: { enum: ["png", "svg", "gallery"] }, output: outputPath, outputDir: outputPath,
      target, state, states: galleryStates, targets: { const: "gallery" }, group: string, viewport,
      scale: { ...number, exclusiveMinimum: 0, maximum: 4 },
    }, ["format"]),
    outputSchema: object({
      files: { type: "array", items: object({ path: string, target, state, width: number, height: number }, ["path"]) },
    }, ["files"]),
  },
  analyze: {
    name: "lloom.analyze",
    annotations: localReadOnly,
    description: "Inspect bounding boxes and layout issues in a Region and optional state. Text measurements and occlusion are approximate.",
    inputSchema: object({
      file, proposalId, target, state,
      checks: { type: "array", items: { enum: layoutChecks }, uniqueItems: true },
      minimumGap: { ...number, minimum: 0 },
      ignore: { type: "array", items: { type: "array", items: target, minItems: 2, maxItems: 2 } },
      offset: index, pageSize: { ...index, minimum: 1, maximum: 100 },
    }, []),
    outputSchema: object({
      target, state, total: index, nextOffset: { type: ["integer", "null"] },
      rows: { type: "array", items: object({
        type: { enum: layoutChecks }, targets: { type: "array", items: target },
        boxes: { type: "array", items: rectangle }, distance: number,
      }, ["type", "targets", "boxes"]) },
    }, ["target", "total", "nextOffset", "rows"]),
  },
  layout: {
    name: "lloom.layout",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    description: "Prepare a proposal to align elements or distribute them by a fixed or even gap. Targets must share one layer.",
    inputSchema: object({
      file, baseRevision: string, operation: { enum: ["align", "distribute"] },
      targets: { type: "array", items: target, minItems: 2, maxItems: 100, uniqueItems: true },
      edge: { enum: ["left", "center", "right", "top", "middle", "bottom"] },
      direction: { enum: ["horizontal", "vertical"] }, gap: { ...number, minimum: 0 },
      includeSource: { type: "boolean" },
    }, ["file", "baseRevision", "operation", "targets"]),
    outputSchema: object({
      baseRevision: string, proposalId, after: string,
      summary: { type: "array", items: object({ op: { const: "update" }, target }, ["op", "target"]) },
    }, ["baseRevision", "summary"]),
  },
  icons: {
    name: "lloom.icons",
    annotations: localReadOnly,
    description: "List built-in icon names or search for a name to use in an icon element.",
    inputSchema: object({ query: string }, []),
    outputSchema: object({ names: { type: "array", items: string } }, ["names"]),
  },
  propose: {
    name: "lloom.propose",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    description: "Validate 1–100 ordered edits without writing the file. Use the revision and exact targets from outline, inspect or query. Preview the proposal with check or render.",
    inputSchema: object({ file, baseRevision: string, operations, includeSource: { type: "boolean", description: "Return the complete proposed source when true." } }, ["file", "baseRevision", "operations"]),
    outputSchema: object({
      baseRevision: string,
      proposalId,
      after: string,
      summary: { type: "array", items: object({ op: { enum: operationNames }, target }, ["op", "target"]) },
    }, ["baseRevision", "summary"]),
  },
  apply: {
    name: "lloom.apply",
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    description: "Write an existing proposal to its original file after the user authorizes the edit. Rejects changed files or imports. A successful proposal can only be applied once.",
    inputSchema: object({ proposalId }, ["proposalId"]),
    outputSchema: object({ file, revision: string }, ["file", "revision"]),
  },
} satisfies Record<string, ToolDefinition>;
