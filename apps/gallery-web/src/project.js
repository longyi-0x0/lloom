import { readDocuments, readSourceRegions, resolveStateLayers } from "@lonyi/lloom-core";
import { stackedFrames } from "@lonyi/lloom-renderer-svg";

import { renderComponentPreview } from "@lonyi/lloom-ui";

const root = "https://gallery.invalid/project/";
const fileUrl = (path, base = root) => new URL(path.split("/").map(encodeURIComponent).join("/"), base).href;
const lineAt = (source, offset) => source.slice(0, offset).split("\n").length;

function parseGalleryAnnotation(region) {
  const matches = (region.annotations ?? []).filter(item => item.name === "gallery");
  if (!matches.length) return undefined;
  if (matches.length > 1) throw new Error("重复注解 @gallery");
  const { argument } = matches[0];
  if (argument === undefined) return [];
  const path = argument.split("/").map(segment => segment.trim());
  if (path.some(segment => !segment)) throw new Error("@gallery 路径段不能为空");
  return path;
}

export const ignoredDirectory = name => name === ".git" || name === "node_modules";
export const isRegionFile = name => name.toLowerCase().endsWith(".lloom");

export function scanProject(files, readErrors = []) {
  const diagnostics = [...readErrors];
  const components = [];
  const designFiles = files.filter(file => isRegionFile(file.path));
  const modules = new Map(designFiles.map(file => [fileUrl(file.path), { path: file.path, source: file.source }]));
  for (const file of modules.values()) {
    try {
      file.regions = readSourceRegions(file.source);
    } catch (error) {
      const line = Number(/^第(\d+)行/.exec(error.message)?.[1]) || undefined;
      diagnostics.push({ path: file.path, line, message: error.message });
    }
  }

  function resolveImport(specifier, importer) {
    if (specifier.startsWith("/")) return;
    const id = fileUrl(specifier, importer);
    const file = modules.get(id);
    if (file && !file.regions) throw new Error("依赖文件有语法错误：" + file.path);
    if (file) return { id, source: file.source };
  }

  for (const [id, { path, source, regions }] of modules) {
    if (!regions) continue;
    let documents;
    let problem;
    try {
      documents = new Map(readDocuments(source, { id, resolveImport }).map(doc => [doc.id, doc]));
    } catch (error) {
      problem = error.message;
      diagnostics.push({ path, message: problem });
    }
    for (const region of regions) {
      let group;
      try {
        group = parseGalleryAnnotation(region);
      } catch (error) {
        diagnostics.push({ path, line: lineAt(source, region.range[0]), message: error.message });
        continue;
      }
      if (!group) continue;
      const doc = documents?.get(region.id);
      const [start, end] = region.range;
      const line = lineAt(source, start);
      const component = {
        id: region.id,
        name: region.name ?? region.id,
        path,
        group,
        description: region.description,
        width: doc?.width,
        height: doc?.height,
        line,
        source: source.slice(start, end),
        problem,
        states: region.states.map(state => ({
          id: state.id,
          name: state.name,
          firstLine: lineAt(source, state.range[0]),
          lastLine: lineAt(source, state.range[1] - 1),
        })),
      };
      if (doc) {
        for (const item of component.states.length ? component.states : [component]) {
          try {
            item.preview = renderComponentPreview(doc, item === component ? undefined : item.id);
          } catch (error) {
            item.problem = error.message;
            diagnostics.push({ path, line: item.firstLine ?? line, message: error.message });
          }
        }
        if (component.states.length === 2 && component.states.every(state => state.preview) &&
            component.states.some(state => state.preview.hasPortals)) {
          const { bounds: [, , width, height], markups } =
            stackedFrames(doc, component.states.map(state => resolveStateLayers(doc, state.id)));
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
