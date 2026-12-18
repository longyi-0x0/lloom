// Escape the delimiter even for quoted DSL identifiers containing periods.
const part = (id) => encodeURIComponent(id).replaceAll(".", "%2E");
const elementPart = (item, index) => item.id ? part(item.id) : "@" + index;
const address = (r, l, e, i) =>
  [part(r.id), l && part(l.id), e && elementPart(e, i)].filter(Boolean).join(".");

module.exports = { part, elementPart, address };
