const repository = new URL("../../", document.baseURI);

export const designDocuments = {
  panel: new URL("examples/panel.lloom", repository),
  design: new URL("apps/design-web/docs/lloom.lloom", repository),
  gallery: new URL("apps/gallery-web/docs/gallery.lloom", repository),
};

const dependencies = new Map([
  [designDocuments.design.href, [new URL("apps/design-web/docs/editor.lloom", repository)]],
  [designDocuments.gallery.href, [new URL("apps/gallery-web/docs/components.lloom", repository), designDocuments.panel]],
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
