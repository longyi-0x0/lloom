const { readDocument, parseRegions, writeElement, token, writeRegion, moduleHeader, serializeDocument, walkElements, isInstance } = require("./document.cjs");
const { refreshLayout } = require("./coordinates.cjs");
const { locate, bounds, address } = require("./objects.cjs");
const { part } = require("./paths.cjs");

function requireValue(ok, message) {
  if (!ok) throw new Error(message);
}

function fragment(r, kind, source, doc, options, layerContext) {
  requireValue(typeof source === "string" && source.trim(), "请提供 DSL 片段");
  // A fragment may refer to a local Region declared outside the parsed snippet.
  options = { ...options, fragmentSlots: new Map(doc.regions.map(r => [r.id, r.slots])) };
  const prelude = moduleHeader(doc.module).join("\n") + "\n";
  if (kind === "region") {
    const regions = parseRegions(prelude + source, undefined, options);
    requireValue(regions.length === 1, "需要单个 Region");
    return regions[0];
  }
  // Resolve parameter tokens in the destination definition's lexical scope.
  const header = writeRegion({ ...r, layers: [], states: [], events: [] }).slice(0, -1);
  const parent = layerContext?.portal ? "portal Temp (" + layerContext.portal.join(", ") + ")" : "layer Temp";
  const body = kind === "element" ? parent + " { " + source + " }" : source;
  const parsed = parseRegions(prelude + header + body + "\n}", undefined, options);
  const [wrapper] = parsed;
  requireValue(
    parsed.length === 1 &&
      wrapper.layers.length === 1 &&
      !wrapper.states.length &&
      !wrapper.events &&
      Object.keys(wrapper.props).length === Object.keys(r.props).length,
    "需要单个图层或元素",
  );
  const [layer] = wrapper.layers;
  if (kind === "layer") return layer;
  requireValue(layer.elements.length === 1, "需要单个元素");
  return layer.elements[0];
}

function update({ r, l, e, node }, op) {
  const set = op.set ?? {};
  requireValue(set && typeof set === "object" && !Array.isArray(set), "set 须为对象");
  const names = e?.type === "circle" ? ["x", "y", "r"] : ["x", "y", "width", "height"];
  for (const [key, value] of Object.entries(set)) {
    if (e && key === "id") {
      requireValue(typeof value === "string" && value.trim(), "需要非空元素 id");
      e.id = value;
    } else if (l && !e && key === "name") {
      requireValue(typeof value === "string" && value.trim(), "图层名称不能为空");
      l.name = value;
    } else if (e && names.includes(key) && names.indexOf(key) < e.coords?.length) {
      requireValue(Number.isFinite(value), "坐标必须为数值");
      e.coords[names.indexOf(key)] = value;
    } else if (!l && ["width", "height"].includes(key)) {
      requireValue(Number.isFinite(value) && value > 0, "无效画布尺寸");
      r[key] = value;
    } else if (e && (key === "content" || key === "source") && Object.hasOwn(e, key)) {
      requireValue(typeof value === "string", "需要字符串");
      e[key] = value;
    } else {
      const attrs = e ? e.attrs : !l && r.props;
      requireValue(attrs && (e || Object.hasOwn(attrs, key)), "未知字段 " + key);
      requireValue(
        typeof value === "string" || Number.isFinite(value) || (e && value === null),
        "属性仅支持字符串、数字或移除",
      );
      if (value === null) delete attrs[key];
      else attrs[key] = value;
    }
  }
  if (op.dx !== undefined || op.dy !== undefined) {
    requireValue(
      node.coords?.length >= 2 && Number.isFinite(op.dx ?? 0) && Number.isFinite(op.dy ?? 0),
      "该对象不能平移",
    );
    node.coords[0] += op.dx ?? 0;
    node.coords[1] += op.dy ?? 0;
  }
}

