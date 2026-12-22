import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const previewDistribution = "dist/lloom-preview";
export interface PreviewBundle {
  directory: string;
  revision: string;
  css: boolean;
}

interface PackedPreview {
  module: string;
  name: string;
  design: string;
  sdk: "@lonyi/lloom-react" | "@lonyi/lloom-vue";
  states: string[];
  line: number;
  revision: string;
  css: boolean;
}

function isEntry(value: unknown): value is PackedPreview {
  if (value === null || typeof value !== "object") return false;
  const entry = value as Partial<PackedPreview>;
  return typeof entry.module === "string" && /\.lloom\.tsx?$/.test(entry.module) &&
    !/[\\:\0]/.test(entry.module) && entry.module.split("/").every(part => part && part !== "." && part !== "..") &&
    typeof entry.name === "string" && !!entry.name &&
    typeof entry.design === "string" && !!entry.design &&
    ["@lonyi/lloom-react", "@lonyi/lloom-vue"].includes(entry.sdk ?? "") &&
    Array.isArray(entry.states) && entry.states.every(state => typeof state === "string") &&
    Number.isInteger(entry.line) && entry.line! > 0 &&
    typeof entry.revision === "string" && /^[a-f0-9]{64}$/.test(entry.revision) &&
    typeof entry.css === "boolean";
}

export function readPreviewDistribution(root: string) {
  const directory = join(root, previewDistribution);
  const index = join(directory, "index.json");
  if (!existsSync(index)) return [];
  const value = JSON.parse(readFileSync(index, "utf8"));
  if (value?.schemaVersion !== 1 || !Array.isArray(value.entries) || !value.entries.every(isEntry))
    throw new Error("Invalid generated Preview index: " + index);
  return (value.entries as PackedPreview[]).map(({ module, revision, css, ...entry }) => ({
    ...entry, module, file: join(root, module), bundle: { directory, revision, css },
  }));
}
