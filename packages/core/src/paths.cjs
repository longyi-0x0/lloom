// Escape the delimiter even for quoted DSL identifiers containing periods.
const part = (id) => encodeURIComponent(id).replaceAll(".", "%2E");
const elementPart = (item, index) => item.id ? part(item.id) : "@" + index;
const address = (r, l, e, i) =>
  [part(r.id), l && part(l.id), e && elementPart(e, i)].filter(Boolean).join(".");

// Event paths can enter caller-owned inline fills. Editing paths still only
// traverse groups, whose coordinates share the containing canvas.
function findNamedElement(layer, ids, inline = false) {
  let list = layer?.elements;
  let element;
  for (let i = 0; i < ids.length; i++) {
    if (inline && element?.fills) {
      list = element.fills[ids[i++]]?.elements;
      if (!list || i === ids.length) return;
    } else if (element) list = element.elements;
    const id = ids[i];
    element = list?.find(item => item.id === id);
    if (!element) return;
  }
  if (element) return { element, list };
}

module.exports = { part, elementPart, address, findNamedElement };
