function resolveStateId(region, stateId) {
  return stateId || region.states.find(state => state.default)?.id;
}

function resolveStateLayers(region, stateId) {
  stateId = resolveStateId(region, stateId);
  if (!stateId) return null;
  const state = region.states.find(s => s.id === stateId);
  if (!state) throw new Error("未知状态 id：" + stateId);
  const layers = new Map(region.layers.map(layer => [layer.id, layer]));
  return [...state.layers].reverse().map(id => layers.get(id));
}

module.exports = { resolveStateId, resolveStateLayers };
