import { readDocuments, readSourceRegions, resolveStateLayers } from "@lonyi/lloom-core";
import { stackedFrames } from "@lonyi/lloom-renderer-svg";

import type { Annotation, Document, DocumentOptions, RegionSizeResolver, SourceRegion } from "@lonyi/lloom-core";
import { buildRegionPreview, type LayerStack } from "./preview.js";

export interface GalleryPreview {
  width: number;
  height: number;
  markup: string;
  hasPortals?: boolean;
  stack?: LayerStack;
}

export interface GalleryState {
  default?: true;
  annotations?: readonly Annotation[];
  id: string;
  name: string;
  firstLine?: number;
  lastLine?: number;
  preview?: GalleryPreview;
  comparison?: GalleryPreview;
  problem?: string;
}

export interface GalleryComponent {
  annotations?: readonly Annotation[];
  id: string;
  name: string;
  path: string;
  group: readonly string[];
  description?: string;
  width?: number;
  height?: number;
  line: number;
  source: string;
  problem?: string;
  preview?: GalleryPreview;
  states: readonly GalleryState[];
}

export interface GalleryDiagnostic {
  path: string;
  line?: number;
  message: string;
}

export interface GalleryCatalog {
  components: readonly GalleryComponent[];
  diagnostics: readonly GalleryDiagnostic[];
}

export interface GalleryFile {
  path: string;
  source: string;
  dependency?: true;
}

const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);

const root = "https://gallery.invalid/project/";
const fileUrl = (path: string, base = root) => new URL(path.split("/").map(encodeURIComponent).join("/"), base).href;
const lineAt = (source: string, offset: number) => source.slice(0, offset).split("\n").length;

function parseGalleryAnnotation(region: SourceRegion) {
  const matches = (region.annotations ?? []).filter(item => !item.conditional && item.name === "gallery");
  if (!matches.length) return undefined;
  if (matches.length > 1) throw new Error("重复注解 @gallery");
  const { argument } = matches[0];
  if (argument === undefined) return [];
  if (typeof argument !== "string") throw new Error("@gallery 参数必须是分组路径字符串");
  const path = argument.split("/").map(segment => segment.trim());
  if (path.some(segment => !segment)) throw new Error("@gallery 路径段不能为空");
  return path;
}

export const isRegionFile = (name: string) => name.toLowerCase().endsWith(".lloom");

export function scanProject(files: readonly GalleryFile[], readErrors: readonly GalleryDiagnostic[] = [],
  options: {
    resolveRegionSize?: RegionSizeResolver;
    conditions?: DocumentOptions["conditions"];
    include?: (region: SourceRegion, path: string) => boolean;
  } = {}): GalleryCatalog {
  const diagnostics = [...readErrors];
  const components: GalleryComponent[] = [];
  const modules = new Map<string, GalleryFile & { regions?: SourceRegion[] }>();
  for (const file of files) {
    if (isRegionFile(file.path)) modules.set(fileUrl(file.path), { ...file });
  }
  for (const file of modules.values()) {
    try {
      file.regions = readSourceRegions(file.source);
    } catch (error) {
      const message = messageOf(error);
      const line = Number(/^第(\d+)行/.exec(message)?.[1]) || undefined;
      diagnostics.push({ path: file.path, line, message });
    }
  }

  function resolveImport(specifier: string, importer: string) {
    if (specifier.startsWith("/")) return;
    const id = fileUrl(specifier, importer);
    const file = modules.get(id);
    if (file && !file.regions) throw new Error("依赖文件有语法错误：" + file.path);
    if (file) return { id, source: file.source };
  }

  for (const [id, { path, source, regions, dependency }] of modules) {
    if (!regions || dependency) continue;
    let documents: Map<string, Document> | undefined;
    let problem;
    try {
      const { resolveRegionSize } = options;
      documents = new Map(readDocuments(source, {
        id, resolveImport, conditions: options.conditions,
        resolveRegionSize: resolveRegionSize && ((region, moduleId) => resolveRegionSize(region, modules.get(moduleId)!.path)),
      }).map(doc => [doc.id, doc]));
    } catch (error) {
      problem = messageOf(error);
      diagnostics.push({ path, message: problem });
    }
    for (const region of regions) {
      let group;
      try {
        group = parseGalleryAnnotation(region);
      } catch (error) {
        diagnostics.push({ path, line: lineAt(source, region.range[0]), message: messageOf(error) });
        continue;
      }
      if (!group && !options.include?.(region, path)) continue;
      const doc = documents?.get(region.id);
      const condition = region.annotations?.find(item => item.conditional);
      if (condition && doc && !doc.annotations?.some(item => item.conditional &&
        item.name === condition.name && item.argument === condition.argument)) continue;
      const result = buildRegionPreview(source, region, doc, problem);
      const component: GalleryComponent = { ...result.component, path, group: group ?? [] };
      diagnostics.push(...result.diagnostics.map(issue => ({ path, ...issue })));
      if (doc) {
        if (component.states.length === 2 && component.states.every(state => state.preview) &&
            component.states.some(state => state.preview?.hasPortals)) {
          const { bounds: [, , width, height], markups } =
            stackedFrames(doc, component.states.map(state => resolveStateLayers(doc, state.id)!));
          component.states.forEach((state, index) => {
            state.comparison = { width, height, markup: markups[index] };
          });
        }
      }
      components.push(component);
    }
  }
  return { components, diagnostics };
}
