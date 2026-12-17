import { readDesignProject, readDocuments, readSourceRegions } from "@lonyi/lloom-core";
import type { DesignProject, Document, DocumentOptions, Region } from "@lonyi/lloom-core";

export const configName = "lloom.design.json";
const base = "https://design.invalid/";
const assetId = (path: string) => new URL(path.split("/").map(encodeURIComponent).join("/"), base).href;
export const assetPath = (id: string) => decodeURIComponent(new URL(id).pathname.slice(1));

export function annotation(region: Pick<Region, "annotations">, name: string) {
  const value = region.annotations?.find(item => !item.conditional && item.name === name)?.argument;
  return typeof value === "string" ? value.trim() : undefined;
}

export interface ProjectFiles {
  sources: Map<string, string>;
  overlays: Map<string, string>;
}

export interface Artboard {
  page: string;
  device: string;
  entry: boolean;
  path: string;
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
  const diagnostics = new Set<string>();
  const boards = new Map<string, Artboard>();
  const sizes = new Map<string, DocumentOptions>();
  const resolveImport: NonNullable<DocumentOptions["resolveImport"]> = (path, importer) => {
    if (!/^\.\.?\//.test(path)) return;
    const id = new URL(path, importer).href;
    if (!id.startsWith(base)) return;
    const source = files.sources.get(assetPath(id));
    if (source !== undefined) return { id, source };
  };
  const location = (source: string, offset: number, path: string) => path + ":" + source.slice(0, offset).split("\n").length;
  for (const [path, source] of files.sources) {
    const options: DocumentOptions = {
      id: assetId(path), resolveImport, devices: config.devices,
      onDeviceError(error, importer) { diagnostics.add(assetPath(importer) + " · " + error.message); },
    };
    sizes.set(path, options);
    try {
      const origins = readSourceRegions(source);
      for (const document of readDocuments(source, options)) {
        const page = annotation(document, "page");
        if (!page) continue;
        const origin = origins.find(item => item.id === document.id && (item.annotations ?? []).every(note =>
          document.annotations?.some(active => active.name === note.name && active.argument === note.argument && active.conditional === note.conditional)));
        const at = location(source, origin?.range[0] ?? 0, path);
        const device = annotation(document, "device") ?? "";
        const preset = config.devices[device];
        if (device && !preset) {
          diagnostics.add(`${at} · ${document.id} 引用未声明的设备「${device}」。`);
          continue;
        }
        if (preset && !document.inheritedSize)
          diagnostics.add(`${at} · ${document.id} 使用显式尺寸 ${document.width} × ${document.height}，设备「${device}」为 ${preset.width} × ${preset.height}。移除显式尺寸即可继承。`);
        const key = JSON.stringify([page, device]);
        const previous = boards.get(key);
        if (previous) {
          diagnostics.add(`${at} · 「${page}」的${device || "通用"}画板重复，首次声明在 ${previous.path}。`);
          continue;
        }
        const entry = !!document.annotations?.some(item => !item.conditional && item.name === "entry");
        boards.set(key, { page, device, document, entry, path });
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
