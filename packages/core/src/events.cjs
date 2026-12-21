const { part, findNamedElement } = require("./paths.cjs");
const { resolveStateId, resolveStateLayers } = require("./state.cjs");

function validateEvents(region, layers, states) {
  const seen = new Set();
  for (const { type, target, state } of region.events) {
    if (state && !states.has(state)) throw new Error(region.id + " 事件引用未知状态 " + state);
    if (target) {
      const [layer, ...ids] = target.split(".").map(decodeURIComponent);
      if (!findNamedElement(layers.get(layer), ids, true))
        throw new Error(region.id + " 未知事件目标 " + target + "，请使用本 Region 内的命名对象");
    }
    const key = JSON.stringify([type, target, state]);
    if (seen.has(key))
      throw new Error(region.id + " 重复事件绑定 on " + type + (target ? " " + target : "") + (state ? " in " + state : ""));
    seen.add(key);
  }
}

// Resolve declarations only. Hosts supply the current state and dispatch actual input.
function resolveEvents(region, stateId) {
  stateId = resolveStateId(region, stateId);
  const layers = resolveStateLayers(region, stateId) ?? region.layers.filter(layer => !layer.portal);
  const visible = new Set(layers.map(layer => part(layer.id)));
  const matches = new Map();
  for (const binding of region.events ?? []) {
    const { type, target, state, alias } = binding;
    if (state && state !== stateId) continue;
    if (target && !visible.has(target.split(".", 1)[0])) continue;
    const key = JSON.stringify([type, target]);
    if (!state && matches.has(key)) continue;
    const name = alias ?? (target ? target + "." + part(type) : type);
    matches.set(key, { ...binding, name });
  }
  return [...matches.values()];
}

module.exports = { validateEvents, resolveEvents };
