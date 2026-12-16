function resolveStateLayers(region, stateId) {
  if (!stateId) return null;
  const state = region.states.find(s => s.id === stateId);
  if (!state) throw new Error("未知状态 id：" + stateId);
  const layers = new Map(region.layers.map(layer => [layer.id, layer]));
  return [...state.layers].reverse().map(id => layers.get(id));
}

module.exports = { resolveStateLayers };