function extract(doc, { r, l, e }, { start, count, name, id }) {
  requireValue(
    l &&
      !e &&
      Number.isInteger(start) &&
      start >= 0 &&
      Number.isInteger(count) &&
      count > 0 &&
      start + count <= l.elements.length &&
      typeof name === "string" &&
      name.trim() &&
      typeof id === "string" &&
      id.trim(),
    "提取需要图层、起始下标、数量、新定义名称和实例 id",
  );
  requireValue(isInstance({ type: name }), "定义名称与图元冲突");
  const elements = l.elements.slice(start, start + count);
  const boxes = elements.map(bounds);
  requireValue(
    boxes.every((b) => b && b[2] && b[3]),
    "仅可自动提取矩形、圆和 Region 实例",
  );
  const x = Math.min(...boxes.map((b) => b[0])),
    y = Math.min(...boxes.map((b) => b[1]));
  const width = Math.max(...boxes.map((b) => b[0] + b[2])) - x;
  const height = Math.max(...boxes.map((b) => b[1] + b[3])) - y;
  const attrs = Object.create(null),
    props = Object.create(null);
  for (const item of elements) {
    // The extracted Region has a new origin, dimensions and no parent grid.
    // Freeze the selection's current geometry before rebasing it.
    delete item.coordRules;
    item.coords[0] -= x;
    item.coords[1] -= y;
    for (const value of Object.values(item.attrs))
      if (value?.prop) {
        props[value.prop] = r.props[value.prop];
        attrs[value.prop] = value;
      }
  }
  doc.regions.push({
    id: name,
    width,
    height,
    props,
    layers: [{ id: "Main", name: "Main", elements }],
    states: [],
  });
  l.elements.splice(start, count, { id, type: name, coords: [x, y, width, height], attrs });
}

function insert(list, index = list.length, node) {
  requireValue(Number.isInteger(index) && index >= 0 && index <= list.length, "插入位置越界");
  list.splice(index, 0, node);
}

function retarget(region, target, layer, id, touched) {
  if (!region.events) return;
  const parts = target.split(".").slice(1).map(decodeURIComponent).map(part);
  const before = parts.join(".");
  const after = layer ? part(layer.id) + "." + part(id) : [...parts.slice(0, -1), part(id)].join(".");
  for (const event of region.events) {
    if (event.target === before || event.target?.startsWith(before + ".")) {
      event.target = after + event.target.slice(before.length);
      touched.add(event);
    }
  }
}

function apply(doc, op, options, hasNext, touched) {
  if (op.op === "insert" && op.target === "$") {
    insert(doc.regions, op.index, fragment(null, "region", op.source, doc, options));
    return;
  }
  const target = locate(doc, op.target);
  const { r, l, e, list, index, node } = target;
  switch (op.op) {
    case "update": {
      const oldId = e?.id;
      update(target, op);
      if (oldId && e.id !== oldId) retarget(r, op.target, undefined, e.id, touched);
      if (hasNext && (!l || e?.coordRules)) refreshLayout(r, e);
      return;
    }
    case "svg": {
      requireValue(
        e?.type === "svg" && typeof op.before === "string" && op.before && typeof op.text === "string",
        "需要 SVG 元素、before 和 text",
      );
      const at = e.source.indexOf(op.before);
      requireValue(at >= 0 && at === e.source.lastIndexOf(op.before), "SVG 原文不存在或不唯一");
      e.source = e.source.slice(0, at) + op.text + e.source.slice(at + op.before.length);
      return;
    }
    case "insert":
      requireValue(!e, "元素不能作为容器");
      return insert(l ? l.elements : r.layers, op.index, fragment(r, l ? "element" : "layer", op.source, doc, options, l));
    case "replace":
      list[index] = fragment(r, e ? "element" : l ? "layer" : "region", op.source, doc, options, l);
      return;
    case "remove":
      list.splice(index, 1);
      return;
    case "move": {
      const to = locate(doc, op.to);
      requireValue(l && to.r === r && !to.e && Boolean(to.l) === Boolean(e), "请在同一定义中指定目标容器");
      list.splice(index, 1);
      insert(e ? to.l.elements : r.layers, op.index, node);
      if (e && list !== to.l.elements) {
        if (e.id) retarget(r, op.target, to.l, e.id, touched);
        if (hasNext) refreshLayout(r);
      }
      return;
    }
    case "state": {
      requireValue(!l && typeof op.id === "string" && op.id.trim(), "需要 Region 和状态 id");
      const i = r.states.findIndex((s) => s.id === op.id);
      if (op.layers === null) {
        requireValue(i >= 0, "状态不存在");
        r.states.splice(i, 1);
      } else {
        requireValue(
          Array.isArray(op.layers) && op.layers.every((v) => typeof v === "string"),
          "需要图层 id 数组",
        );
        const name = op.name ?? r.states[i]?.name ?? op.id;
        requireValue(typeof name === "string" && name.trim(), "状态名称不能为空");
        r.states[i < 0 ? r.states.length : i] = { ...r.states[i], id: op.id, name, layers: op.layers };
      }
      return;
    }
    case "extract":
      return extract(doc, target, op);
    default:
      throw new Error("未知操作 " + op.op);
  }
}

