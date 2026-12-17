import { writeFile, unlink } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { part, readSourceRegions, type Document } from "@lonyi/lloom-core";
import { renderPlan, type RenderOptions } from "@lonyi/lloom-renderer-svg";
import { Resvg } from "@resvg/resvg-js";
import type { ToolObject } from "@lonyi/lloom-tools";

const namespace = "http://www.w3.org/2000/svg";
const escape = (value: string) => value.replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]!));
const svgUrl = (markup: string) => "data:image/svg+xml;base64," + Buffer.from(markup, "utf8").toString("base64");

interface GalleryEntry {
  target: string;
  name: string;
  group: string[];
  states: { id: string; name: string }[];
  state?: string;
}

function entries(document: Document, source: string, input: ToolObject, allStates: boolean): GalleryEntry[] {
  const localIds = new Set(readSourceRegions(source).map(region => region.id));
  const filter = (input.group as string | undefined)?.split("/").map(segment => segment.trim());
  return document.regions.flatMap(region => {
    if (!localIds.has(region.id)) return [];
    const annotations = region.annotations?.filter(annotation => annotation.name === "gallery") ?? [];
    if (!annotations.length) return [];
    const target = part(region.id);
    const argument = annotations[0].argument;
    const group = typeof argument === "string" ? argument.split("/").map(segment => segment.trim()) : [];
    if (annotations.length > 1 || (argument !== undefined && typeof argument !== "string") || group.some(segment => !segment))
      throw new Error("Invalid @gallery annotation on " + target);
    if (filter && !filter.every((segment, index) => group[index] === segment)) return [];
    const states = region.states.map(({ id, name }) => ({ id, name }));
    const row = { target, name: region.name ?? region.id, group, states };
    return allStates && states.length ? states.map(state => ({ ...row, state: state.id })) : [row];
  });
}

function galleryTitle(entry: GalleryEntry) {
  const state = entry.states.find(item => item.id === entry.state);
  return state ? entry.name + " · " + state.name : entry.name;
}

export function galleryPage(document: Document, source: string, input: ToolObject): ToolObject {
  const all = entries(document, source, input, input.states === "all");
  const offset = (input.offset as number | undefined) ?? 0;
  const pageSize = (input.pageSize as number | undefined) ?? 8;
  const rows = all.slice(offset, offset + pageSize);
  const metadata = { rows: rows.map(row => ({ target: row.target, name: row.name, group: row.group, states: row.states, ...(row.state && { state: row.state }) })), total: all.length, nextOffset: offset + rows.length < all.length ? offset + rows.length : null };
  if (input.format === undefined || !rows.length) return metadata;
  const columns = Math.min(3, rows.length);
  const width = columns * 332 + 12;
  const height = Math.ceil(rows.length / columns) * 234 + 12;
  const tiles = rows.map((row, index) => {
    const { markup } = renderPlan(document, { target: row.target, state: row.state });
    const x = 12 + (index % columns) * 332;
    const y = 12 + Math.floor(index / columns) * 234;
    return `<svg x="${x}" y="${y}" width="320" height="222"><rect width="320" height="222" rx="8" fill="#fff"/><image x="8" y="8" width="304" height="182" href="${svgUrl(markup)}"/><text x="12" y="210" font-family="sans-serif" font-size="14" fill="#183746">${escape(galleryTitle(row))}</text></svg>`;
  });
  const markup = `<svg xmlns="${namespace}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#edf2fa"/>${tiles.join("")}</svg>`;
  return { ...metadata, markup, width, height };
}

