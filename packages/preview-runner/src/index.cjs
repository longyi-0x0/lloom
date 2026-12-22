const { indexPreviews } = require("@lonyi/lloom-preview");
const { exportDesign, importEvidence } = require("./exchange.cjs");
const { evaluate, options } = require("./evaluate.cjs");

async function executePreview(input) {
  const settings = options(input);
  const index = await indexPreviews(settings, settings.targets.length ? web().discoverWeb : undefined);
  if (settings.action === "export") return exportDesign(index, settings);
  const readEvidence = settings.evidence && await importEvidence(settings.evidence, index);
  if (settings.action === "pack") return web().packPreviews(index, settings);
  return evaluate(index, settings, () => readEvidence ? { read: readEvidence } : web().createWebSession(settings));
}

// Legacy explicit Web targets remain opt-in. A protocol-only installation does not load a browser.
function web() {
  return require("@lonyi/lloom-preview-web");
}
function startGallery(options) {
  return web().startGallery(options);
}

const { executePackage, startSnapshotGallery, startLive, packDesign } = require("./host.cjs");
module.exports = { executePreview, startGallery, executePackage, startSnapshotGallery, startLive, packDesign };
