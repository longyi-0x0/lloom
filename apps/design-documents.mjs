import { projectSizeResolver, readDesignProject } from "./design-project.cjs";

const repository = new URL("../../", document.baseURI);

export const designDocuments = {
  variants: new URL("examples/canvas-variants.lloom", repository),
  panel: new URL("packages/ui/docs/panel.lloom", repository),
  vscode: new URL("apps/design/docs/vscode/project.lloom", repository),
  "vscode-gallery": new URL("apps/design/docs/vscode/file.lloom", repository),
  application: new URL("apps/design/docs/lib/project.lloom", repository),
  design: new URL("apps/design/docs/index.lloom", repository),
  gallery: new URL("apps/design/docs/web/gallery.lloom", repository),
};

const designFiles = (...names) => names.map(name => new URL(name + ".lloom", designDocuments.design));
const shared = designFiles("lib/theme", "lib/navigation", "lib/controls", "lib/shell", "lib/wave");
const studio = designFiles("lib/studio", "lib/proof");
const dependencies = new Map([
  [designDocuments.vscode.href, [...studio, ...designFiles("lib/wave", "lib/theme", "lib/navigation", "lib/controls")]],
  [designDocuments["vscode-gallery"].href, designFiles("lib/panel")],
  [designDocuments.application.href, shared],
  [designDocuments.design.href, [...shared, designDocuments.application, designDocuments.vscode, designDocuments["vscode-gallery"],
    ...studio, ...designFiles("lib/panel", "lib/events", "mobile/project", "desktop/project", "lib/design", "desktop/start", "lib/login", "desktop/login", "web/login", "codex/examples", "codex/browser", "codex/inline", "codex/cards", "codex/file", "codex/project", "lib/covers", "desktop/workspace", "web/project")]],
  [designDocuments.gallery.href, [new URL("packages/ui/docs/gallery.lloom", repository), designDocuments.panel, ...designFiles("web/gallery-workbench")]],
]);

async function readSource(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("无法读取 " + url.pathname);
  return response.text();
}

export async function loadDesignDocument(url, localSource) {
  const needsProject = [designDocuments.design, designDocuments.vscode, designDocuments["vscode-gallery"], designDocuments.gallery]
    .some(file => url.href === file.href);
  const [config, source, ...imports] = await Promise.all([
    needsProject ? readSource(new URL("apps/design/lloom.design.json", repository)) : undefined,
    localSource ?? readSource(url),
    ...(dependencies.get(url.href) ?? []).map(async file => ({ id: file.href, source: await readSource(file) })),
  ]);
  const byId = new Map(imports.map(file => [file.id, file]));
  return {
    source,
    options: {
      id: url.href,
      resolveRegionSize: config === undefined ? undefined : projectSizeResolver(readDesignProject(config).platforms),
      resolveImport(specifier, importer) {
        return byId.get(new URL(specifier, importer).href);
      },
    },
  };
}
