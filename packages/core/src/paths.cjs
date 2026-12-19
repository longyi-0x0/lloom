// Escape the delimiter even for quoted DSL identifiers containing periods.
const part = (id) => encodeURIComponent(id).replaceAll(".", "%2E");
const elementPart = (item, index) => item.id ? part(item.id) : "@" + index;
const address = (r, l, e, i) =>
  [part(r.id), l && part(l.id), e && elementPart(e, i)].filter(Boolean).join(".");

// Only groups expose children in their containing Region's namespace.
function findNamedElement(layer, ids) {
  let list = layer?.elements;
  let element;
  for (const id of ids) {
    if (element) list = element.elements;
    element = list?.find(item => item.id === id);
    if (!element) return;
  }
  if (element) return { element, list };
}

module.exports = { part, elementPart, address, findNamedElement };
