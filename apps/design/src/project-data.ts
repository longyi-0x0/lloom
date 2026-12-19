import { part, readDocuments, readSourceRegions, type Document, type DocumentOptions } from "@lonyi/lloom-core";
import { annotation, projectViewport, resolveProjectViewport, projectSizeResolver, readDesignProject, type DesignProject, type Viewport } from "../../design-project.cjs";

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
  device: string;
  entry: boolean;
  areas: ArtboardContent[];
}

export interface ProjectIndex {
  config: DesignProject;
  boards: Artboard[];
  diagnostics: string[];
  sizes: Map<string, DocumentOptions>;
}

export function indexProject(files: ProjectFiles, source: string): ProjectIndex {
  const config = readDesignProject(source);
  const resolveRegionSize = projectSizeResolver(config.surfaces);
  const diagnostics = new Set<string>();
  for (const [name, device] of Object.entries(config.surfaces)) {
    if (device.background && !projectSvg(files, device.background))
      diagnostics.add(`「${name}」的背景 SVG 无法读取：${device.background}`);
  }
  const boards = new Map<string, Artboard>();
  const sizes = new Map<string, DocumentOptions>();
  const resolveImport: NonNullable<DocumentOptions["resolveImport"]> = (path, importer) => {
    if (!/^\.\.?\//.test(path)) return;
    const id = new URL(path, importer).href;
    if (!id.startsWith(base)) return;
    const source = files.sources.get(assetPath(id));
    if (source !== undefined) return { id, source };
  };
  for (const [path, source] of files.sources) {
    const options: DocumentOptions = {
      id: assetId(path), resolveImport, resolveRegionSize,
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
          reference = projectViewport(document);
          if (reference) content = resolveProjectViewport(config.surfaces, reference);
        } catch (error) {
          diagnostics.add(`${at} · ${document.id} ${error instanceof Error ? error.message : String(error)}`);
          continue;
        }
        const device = reference?.surface ?? "";
        const name = reference?.name ?? "default";
        const binding = reference?.name ? `${device}/${name}` : device;
        if (content && !document.inheritedSize && (content.width !== document.width || content.height !== document.height))
          diagnostics.add(`${at} · ${document.id} 使用显式尺寸 ${document.width} × ${document.height}，视口「${binding}」为 ${content.width} × ${content.height}。移除显式尺寸即可继承。`);
        const key = JSON.stringify([page, device]);
        const previous = boards.get(key);
        const duplicate = previous?.areas.find(area => area.name === name);
        if (duplicate) {
          diagnostics.add(`${at} · 「${page}」的${device ? `视口「${binding}」` : "通用画板"}重复，首次声明在 ${duplicate.path}:${duplicate.line}。`);
          continue;
        }
        const entry = !!document.annotations?.some(item => !item.conditional && item.name === "entry");
        const viewport = config.surfaces[device]?.viewportMode === "full" ? undefined : content;
        const area = { name, document, path, line, viewport };
        if (previous) {
          previous.areas.push(area);
          previous.entry ||= entry;
        } else boards.set(key, { ...area, page, device, entry, areas: [area] });
      }
    } catch (error) {
      diagnostics.add(path + " · " + (error instanceof Error ? error.message : String(error)));
    }
  }
  for (const board of boards.values()) {
    const order = Object.keys(config.surfaces[board.device]?.viewports ?? {});
    board.areas.sort((first, second) => order.indexOf(first.name) - order.indexOf(second.name));
    Object.assign(board, board.areas.find(area => area.name === "default") ?? board.areas[0]);
  }
  const order = new Map(Object.keys(config.surfaces).map((device, index) => [device, index]));
  const pages = [...new Set([...boards.values()].map(board => board.page))];
  const result = pages.flatMap(page => [...boards.values()].filter(board => board.page === page)
    .sort((first, second) => (order.get(first.device) ?? -1) - (order.get(second.device) ?? -1)));
  for (const [surface, transitions] of Object.entries(config.flows)) {
    const surfacePages = new Map(result.filter(board => board.device === surface)
      .map(board => [board.page, board]));
    for (const { from, to, event } of transitions) {
      const origin = surfacePages.get(from);
      if (!origin || !surfacePages.has(to)) {
        diagnostics.add(`「${surface}」的跳转「${from} → ${to}」引用了未绑定到此 Surface 的页面。`);
      } else if (event && !origin.areas.some(area => area.document.events?.some(binding =>
        event === (binding.alias ?? (binding.target ? binding.target + "." + part(binding.type) : binding.type))))) {
        diagnostics.add(`「${surface}」的页面「${from}」未声明流程事件「${event}」。`);
      }
    }
  }
  return { config, boards: result, diagnostics: [...diagnostics], sizes };
}
