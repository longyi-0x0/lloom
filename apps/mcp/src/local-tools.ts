import { createHash, randomUUID } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import {
  check, icons, inspect, locate, outline, part, proposePatch, query, read, readDocument, revision,
  type Document, type DocumentOptions, type PatchInput, type Rectangle,
} from "@lonyi/lloom-core";
import { renderPlan, type RenderOptions } from "@lonyi/lloom-renderer-svg";
import { ToolRegistry, toolDefinitions, type ToolObject } from "@lonyi/lloom-tools";
import { findProjectConfig } from "../../design-project-file.mjs";
import { projectSizeResolver, readDesignProject } from "../../design-project.cjs";
import { exportDesign, galleryPage } from "./gallery.js";
import { analyzeLayout, layoutOperations } from "./layout.js";

const repository = "https://github.com/longyi-0x0/lloom";

const maxBytes = 8 * 1024 * 1024;
const isDocumentFile = (file: string) => file.toLowerCase().endsWith(".lloom");
const diagnosticCodes = new Map([
  ["入口未引用", "unused-region"],
  ["超出画布", "out-of-bounds"],
  ["非等比缩放", "non-uniform-scale"],
]);

function readFile(file: string) {
  const info = statSync(file);
  if (!info.isFile() || info.size > maxBytes) throw new Error("Expected a regular design file up to 8 MiB.");
  const data = readFileSync(file);
  if (data.length > maxBytes) throw new Error("Design file exceeds 8 MiB.");
  return data.toString("utf8");
}

function designPath(input: string) {
  if (!isDocumentFile(input)) throw new Error("Expected a .lloom path.");
  const file = realpathSync(input);
  if (!isDocumentFile(file)) throw new Error("Expected a .lloom file.");
  return file;
}

