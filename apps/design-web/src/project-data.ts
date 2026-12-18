import { readDocuments, readSourceRegions, type Document, type DocumentOptions } from "@lonyi/lloom-core";
import { annotation, projectSizeResolver, readDesignProject, type DesignProject } from "../../design-project.cjs";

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

export interface Artboard {
  page: string;
  device: string;
  entry: boolean;
  path: string;
  line: number;
  document: Document;
}

export interface ProjectIndex {
  config: DesignProject;
  boards: Artboard[];
  diagnostics: string[];
  sizes: Map<string, DocumentOptions>;
}

export function indexProject(files: ProjectFiles, source: string): ProjectIndex {
  const config = readDesignProject(source);
  const resolveRegionSize = projectSizeResolver(config.devices);
  const diagnostics = new Set<string>();
  for (const [name, device] of Object.entries(config.devices)) {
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
        const device = annotation(document, "device") ?? "";
        const preset = config.devices[device];
        if (device && !preset) {
          diagnostics.add(`${at} · ${document.id} 引用未声明的设备「${device}」。`);
          continue;
        }
        const content = preset?.viewport ?? preset;
        if (content && !document.inheritedSize)
          diagnostics.add(`${at} · ${document.id} 使用显式尺寸 ${document.width} × ${document.height}，设备「${device}」的内容区为 ${content.width} × ${content.height}。移除显式尺寸即可继承。`);
        const key = JSON.stringify([page, device]);
        const previous = boards.get(key);
        if (previous) {
          diagnostics.add(`${at} · 「${page}」的${device || "通用"}画板重复，首次声明在 ${previous.path}。`);
          continue;
        }
        const entry = !!document.annotations?.some(item => !item.conditional && item.name === "entry");
        boards.set(key, { page, device, document, entry, path, line });
      }
    } catch (error) {
      diagnostics.add(path + " · " + (error instanceof Error ? error.message : String(error)));
    }
  }
  const order = new Map(Object.keys(config.devices).map((device, index) => [device, index]));
  const pages = [...new Set([...boards.values()].map(board => board.page))];
  const result = pages.flatMap(page => [...boards.values()].filter(board => board.page === page)
    .sort((first, second) => (order.get(first.device) ?? -1) - (order.get(second.device) ?? -1)));
  return { config, boards: result, diagnostics: [...diagnostics], sizes };
}
