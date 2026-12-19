const { resolveStateId } = require("./state.cjs");
const { scrubStates } = require("./document.cjs");

function mergeEditedVisible(document, stateId, editedTopFirst) {
  if (stateId !== "") stateId = resolveStateId(document, stateId);
  if (!stateId) {
    const editedIds = new Set(editedTopFirst.map(layer => layer.id));
    const layers = [...editedTopFirst, ...document.layers.filter(layer => layer.portal && !editedIds.has(layer.id))];
    return {
      ...document, layers,
      states: scrubStates(document.states, new Set(layers.map(layer => layer.id))),
    };
  }

  const state = document.states.find(item => item.id === stateId);
  const previousVisible = new Set(state?.layers ?? []);
  const editedIds = editedTopFirst.map(layer => layer.id);
  // Changing a local state's order must not reorder the full layer library.
  const edited = new Map(editedTopFirst.map(layer => [layer.id, layer]));
  const existing = new Set(document.layers.map(layer => layer.id));
  const layers = [
    ...editedTopFirst.filter(layer => !existing.has(layer.id)),
    ...document.layers.filter(layer => !previousVisible.has(layer.id) || edited.has(layer.id))
      .map(layer => edited.get(layer.id) ?? layer),
  ];
  const layerIds = new Set(layers.map(layer => layer.id));
  const order = [...editedIds].reverse();
  const states = scrubStates(document.states, layerIds, item => item.id === stateId ? order : item.layers);
  return { ...document, layers, states };
}

module.exports = { mergeEditedVisible };
