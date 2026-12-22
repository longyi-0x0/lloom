import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  readDocuments, readSourceRegions, resolveEvents, resolveStateLayers, type Annotation, type Document,
} from "@lonyi/lloom-core";
import { projectSizeResolver, readDesignProject } from "../../../apps/design-project.cjs";
import { findProjectConfig } from "../../../apps/design-project-file.mjs";

const ignored = new Set([".git", ".lib", ".next", ".lloom-preview", ".output", "node_modules", "dist", "build", "coverage"]);
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const pathId = (root: string, file: string) => relative(root, file).split(sep).join("/");

export function files(root: string, match: (name: string) => boolean): string[] {
  return readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en")).flatMap(entry => {
    const file = join(root, entry.name);
    if (entry.isDirectory() && !ignored.has(entry.name)) return files(file, match);
    return entry.isFile() && match(entry.name) ? [file] : [];
  });
}

export function digest(contents: unknown) {
  return createHash("sha256").update(JSON.stringify(contents)).digest("hex");
}

export function splitAddress(address: string): [string, string] {
  const [file, region, extra] = address.split("#");
  if (extra !== undefined || !file?.endsWith(".lloom") || !region || region.trim() !== region ||
      /[\\?%\0]/.test(file) || /[/:]/.test(region)) throw new Error("Expected a .lloom file and one #Region ID: " + address);
  return [file, region];
}

