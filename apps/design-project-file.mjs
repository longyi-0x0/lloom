import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";

export function findProjectConfig(file) {
  let folder = dirname(file);
  for (;;) {
    const config = resolve(folder, "lloom.design.json");
    if (existsSync(config)) return config;
    const parent = dirname(folder);
    if (parent === folder) return;
    folder = parent;
  }
}
