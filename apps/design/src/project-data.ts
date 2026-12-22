import { part, readDocuments, readSourceRegions, type Document, type DocumentOptions } from "@lonyi/lloom-core";
import { annotation, projectSpacePath, projectViewport, resolveProjectViewport, projectSizeResolver, readDesignProject, type DesignProject, type ProjectSurface, type ProjectTransition, type Viewport } from "../../design-project.cjs";

export { annotation };
export const configName = "lloom.design.json";
const base = "https://design.invalid/";
const assetId = (path: string) => new URL(path.split("/").map(encodeURIComponent).join("/"), base).href;
export const assetPath = (id: string) => decodeURIComponent(new URL(id).pathname.slice(1));
export const projectSvg = (files: ProjectFiles, path: string) =>
  files.overlays.get(assetPath(new URL(path.replaceAll("%", "%25"), base).href));

export interface ProjectFiles {
  sources: Map<string, string>;
  overlays: Map<string, string>;
  libraries?: ReadonlyMap<string, string>;
}

export interface ArtboardContent {
  name: string;
  document: Document;
  path: string;
  line: number;
  viewport?: Viewport;
}

export interface Artboard extends ArtboardContent {
  page: string;
  space: string;
  entry: boolean;
  areas: ArtboardContent[];
}

interface ProjectSpace {
  platform: string;
  surface: string;
  definition: ProjectSurface;
}

interface ArtboardTransition extends Omit<ProjectTransition, "from" | "to"> {
  from: Artboard;
  to: Artboard;
}

export interface ProjectIndex {
  config: DesignProject;
  boards: Artboard[];
  spaces: Map<string, ProjectSpace>;
  flows: Map<string, ArtboardTransition[]>;
  diagnostics: string[];
  sizes: Map<string, DocumentOptions>;
}

// Core reports the full import graph, including declarations unused by a given state.
export function projectConditions(boards: Artboard[]) {
  const groups = new Map<string, { values: Set<string>; paths: Set<string> }>();
  for (const board of boards) {
    for (const { document, path } of board.areas) {
      for (const { name, values } of document.conditions ?? []) {
        const group = groups.get(name) ?? { values: new Set<string>(), paths: new Set<string>() };
        group.paths.add(path);
        for (const value of values) group.values.add(value);
        groups.set(name, group);
      }
    }
  }
  return groups;
}