async function resolveAddress(address: string, importer: string): Promise<[string, string]> {
  const [file, region] = splitAddress(address);
  if (/^\.\.?\//.test(file)) return [realpathSync(resolve(dirname(importer), file)), region];
  if (!/^(?:@[^/]+\/)?[^/.:][^/:]*\/.+/.test(file))
    throw new Error("Use a relative path or a public package subpath: " + address);
  const { resolve: resolveImport } = await import("import-meta-resolve");
  const resolved = resolveImport(file, pathToFileURL(importer).href);
  return [realpathSync(fileURLToPath(resolved)), region];
}

export interface Diagnostic {
  code: string;
  file: string;
  message: string;
  export?: string;
  design?: string;
  line?: number;
  target?: string;
}

export interface Declaration {
  runnerId?: string;
  name: string;
  file: string;
  line: number;
  design: string;
  states: string[];
}

export interface Candidate extends Declaration {
  id: string;
  root: string;
  module: string;
  designFile: string;
  region: string;
  implementation: ReturnType<typeof packageIdentity>;
}

function packageIdentity(file: string, stop?: string) {
  let dir = dirname(file);
  while (true) {
    const manifest = join(dir, "package.json");
    if (existsSync(manifest)) {
      const { name, version } = JSON.parse(readFileSync(manifest, "utf8"));
      return { name, version };
    }
    const parent = dirname(dir);
    if (dir === stop || dir === parent) return {};
    dir = parent;
  }
}

export interface PreviewTarget {
  name: string;
  roots: string[];
}

export interface Scope {
  packageMode?: boolean;
  designFiles?: string[];
  root: string;
  address?: string;
  targets?: PreviewTarget[];
  state?: string;
  candidate?: string;
  conditions?: Record<string, string>;
  width?: number;
  height?: number;
}

function designLoader(conditions: Scope["conditions"]) {
  const sources = new Map<string, string>();
  const configs = new Map<string, ReturnType<typeof projectSizeResolver>>();
  const documents = new Map<string, ReturnType<typeof load>>();
  function read(file: string, dependencies: Map<string, string>) {
    let source = sources.get(file);
    if (source === undefined) {
      source = readFileSync(file, "utf8");
      sources.set(file, source);
    }
    dependencies.set(file, source);
    return source;
  }
  function load(file: string) {
    const dependencies = new Map<string, string>();
    const source = read(file, dependencies);
    const declarations = readSourceRegions(source);
    try {
      const regions = readDocuments(source, {
        id: file,
        conditions,
        resolveRegionSize(region, moduleId) {
          const config = findProjectConfig(moduleId);
          const contents = config && read(config, dependencies);
          if (!config || contents === undefined) return projectSizeResolver()(region, moduleId);
          let size = configs.get(config);
          if (!size) {
            size = projectSizeResolver(readDesignProject(contents).platforms);
            configs.set(config, size);
          }
          return size(region, moduleId);
        },
        resolveImport(specifier, importer) {
          if (!/^\.\.?\//.test(specifier) || !specifier.endsWith(".lloom"))
            throw new Error("Expected a relative .lloom import: " + specifier);
          const id = realpathSync(resolve(dirname(importer), specifier));
          return { id, source: read(id, dependencies) };
        },
      });
      return {
        declarations, regions, source, problem: undefined,
        revision: digest([...dependencies].map(([id, content]) => [pathId(dirname(file), id), content]).sort()),
      };
    } catch (error) {
      return { declarations, regions: [], source, problem: message(error), revision: digest(source) };
    }
  }
  return (file: string) => {
    let result = documents.get(file);
    if (!result) {
      result = load(file);
      documents.set(file, result);
    }
    return result;
  };
}

const constraintNames = new Set(["layout", "behavior", "data", "motion", "a11y", "constraint"]);

function constraintsFor(doc: Document | undefined, state: string | null) {
  const result: { id: string; source: string; annotation: string; index: number; requirement: string }[] = [];
  function collect(source: string, annotations: Annotation[] | undefined) {
    let index = 0;
    for (const item of annotations ?? []) {
      if (item.conditional || !constraintNames.has(item.name) || typeof item.argument !== "string") continue;
      result.push({ id: source + ":" + index, source, annotation: item.name, index, requirement: item.argument });
      index++;
    }
  }
  if (doc) {
    collect("region", doc.annotations);
    collect("state/" + state, doc.states.find(item => item.id === state)?.annotations);
    for (const layer of resolveStateLayers(doc, state ?? undefined) ?? []) collect("layer/" + layer.id, layer.annotations);
    for (const [index, event] of resolveEvents(doc, state ?? undefined).entries()) collect("event/" + index, event.annotations);
  }
  return result;
}

export type Discover = (root: string) => { declarations: Declaration[]; diagnostics: Diagnostic[] };

export async function indexPreviews(scope: Scope, discover?: Discover) {
  const root = realpathSync(scope.root);
  const load = designLoader(scope.conditions);
  const diagnostics: Diagnostic[] = [];
  const candidates = new Map<string, Candidate[]>();
  const targets = new Map((scope.targets ?? []).map(target => [target.name, target]));
  if (targets.size !== (scope.targets?.length ?? 0)) throw new Error("Target names must be unique.");
  const requested = scope.address ? await resolveAddress(scope.address, join(root, "package.json")) : undefined;
  const entries = requested ? [requested[0]] : scope.designFiles ?? files(root, file => file.endsWith(".lloom"));
  const componentFiles = new Map<string, ReturnType<typeof load>>();
  for (const file of entries) {
    try {
      const result = load(file);
      componentFiles.set(file, result);
      if (result.problem) diagnostics.push({ file, code: "design-error", message: result.problem });
    } catch (error) {
      if (requested) throw error;
      diagnostics.push({ file, code: "design-error", message: message(error) });
    }
  }

  for (const [target, input] of targets) {
    const implementationRoots = new Set<string>();
    const available: Candidate[] = [];
    candidates.set(target, available);
    for (const inputRoot of input.roots) {
      if (!existsSync(inputRoot) || !statSync(inputRoot).isDirectory()) {
        diagnostics.push({ file: inputRoot, target, code: "missing-target", message: "Implementation directory is missing." });
        continue;
      }
      implementationRoots.add(realpathSync(inputRoot));
    }
    const discovered = new Set<string>();
    for (const implementationRoot of [...implementationRoots].sort((a, b) => b.length - a.length)) {
      if (!discover) throw new Error("Implementation roots require a discovery adapter.");
      const { declarations, diagnostics: issues } = discover(implementationRoot);
      diagnostics.push(...issues.map(issue => ({ ...issue, target })));
      for (const entry of declarations) {
        const { file } = entry;
        const key = entry.runnerId ?? JSON.stringify([file, entry.name]);
        if (discovered.has(key)) continue;
        discovered.add(key);
        try {
          // Package declarations have a stable design-root address even when the implementation moves.
          const local = !entry.design.startsWith(".") && !entry.design.startsWith("@") &&
            (!entry.design.includes("/") || existsSync(resolve(root, splitAddress(entry.design)[0])));
          const [designFile, region] = scope.packageMode || local
            ? await resolveAddress("./" + entry.design, join(root, "package.json"))
            : await resolveAddress(entry.design, file);
          if (!componentFiles.has(designFile) && (requested || entries.length)) {
            if (scope.address === entry.design) {
              const baseline = requested && packageIdentity(requested[0]);
              const selected = packageIdentity(designFile);
              diagnostics.push({ file, target, line: entry.line, export: entry.name, design: entry.design,
                code: "different-design-baseline",
                message: `Preview resolved ${designFile} (${selected.version ?? "local"}) while the selected baseline is ${requested?.[0]} (${baseline?.version ?? "local"}).` });
            }
            continue;
          }
          const design = load(designFile);
          if (design.problem || !design.regions.some(item => item.id === region))
            throw new Error(design.problem ?? "No active Region declaration: " + region);
          if (!componentFiles.has(designFile)) {
            const config = findProjectConfig(designFile);
            const designFiles = config ? files(dirname(config), name => name.endsWith(".lloom")) : [designFile];
            for (const linkedFile of designFiles) {
              try {
                const linked = load(linkedFile);
                componentFiles.set(linkedFile, linked);
                if (linked.problem) diagnostics.push({ file: linkedFile, code: "design-error", message: linked.problem });
              } catch (error) {
                diagnostics.push({ file: linkedFile, code: "design-error", message: message(error) });
              }
            }
          }
          const module = pathId(implementationRoot, file);
          const prefix = implementationRoots.size > 1 ? (pathId(root, implementationRoot) || ".") + "/" : "";
          available.push({
            ...entry, root: implementationRoot, module, id: entry.runnerId ?? prefix + module + "#" + entry.name,
            designFile, region, implementation: packageIdentity(file, implementationRoot),
          });
        } catch (error) {
          diagnostics.push({ file, target, line: entry.line, export: entry.name, design: entry.design,
            code: "invalid-design-address", message: message(error) });
        }
      }
    }
  }

  const components = [...componentFiles].flatMap(([file, data]) => {
    const seen = new Set<string>();
    const version = packageIdentity(file);
    return data.declarations.flatMap(declaration => {
      if (seen.has(declaration.id) || (requested && declaration.id !== requested[1])) return [];
      const doc = data.regions.find(region => region.id === declaration.id);
      if (!doc && !data.problem) return [];
      const qualifiers = declaration.annotations?.filter(annotation => annotation.conditional) ?? [];
      if (doc && qualifiers.some(note => !doc.annotations?.some(active =>
        active.conditional && active.name === note.name && active.argument === note.argument))) return [];
      seen.add(declaration.id);
      const design = doc ?? declaration;
      const annotations = design.annotations?.filter(item => !item.conditional && item.name === "gallery") ?? [];
      const argument = annotations[0]?.argument;
      const group = typeof argument === "string" ? argument.split("/").map(item => item.trim()) : [];
      const publicEntry = annotations.length === 1 && (argument === undefined || typeof argument === "string") && group.every(Boolean);
      if (annotations.length && !publicEntry) diagnostics.push({ file, code: "invalid-gallery", message: "Invalid @gallery for " + design.id });
      if (!requested && !publicEntry) return [];
      const path = pathId(root, file);
      const address = (scope.packageMode || path.startsWith("../") ? path : "./" + path) + "#" + design.id;
      const lineAt = (offset: number) => data.source.slice(0, offset).split("\n").length;
      const states = design.states.length ? design.states.map(item => {
        const range = declaration.states.find(state => state.id === item.id)?.range;
        return {
          id: item.id, name: item.name, default: item.default === true,
          ...(range && { firstLine: lineAt(range[0]), lastLine: lineAt(range[1]) }),
        };
      }) : [{ id: null, name: design.name ?? design.id, default: true }];
      if (scope.state !== undefined && !states.some(state => state.id === scope.state)) {
        if (requested) throw new Error("Unknown state " + scope.state + " in " + address);
        return [];
      }
      const size = doc && { width: scope.width ?? doc.width, height: scope.height ?? doc.height };
      return [{
        design: address, file, path, region: design.id, name: design.name ?? design.id, group,
        description: design.description, states, size,
        source: data.source.slice(declaration.range[0], declaration.range[1]),
        line: lineAt(declaration.range[0]), snapshot: data.revision, package: version,
        problem: data.problem, document: doc,
        candidates: Object.fromEntries([...targets.keys()].map(target => [
          target, candidates.get(target)!.filter(item => item.designFile === file && item.region === design.id),
        ])),
        checks: states.map(state => ({
          state: state.id, default: state.default,
          events: doc ? resolveEvents(doc, state.id ?? undefined) : [],
          constraints: constraintsFor(doc, state.id),
        })),
      }];
    });
  });
  if (requested && !components.length) throw new Error("No active Region declaration in " + scope.address);

  const cases = components.flatMap(component => [...targets.keys()].flatMap(target => {
    const found = component.candidates[target];
    for (const candidate of found) for (const state of candidate.states) {
      if (!component.states.some(item => item.id === state))
        diagnostics.push({ file: candidate.file, target, line: candidate.line, export: candidate.name, design: candidate.design,
          code: "unknown-state", message: "Unknown State ID: " + state });
    }
    const selected = scope.candidate ? found.filter(item => item.id === scope.candidate) : found;
    const candidate = selected.length === 1 ? selected[0] : undefined;
    return component.checks.map(check => ({
      ...check, design: component.design, snapshot: component.snapshot, target, candidate,
      mapping: selected.length > 1 ? "ambiguous"
        : !candidate ? "missing-implementation"
        : check.default || (check.state !== null && candidate.states.includes(check.state)) ? "present" : "missing-state",
    }));
  }));
  return { root, components, targets: [...targets.keys()], diagnostics, cases, implementations: [...candidates.values()].flat() };
}

/** Resolve the public catalog from the consuming project, including import-only exports. */
export async function resolveCatalog(name: string, root: string) {
  const { resolve: resolveImport } = await import("import-meta-resolve");
  return realpathSync(fileURLToPath(resolveImport(name + "/lloom.catalog.json", pathToFileURL(join(root, "package.json")).href)));
}