async function revision(source) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
  return Array.from(new Uint8Array(hash, 0, 12), (n) => n.toString(16).padStart(2, "0")).join("");
}

async function proposePatch({ source, baseRevision, operations }, validateSvg, documentOptions) {
  requireValue(
    typeof source === "string" && baseRevision === (await revision(source)),
    "版本已变化，请重新读取并生成提案",
  );
  requireValue(
    Array.isArray(operations) && operations.length > 0 && operations.length <= 100,
    "需要 1 到 100 项操作",
  );
  const ranges = new Map();
  const doc = readDocument(source, undefined, ranges, documentOptions);
  const originals = new Map(doc.regions.map(r => [r, writeRegion(r)]));
  const touched = new Set();
  let local = true;
  operations.forEach((op, index) => {
    try {
      if (op.target !== "$" && doc.module?.imports.length) {
        const { r } = locate(doc, op.target);
        requireValue(!doc.module.imported.has(r), "请在声明文件中编辑导入的 Region");
      }
      if (local && ["update", "svg"].includes(op.op)) {
        const { e } = locate(doc, op.target);
        if (e) touched.add(e);
        else local = false;
      } else local = false;
      apply(doc, op, documentOptions, index + 1 < operations.length, touched);
    } catch (error) {
      throw new Error("操作 " + (index + 1) + "：" + error.message);
    }
  });
  const canonical = doc.regions.map(writeRegion).join("\n\n");
  requireValue([...originals.values()].join("\n\n") !== canonical, "没有改动");
  // Keep unrelated source byte-for-byte intact for property and SVG edits.
  let after;
  if (local) {
    const chunks = [];
    let offset = 0;
    const edits = [];
    for (const item of touched) {
      if (item.target) {
        const path = item.target.split(".").map(decodeURIComponent);
        ranges.get(item).forEach(({ name, start, end }, i) => {
          if (name !== path[i]) edits.push({ start, end, text: token(path[i]) });
        });
      } else {
        const [start, end] = ranges.get(item);
        edits.push({ start, end, text: writeElement(item, false, true) });
      }
    }
    for (const { start, end, text } of edits.sort((a, b) => a.start - b.start)) {
      if (start < offset) continue; // Included in an edited parent group.
      chunks.push(source.slice(offset, start), text);
      offset = end;
    }
    after = chunks.join("") + source.slice(offset);
  } else after = serializeDocument({ regions: doc.regions, module: doc.module });
  const next = readDocument(after, undefined, documentOptions);
  if (validateSvg) {
    for (const r of next.regions)
      for (const l of r.layers)
        for (const e of walkElements(l.elements, true)) {
          if (e.type !== "svg") continue;
          requireValue(validateSvg(e.source), "SVG 无效 " + address(r, l));
        }
  }
  return { baseRevision, after, summary: operations.map(({ op, target }) => ({ op, target })) };
}

module.exports = { proposePatch, revision };