async function load(file: string, source = readFile(file)) {
  const dependencies = new Map<string, string>();
  let resolveSize: ReturnType<typeof projectSizeResolver> | undefined;
  const options: DocumentOptions = {
    id: file,
    resolveRegionSize(region, moduleId) {
      if (!resolveSize) {
        const config = findProjectConfig(file);
        const configSource = config && readFile(config);
        const surfaces = configSource === undefined ? undefined : readDesignProject(configSource).surfaces;
        if (config !== undefined && configSource !== undefined) dependencies.set(config, configSource);
        resolveSize = projectSizeResolver(surfaces);
      }
      return resolveSize(region, moduleId);
    },
    resolveImport(specifier, importer) {
      if (!/^\.\.?\//.test(specifier) || !isDocumentFile(specifier))
        throw new Error("Expected a relative .lloom import: " + specifier);
      const id = designPath(resolve(dirname(importer), specifier));
      let imported = dependencies.get(id);
      if (imported === undefined) {
        imported = readFile(id);
        dependencies.set(id, imported);
      }
      return { id, source: imported };
    },
  };
  const document = readDocument(source, undefined, options);
  const rootRevision = await revision(source);
  const documentRevision = dependencies.size
    ? createHash("sha256").update(JSON.stringify([rootRevision, [...dependencies].sort()])).digest("hex").slice(0, 24)
    : rootRevision;
  return { file, source, options, document, rootRevision, revision: documentRevision };
}

function renderComparison(document: Document, input: ToolObject) {
  const { target, viewport, width: layoutWidth, height: layoutHeight } = input as RenderOptions;
  const { r, l } = locate(document, target ?? part(document.id));
  if (l || input.state !== undefined) throw new Error("Compare states of a Region without a single-state or layer/element selection.");
  const byId = new Map(r.states.map(state => [state.id, state]));
  const ids = input.states === "all" ? [...byId.keys()] : input.states as string[];
  if (!ids.length) throw new Error("This Region has no states to compare.");
  if (new Set(ids).size !== ids.length) throw new Error("State IDs must be unique.");
  const states = ids.map(id => {
    const state = byId.get(id);
    if (!state) throw new Error("Unknown state for " + part(r.id) + ": " + id);
    return state;
  });
  const offset = (input.offset as number | undefined) ?? 0;
  const size = (input.pageSize as number | undefined) ?? 4;
  if (offset >= states.length) throw new Error("Comparison offset exceeds the selected states.");
  const baseline = states[0];
  const baselineLayers = new Set(baseline.layers);
  const panels = states.slice(offset, offset + size).map(({ id, name, layers }) => {
    const active = new Set(layers);
    const shared = layers.filter(layer => baselineLayers.has(layer));
    const originalOrder = baseline.layers.filter(layer => active.has(layer));
    return {
      id, name, layers,
      addedLayers: layers.filter(layer => !baselineLayers.has(layer)),
      removedLayers: baseline.layers.filter(layer => !active.has(layer)),
      reordered: shared.some((layer, index) => layer !== originalOrder[index]),
    };
  });
  const { markup, width, height } = renderPlan(document, {
    target, viewport, width: layoutWidth, height: layoutHeight, states: ids, statePage: { offset, size },
  });
  return {
    markup, width, height,
    comparison: {
      target: part(r.id), total: states.length, offset, baseline: baseline.id, panels,
      nextOffset: offset + size < states.length ? offset + size : null,
    },
  };
}

export function createLocalToolRegistry() {
  const registry = new ToolRegistry();
  const proposals = new Map<string, { file: string; baseRevision: string; source: string }>();
  const saving = new Set<string>();

  function getProposal(id: string) {
    const proposal = proposals.get(id);
    if (!proposal) throw new Error("Unknown or expired proposal. Generate a new proposal.");
    return proposal;
  }

  async function assertCurrent(proposal: ReturnType<typeof getProposal>) {
    if (designPath(proposal.file) !== proposal.file || (await load(proposal.file)).revision !== proposal.baseRevision)
      throw new Error("The file or an import changed. Read the latest revision and generate a new proposal.");
  }

  async function preview(input: ToolObject) {
    const file = input.file as string | undefined;
    const id = input.proposalId as string | undefined;
    if (file !== undefined && id === undefined) return load(designPath(file));
    if (id === undefined || file !== undefined) throw new Error("Provide exactly one of file or proposalId.");
    const proposal = getProposal(id);
    await assertCurrent(proposal);
    return load(proposal.file, proposal.source);
  }

  registry.register(toolDefinitions.guide, () => ({
    repository,
    syntax: repository + "/tree/main/docs/syntax",
    examples: repository + "/tree/main/examples",
    starterSource: `@gallery("Screens")
region TaskBoard "Release tasks" (640, 380) {
  layer Details {
    rect panel (372, 108, 244, 240) { fill: #ffffff radius: 16 }
    text heading (392, 146) "Review copy" { size: 20 weight: 700 color: #172b30 }
    text owner (392, 177) "Owner · Design" { size: 14 color: #4b6168 }
    text milestone (392, 201) "Milestone · Release" { size: 14 color: #4b6168 }
  }
  layer Header {
    text heading (24, 56) "Release tasks" { size: 32 weight: 700 color: #172b30 }
    text caption (24, 82) "2 tasks for the next release" { size: 15 color: #4b6168 }
  }
  layer Tasks {
    TaskCard review (24, 108, 328, 80) { title: "Review copy" status: "In review" }
    TaskCard preview (24, 200, 328, 80) { title: "Check previews" status: "To do" }
  }
  layer Background {
    rect canvas (0, 0, 640, 380) { fill: #edf3f2 }
  }
  state Overview { Background Tasks Header }
  state Selected "Task selected" { Background Tasks Header Details }
}

@gallery("Components")
region TaskCard "Task card" (328, 80) {
  prop title = "Task title"
  prop status = "To do"
  layer Content {
    rect surface (0, 0, 328, 80) { fill: #ffffff radius: 14 }
    text heading (20, 34) title { size: 18 weight: 600 color: #172b30 }
    text caption (20, 58) status { size: 14 color: #435e65 }
  }
}
`,
    steps: [
      "Save starterSource as a UTF-8 .lloom file. The first Region is the entry. Compose screens from reusable Regions, and use prop values to customize each instance.",
      "Use layers for content that shares a stacking order. A state lists its visible layers from bottom to top. The TaskBoard states share the same task cards and header.",
      "Use @gallery or @gallery(\"Group\") to show screens and components in Gallery. Import named Regions or Tokens from relative .lloom paths when multiple files share them.",
      "Use gallery for a paged catalog and contact sheets, analyze for layout checks, and layout to generate alignment or distribution proposals.",
      "Use icons to discover built-in icon names. Use connector with from and to anchors to join named elements in the same layer or group.",
      "Use check with the file path to parse the document and find layout warnings. Rectangle coordinates are x, y, width, height. Text y is its baseline.",
      "Use render with format png to inspect the layout. Pass target TaskBoard and states all to compare Overview and Selected, then render TaskCard to inspect the component in isolation.",
      "For an existing file, use outline or inspect to get its revision and exact targets. Use propose, then check and render the returned proposalId before applying an authorized edit.",
      "Share a link to the editable .lloom file as the default design deliverable. Users can open it in the lloom extension for VS Code or in Design Web, or browse annotated Regions in Gallery. Use render for visual verification and export PNG, SVG or standalone Gallery HTML when requested.",
    ],
  }));
  registry.register(toolDefinitions.outline, async input => {
    const { document, revision } = await load(designPath(input.file as string));
    return { revision, rows: outline(document, { target: input.target as string, depth: input.depth as number }).map(row => ({ ...row })) };
  });
  registry.register(toolDefinitions.inspect, async (input): Promise<ToolObject> => {
    const { document, revision } = await load(designPath(input.file as string));
    const target = input.target as string;
    const { states, ...properties } = inspect(document, target);
    const object = { ...properties, ...(states && { states: states.map(state => typeof state === "string" ? state : { ...state }) }) };
    if (input.sourceOffset === undefined) return { revision, object };
    const { source, nextOffset } = read(document, { target, offset: input.sourceOffset as number });
    return { revision, object, source, nextOffset };
  });
  registry.register(toolDefinitions.query, async input => {
    const { document, revision } = await load(designPath(input.file as string));
    const { target, type, name, area, state } = input as {
      target?: string; type?: string; name?: string; area?: Rectangle; state?: string;
    };
    if (state && target && !locate(document, target).r.states.some(item => item.id === state))
      throw new Error("The target Region does not define state " + state);
    return { revision, rows: query(document, { target, type, name, area, state }).map(row => ({ ...row })) };
  });
  registry.register(toolDefinitions.check, async input => {
    const { document, revision } = await preview(input);
    const { target, width, height } = input as RenderOptions;
    const rows = check(document, target, { width, height }).map(row => ({
      ...row, code: diagnosticCodes.get(row.warning) ?? "layout-warning", severity: "warning",
    }));
    return { revision, rows };
  });
  registry.register(toolDefinitions.render, async (input): Promise<ToolObject> => {
    const { document } = await preview(input);
    if (input.states !== undefined) return renderComparison(document, input);
    if (input.offset !== undefined || input.pageSize !== undefined)
      throw new Error("Pagination requires states.");
    const { target, state, viewport, width: layoutWidth, height: layoutHeight } = input as RenderOptions;
    const { markup, width, height } = renderPlan(document, { target, state, viewport, width: layoutWidth, height: layoutHeight });
    return { markup, width, height };
  });
  registry.register(toolDefinitions.gallery, async input => {
    const { document, source } = await preview(input);
    return galleryPage(document, source, input);
  });
  registry.register(toolDefinitions.export, async input => {
    const { document, source } = await preview(input);
    return exportDesign(document, source, input);
  });
  registry.register(toolDefinitions.analyze, async input => {
    const { document } = await preview(input);
    return analyzeLayout(document, input);
  });
  registry.register(toolDefinitions.icons, input => ({
    names: Object.keys(icons).filter(name => name.includes(String(input.query ?? "").toLowerCase().trim())),
  }));
  registry.register(toolDefinitions.propose, async input => {
    const current = await load(designPath(input.file as string));
    if (input.baseRevision !== current.revision)
      throw new Error("The revision changed. Read the latest revision and generate a new proposal.");
    const { after, summary } = await proposePatch({
      source: current.source,
      baseRevision: current.rootRevision,
      operations: input.operations as PatchInput["operations"],
    }, undefined, current.options);
    if (Buffer.byteLength(after) > maxBytes) throw new Error("Proposed source exceeds 8 MiB.");
    const proposalId = randomUUID();
    proposals.set(proposalId, { file: current.file, baseRevision: current.revision, source: after });
    if (proposals.size > 8) {
      const oldest = proposals.keys().next();
      if (!oldest.done) proposals.delete(oldest.value);
    }
    return { proposalId, baseRevision: current.revision, summary, ...(input.includeSource ? { after } : {}) };
  });
  registry.register(toolDefinitions.layout, async input => {
    const current = await load(designPath(input.file as string));
    if (current.revision !== input.baseRevision) throw new Error("The revision changed. Read the latest revision and generate a new proposal.");
    const operations = layoutOperations(current.document, input);
    if (!operations.length) throw new Error("The requested layout operation produces no changes.");
    return registry.invoke(toolDefinitions.propose.name, {
      file: current.file, baseRevision: current.revision, operations, includeSource: input.includeSource,
    });
  });
  registry.register(toolDefinitions.apply, async input => {
    const id = input.proposalId as string;
    const proposal = getProposal(id);
    const { file, source } = proposal;
    if (saving.has(file)) throw new Error("This file is already being saved.");
    saving.add(file);
    let temporary: string | undefined;
    try {
      await assertCurrent(proposal);
      const updated = await load(file, source);
      temporary = await mkdtemp(join(dirname(file), ".lloom-"));
      const nextFile = join(temporary, "updated.lloom");
      await writeFile(nextFile, source, { flag: "wx", mode: statSync(file).mode & 0o777 });
      await assertCurrent(proposal);
      await rename(nextFile, file);
      proposals.delete(id);
      return { file, revision: updated.revision };
    } finally {
      saving.delete(file);
      if (temporary) await rm(temporary, { recursive: true, force: true });
    }
  });
  return registry;
}