export function indexProject(files: ProjectFiles, source: string, conditions?: DocumentOptions["conditions"]): ProjectIndex {
  const config = readDesignProject(source);
  const resolveRegionSize = projectSizeResolver(config.platforms);
  const diagnostics = new Set<string>();
  const spaces = new Map<string, ProjectSpace>();
  for (const [platform, settings] of Object.entries(config.platforms)) {
    for (const [surface, definition] of Object.entries(settings.surfaces)) {
      const space = projectSpacePath(platform, surface);
      spaces.set(space, { platform, surface, definition });
      if (definition.background && !projectSvg(files, definition.background))
        diagnostics.add(`「${space}」的背景 SVG 无法读取：${definition.background}`);
    }
  }
  const boardKey = (page: string, space: string) => JSON.stringify([page, space]);
  const boards = new Map<string, Artboard>();
  const sizes = new Map<string, DocumentOptions>();
  const resolveImport: NonNullable<DocumentOptions["resolveImport"]> = (path, importer) => {
    if (!/^\.\.?\//.test(path)) return;
    const id = new URL(path, importer).href;
    if (!id.startsWith(base)) return;
    const key = assetPath(id);
    const source = files.sources.get(key) ?? files.libraries?.get(key);
    if (source !== undefined) return { id, source };
  };
  for (const [path, source] of files.sources) {
    const options: DocumentOptions = {
      id: assetId(path), resolveImport, resolveRegionSize, conditions,
      onRegionSizeError(error, moduleId) { diagnostics.add(assetPath(moduleId) + " · " + error.message); },
    };
    sizes.set(path, options);
    try {
      const origins = readSourceRegions(source);
      for (const document of readDocuments(source, options)) {
        const page = annotation(document, "page");
        if (!page) continue;
        const origin = origins.find(item => item.id === document.id && (item.annotations ?? []).every(note =>
          document.annotations?.some(active => active.name === note.name && active.argument === note.argument && active.conditional === note.conditional)));
        const line = source.slice(0, origin?.range[0] ?? 0).split("\n").length;
        const at = path + ":" + line;
        let reference;
        let content;
        try {
          reference = projectViewport(document, config.platforms);
          if (reference) content = resolveProjectViewport(config.platforms, reference);
        } catch (error) {
          diagnostics.add(`${at} · ${document.id} ${error instanceof Error ? error.message : String(error)}`);
          continue;
        }
        const space = reference ? projectSpacePath(reference.platform, reference.surface) : "";
        const name = reference?.name ?? "default";
        const binding = reference?.name ? `${space}/${name}` : space;
        if (content && !document.inheritedSize && (content.width !== document.width || content.height !== document.height))
          diagnostics.add(`${at} · ${document.id} 使用显式尺寸 ${document.width} × ${document.height}，视口「${binding}」为 ${content.width} × ${content.height}。移除显式尺寸即可继承。`);
        const key = boardKey(page, space);
        const previous = boards.get(key);
        const duplicate = previous?.areas.find(area => area.name === name);
        if (duplicate) {
          diagnostics.add(`${at} · 「${page}」的${space ? `视口「${binding}」` : "通用画板"}重复，首次声明在 ${duplicate.path}:${duplicate.line}。`);
          continue;
        }
        const entry = !!document.annotations?.some(item => !item.conditional && item.name === "entry");
        const viewport = spaces.get(space)?.definition.viewportMode === "full" ? undefined : content;
        const area = { name, document, path, line, viewport };
        if (previous) {
          previous.areas.push(area);
          previous.entry ||= entry;
        } else boards.set(key, { ...area, page, space, entry, areas: [area] });
      }
    } catch (error) {
      diagnostics.add(path + " · " + (error instanceof Error ? error.message : String(error)));
    }
  }
  for (const board of boards.values()) {
    const order = Object.keys(spaces.get(board.space)?.definition.viewports ?? {});
    board.areas.sort((first, second) => order.indexOf(first.name) - order.indexOf(second.name));
    Object.assign(board, board.areas.find(area => area.name === "default") ?? board.areas[0]);
  }
  const order = new Map([...spaces.keys()].map((device, index) => [device, index]));
  const pages = [...new Set([...boards.values()].map(board => board.page))];
  const result = pages.flatMap(page => [...boards.values()].filter(board => board.page === page)
    .sort((first, second) => (order.get(first.space) ?? -1) - (order.get(second.space) ?? -1)));
  const flows = new Map<string, ArtboardTransition[]>();
  for (const [platform, settings] of Object.entries(config.platforms)) {
    const steps: ArtboardTransition[] = [];
    flows.set(platform, steps);
    for (const step of settings.flows) {
      const from = boards.get(boardKey(step.from.page, projectSpacePath(platform, step.from.surface)));
      const to = boards.get(boardKey(step.to.page, projectSpacePath(platform, step.to.surface)));
      const origin = step.from.surface ? step.from.surface + " / " + step.from.page : step.from.page;
      const destination = step.to.surface ? step.to.surface + " / " + step.to.page : step.to.page;
      if (!from || !to) {
        diagnostics.add(`「${platform}」的跳转「${origin} → ${destination}」引用了缺失的画板。`);
        continue;
      }
      if (step.event && !from.areas.some(area => area.document.events?.some(binding =>
        step.event === (binding.alias ?? (binding.target ? binding.target + "." + part(binding.type) : binding.type))))) {
        diagnostics.add(`「${platform} / ${origin}」未声明流程事件「${step.event}」。`);
      }
      steps.push({ ...step, from, to });
    }
  }
  return { config, boards: result, spaces, flows, diagnostics: [...diagnostics], sizes };
}
