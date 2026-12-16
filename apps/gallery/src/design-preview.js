import { readDocument } from "@lonyi/lloom-core";
import { renderPlan } from "@lonyi/lloom-renderer-svg";

const stateList = document.querySelector("select");
const preview = document.querySelector("img");
const status = document.querySelector('[role="alert"]');
const designUrl = new URL("./docs/gallery.lloom", document.baseURI);
const panelUrl = new URL("../../examples/panel.lloom", document.baseURI);

async function load(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("无法读取 " + url.pathname);
  return response.text();
}

try {
  const [source, panelSource] = await Promise.all([load(designUrl), load(panelUrl)]);
  const design = readDocument(source, undefined, {
    id: designUrl.href,
    resolveImport(specifier, importer) {
      if (new URL(specifier, importer).href === panelUrl.href)
        return { id: panelUrl.href, source: panelSource };
    },
  });
  for (const state of design.states) stateList.add(new Option(state.name, state.id));
  let previewUrl;
  function render() {
    const { markup, width, height } = renderPlan(design, { state: stateList.value });
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
    preview.alt = stateList.selectedOptions[0].text;
    preview.width = width;
    preview.height = height;
    preview.src = previewUrl;
    preview.hidden = false;
  }
  stateList.addEventListener("change", render);
  render();
  stateList.disabled = false;
} catch (error) {
  status.textContent = error.message;
}
