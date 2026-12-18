const repository = new URL("../../", document.baseURI);

export const designDocuments = {
  variants: new URL("examples/canvas-variants.lloom", repository),
  panel: new URL("packages/ui/docs/panel.lloom", repository),
  vscode: new URL("apps/design-web/docs/vscode.lloom", repository),
  application: new URL("apps/design-web/docs/application.lloom", repository),
  design: new URL("apps/design-web/docs/lloom.lloom", repository),
  gallery: new URL("apps/gallery-web/docs/gallery.lloom", repository),
};

const editorDesign = new URL("packages/ui/docs/editor.lloom", repository);
const dependencies = new Map([
  [designDocuments.vscode.href, [editorDesign, designDocuments.application]],
  [designDocuments.design.href, [editorDesign]],
  [designDocuments.gallery.href, [new URL("packages/ui/docs/gallery.lloom", repository), designDocuments.panel]],
]);

async function readSource(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("无法读取 " + url.pathname);
  return response.text();
}

export async function loadDesignDocument(url, localSource) {
  const [source, ...imports] = await Promise.all([
    localSource ?? readSource(url),
    ...(dependencies.get(url.href) ?? []).map(async file => ({ id: file.href, source: await readSource(file) })),
  ]);
  const byId = new Map(imports.map(file => [file.id, file]));
  return {
    source,
    options: {
      id: url.href,
      resolveImport(specifier, importer) {
        return byId.get(new URL(specifier, importer).href);
      },
    },
  };
}
