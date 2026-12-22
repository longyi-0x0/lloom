import { isRegionFile, scanProject } from "@lonyi/lloom-ui/gallery-catalog";
import { projectSizeResolver, readDesignProject } from "../../../design-project.cjs";

const configName = "lloom.design.json";
export const ignoredDirectory = name => name === ".git" || name === "node_modules";
export const isProjectFile = name => isRegionFile(name) || name === configName;

export function scanDesignProject(files, diagnostics = [], options = {}) {
  const errors = [...diagnostics];
  const configs = new Map();
  for (const { path, source } of files) {
    if (path.split("/").at(-1) !== configName) continue;
    try {
      configs.set(path, { resolve: projectSizeResolver(readDesignProject(source).platforms) });
    } catch (error) {
      configs.set(path, { error });
      errors.push({ path, message: error.message });
    }
  }
  const missingSize = projectSizeResolver();
  return scanProject(files, errors, {
    ...options,
    resolveRegionSize(region, path) {
      const parts = path.split("/");
      parts.pop();
      for (;;) {
        const config = configs.get([...parts, configName].join("/"));
        if (config?.error) throw config.error;
        if (config) return config.resolve(region);
        if (!parts.length) return missingSize(region);
        parts.pop();
      }
    },
  });
}