function galleryHtml(document: Document, rows: GalleryEntry[]) {
  const regions = new Map<string, GalleryEntry[]>();
  for (const row of rows) regions.set(row.target, [...(regions.get(row.target) ?? []), row]);
  const sections = [...regions.values()].map(states => {
    const first = states[0];
    const previews = states.map(row => {
      const { markup, width, height } = renderPlan(document, { target: row.target, state: row.state });
      const title = escape(galleryTitle(row));
      return `<figure><img loading="lazy" width="${width}" height="${height}" src="${svgUrl(markup)}" alt="${title}"><figcaption>${title}</figcaption></figure>`;
    });
    return `<section><h2>${escape([...first.group, first.name].join(" / "))}</h2><div class="previews">${previews.join("")}</div></section>`;
  });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>lloom Gallery</title><style>body{font:1rem system-ui;margin:2rem auto;padding:0 1rem;max-width:80rem;background:#edf2fa;color:#183746}section{margin:2rem 0}.previews{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(22rem,100%),1fr));gap:1rem}figure{margin:0;padding:1rem;border-radius:.75rem;background:#fff}img{display:block;max-width:100%;height:auto;margin:auto}figcaption{padding-top:.75rem}</style></head><body><h1>lloom Gallery</h1>${sections.join("")}</body></html>`;
}

function outputFile(output: ToolObject[string], extensions: string[]) {
  if (typeof output !== "string" || !extensions.includes(extname(output).toLowerCase()))
    throw new Error("Expected an output path ending in " + extensions.join(" or "));
  return resolve(output);
}

export async function exportDesign(document: Document, source: string, input: ToolObject): Promise<ToolObject> {
  const isGallery = input.format === "gallery";
  const batch = input.targets === "gallery";
  if ((isGallery || batch) && (input.target !== undefined || input.state !== undefined))
    throw new Error("Gallery export selects Regions by @gallery. Use group to filter them.");
  if (!isGallery && !batch && (input.group !== undefined || input.states !== undefined))
    throw new Error("Group and states are available for Gallery exports.");
  if (input.scale !== undefined && input.format !== "png") throw new Error("Scale applies to PNG exports.");
  if (isGallery && input.viewport !== undefined) throw new Error("Gallery HTML uses the visible viewport.");
  const rows = isGallery || batch ? entries(document, source, input, input.states === "all" || (isGallery && input.states === undefined)) : [];
  if ((isGallery || batch) && !rows.length) throw new Error("No matching @gallery Regions.");
  if (batch && (isGallery || input.output !== undefined || typeof input.outputDir !== "string"))
    throw new Error("Batch image export requires outputDir instead of output.");
  if (!batch && input.outputDir !== undefined) throw new Error("Use outputDir with targets gallery.");
  if (isGallery) {
    const path = outputFile(input.output, [".html", ".htm"]);
    await writeFile(path, galleryHtml(document, rows), { flag: "wx" });
    return { files: [{ path }] };
  }
  const extension = "." + input.format;
  const selections = batch ? rows : [{ target: input.target as string | undefined, state: input.state as string | undefined }];
  const files: ToolObject[] = [];
  try {
    for (const [index, selection] of selections.entries()) {
      const target = selection.target;
      const state = selection.state;
      const path = batch
        ? join(resolve(input.outputDir as string), `${index + 1}-${target!.replace(/[^a-z0-9_-]/gi, "_")}${extension}`)
        : outputFile(input.output, [extension]);
      const { markup, width, height } = renderPlan(document, { target, state, viewport: input.viewport as RenderOptions["viewport"] });
      if (input.format === "png") {
        const scale = (input.scale as number | undefined) ?? 1;
        const rasterWidth = Math.max(1, Math.round(width * scale));
        if (rasterWidth > 8192 || height * scale > 8192) throw new Error("PNG dimensions exceed 8192 pixels.");
        const png = new Resvg(markup, { fitTo: { mode: "width", value: rasterWidth } }).render();
        await writeFile(path, png.asPng(), { flag: "wx" });
        files.push({ path, ...(target && { target }), ...(state && { state }), width: png.width, height: png.height });
      } else {
        await writeFile(path, markup, { flag: "wx" });
        files.push({ path, ...(target && { target }), ...(state && { state }), width, height });
      }
    }
  } catch (error) {
    await Promise.allSettled(files.map(file => unlink(file.path as string)));
    throw error;
  }
  return { files };
}
