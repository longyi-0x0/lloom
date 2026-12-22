import { readDocument } from "@lonyi/lloom-core";
import { renderPlan } from "@lonyi/lloom-renderer-svg";
import { designDocuments, loadDesignDocument } from "../../../design-documents.mjs";

const stateList = document.querySelector("select");
const preview = document.querySelector("img");
const status = document.querySelector('[role="alert"]');
try {
  const { source, options } = await loadDesignDocument(designDocuments.gallery);
  const design = readDocument(source, undefined, options);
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
