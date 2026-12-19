import { projectSizeResolver, readDesignProject } from "./design-project.cjs";

const repository = new URL("../../", document.baseURI);

export const designDocuments = {
  variants: new URL("examples/canvas-variants.lloom", repository),
  panel: new URL("packages/ui/docs/panel.lloom", repository),
  vscode: new URL("apps/design/docs/hosts/vscode.lloom", repository),
  application: new URL("apps/design/docs/pages/project.lloom", repository),
  design: new URL("apps/design/docs/index.lloom", repository),
  gallery: new URL("apps/gallery-web/docs/gallery.lloom", repository),
};

const designFiles = (...names) => names.map(name => new URL(name + ".lloom", designDocuments.design));
const shared = designFiles("shared/theme", "shared/shell", "shared/wave");
const dependencies = new Map([
  [designDocuments.vscode.href, [...shared, designDocuments.application, ...designFiles("pages/design")]],
  [designDocuments.application.href, shared],
  [designDocuments.design.href, [...shared, designDocuments.application, designDocuments.vscode, ...designFiles("pages/design", "pages/start", "hosts/codex", "pages/workspace", "hosts/web")]],
  [designDocuments.gallery.href, [new URL("packages/ui/docs/gallery.lloom", repository), designDocuments.panel]],
]);

async function readSource(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("无法读取 " + url.pathname);
  return response.text();
}

export async function loadDesignDocument(url, localSource) {
  const needsProject = url.href === designDocuments.design.href || url.href === designDocuments.vscode.href;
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
