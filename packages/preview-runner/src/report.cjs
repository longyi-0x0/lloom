const { readFile, writeFile } = require("node:fs/promises");
const { digest } = require("@lonyi/lloom-preview");
const { join } = require("node:path");
const { renderPlan } = require("@lonyi/lloom-renderer-svg");

function preview(document, size, state) {
  if (!document) return undefined;
  try {
    return renderPlan(document, { ...size, state: state ?? undefined });
  } catch {
    return undefined;
  }
}

function frameId(row) {
  return digest([row.design, row.state, row.snapshot, row.candidate?.id]);
}

async function galleryHtml(index, cases, output, snapshot) {
  const [script, css] = await Promise.all([
    readFile(join(__dirname, "report-view.js"), "utf8"),
    readFile(join(__dirname, "report-view.css"), "utf8"),
  ]);
  const components = index.components.map(component => ({
    id: component.region,
    name: component.name,
    path: component.path,
    group: component.group,
    description: component.description,
    source: component.source,
    line: component.line,
    ...component.size,
    problem: component.problem,
    snapshotId: snapshot && digest(component.design),
    preview: preview(component.document, component.size, null),
    states: component.states.filter(state => state.id !== null).map(state => ({
      ...state, preview: preview(component.document, component.size, state.id),
    })),
  }));
  const key = row => JSON.stringify([row.design, row.target, row.state]);
  const executed = new Map(cases.map(row => [key(row), row]));
  const inventory = index.cases.map(row => executed.get(key(row)) ?? { ...row, execution: "not-run" });
  const rows = await galleryRows(index.components, inventory, output, !output && !snapshot);
  const data = JSON.stringify({
    catalog: { components, diagnostics: index.diagnostics.map(issue => ({ ...issue, path: issue.file })) },
    cases: rows, live: !output && !snapshot, snapshot,
  }).replaceAll("<", "\\u003c");
  const title = output ? "验收报告" : snapshot ? "快照画廊" : "实时预览";
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,"><title>lloom ${title}</title><style>${css.replace(/<\/style/gi, "<\\/style")}</style></head>
<body><main id="gallery"></main><script type="application/json" id="gallery-data">${data}</script>
<script>${script.replace(/<\/script/gi, "<\\/script")}</script></body></html>
`;
}

async function galleryRows(components, rows, output, withLive = false) {
  const pathOf = new Map(components.map(component => [component.design, component]));
  return Promise.all(rows.map(async row => {
    const { path, region } = pathOf.get(row.design);
    const images = row.visual && Object.fromEntries(await Promise.all(Object.entries(row.visual.images).map(
      async ([name, file]) => [name, "data:image/png;base64," + (await readFile(join(output, file))).toString("base64")],
    )));
    const candidate = row.candidate;
    const live = withLive && candidate && {
      url: "frame/" + frameId(row), source: candidate.id, sdk: candidate.sdk,
    };
    return { path, region, live, state: row.state, target: row.target, execution: row.execution, mapping: row.mapping,
      error: row.error, play: row.play, visual: row.visual, behavior: row.behavior, geometry: row.geometry, constraints: row.constraints, images };
  }));
}

async function writeGallery(output, index, cases) {
  const file = join(output, "gallery.html");
  await writeFile(file, await galleryHtml(index, cases, output));
  return file;
}

module.exports = { writeGallery, galleryHtml, galleryRows, frameId };
