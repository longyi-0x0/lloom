const { copyMetadata } = require("./metadata.cjs");
const { part, elementPart } = require("./paths.cjs");

// Definitions keep their numeric default geometry. Only relative slots need a
// rule; instance layout evaluates those slots on private copies of the arrays.
function ruleSource(rule) {
  const { kind, value, token } = rule;
  if (kind === "column") return value + "c";
  if (kind === "row") return value + "r";
  if (kind === "percent") return value + "%";
  if (token) return kind + "(" + token + ")";
  return value === 0 ? kind : kind + "(" + value + ")";
}

function editedRule(rule, n) {
  const delta = n - rule.initial;
  if (!delta) return rule;
  // An arbitrary drag away from a grid line has no exact row or column equivalent.
  if (rule.kind === "column" || rule.kind === "row") return;
  const value = rule.kind === "percent" ? n / rule.basis * 100
    : rule.value + (rule.kind === "center" ? delta : -delta);
  return { kind: rule.kind, value };
}

function writeCoordinate(owner, coords, index, fallback) {
  const rule = owner.coordRules?.[index];
  if (rule && rule.initial === undefined) return ruleSource(rule);
  const edited = rule && editedRule(rule, coords[index]);
  return edited ? ruleSource(edited) : fallback;
}

// Later operations in a proposal must see the same geometry as a save and reopen.
function refreshLayout(region, item) {
  for (const [index, rule] of Object.entries(item?.coordRules ?? {})) {
    const edited = editedRule(rule, item.coords[index]);
    if (edited) item.coordRules[index] = edited;
    else delete item.coordRules[index];
  }
  initializeLayout(region);
}

// Independent grid calculations can disagree by a few units of floating-point precision.
// Use a tolerance only for diagnostics, never to round the actual geometry.
function exceeds(value, limit, basis = limit) {
  return value - limit > 8 * Number.EPSILON * Math.abs(basis);
}

function sizeWarnings(region, exact = false) {
  const warnings = [];
  for (const [axis, actual] of [region.width, region.height].entries()) {
    const min = region.minSize?.[axis];
    const max = region.maxSize?.[axis];
    const label = (axis ? "高度 " : "宽度 ") + actual;
    if (min != null && (exact ? actual < min : exceeds(min, actual, min))) warnings.push(label + " 小于 minSize " + min);
    if (max != null && (exact ? actual > max : exceeds(actual, max))) warnings.push(label + " 大于 maxSize " + max);
  }
  return warnings;
}

function axisGrid(tuple, length, key, path) {
  if (!tuple) return;
  const [count, margin, gap] = tuple;
  const column = key === "col";
  if (!Number.isSafeInteger(count) || count < 1 || margin < 0 || gap < 0)
    throw new Error(path + " " + key + " 的" + (column ? "列数" : "行数") + "须为正整数，边距和间距须为非负数");
  const unit = (length - 2 * margin - (count - 1) * gap) / count;
  if (!(unit > 0)) {
    const dimension = column ? "宽" : "高";
    throw new Error(path + " 画布" + dimension + " " + length + "，" + (column ? "col 列宽" : "row 行高") + "须为正数");
  }
  return { count, margin, gap, unit };
}

function frame(width, height, path, region) {
  if (![width, height].every(n => Number.isFinite(n) && n > 0))
    throw new Error(path + " 画布尺寸须为正的有限数值");
  return {
    width, height,
    col: axisGrid(region?.col, width, "col", path),
    row: axisGrid(region?.row, height, "row", path),
  };
}

function evaluate(owner, key, box, path, initial) {
  if (!owner.coordRules) return owner;
  // A layout copy needs its own baselines for subsequent edits and saves.
  if (!initial) {
    const coordRules = {};
    for (const [index, rule] of Object.entries(owner.coordRules)) coordRules[index] = { ...rule };
    const coords = copyMetadata(owner[key], owner[key].slice());
    owner = copyMetadata(owner, { ...owner, coordRules, [key]: coords });
  }
  const rules = owner.coordRules;
  const result = owner[key];
  for (let axis = 0; axis < 2; axis++) {
    const L = axis ? box.height : box.width;
    const start = rules[axis], size = rules[axis + 2];
    function fail(reason, rule) {
      const direction = axis ? "纵轴" : "横轴";
      throw new Error(path + " " + direction + "（画布 " + L + "）" + ruleSource(rule) + " " + reason);
    }
    if (size?.kind === "toEnd" && ["center", "end"].includes(start?.kind))
      fail("不能与 " + start.kind + " 同轴使用", size);
    function resolve(index) {
      const rule = rules[index];
      if (!rule) return;
      const { kind, value } = rule;
      const position = index < 2;
      const length = result.length === 4 ? result[axis + 2] : 0;
      let n;
      if (index === 2 && result.length === 3) fail("圆半径仅支持数值", rule);
      if (kind === "percent") n = L * (value / 100);
      else if (kind === "column" || kind === "row") {
        const column = kind === "column";
        if (column && (axis !== 0 || !box.col)) fail("列坐标仅用于声明 col 的横轴", rule);
        if (!column && (axis !== 1 || !box.row)) fail("行坐标仅用于声明 row 的纵轴", rule);
        const { count, margin, gap, unit } = column ? box.col : box.row;
        const first = !position && start?.kind === kind ? start.value : 1;
        if (!Number.isSafeInteger(value) || value < 1 || value > count - first + 1)
          fail(column ? "列号或跨度越界" : "行号或跨度越界", rule);
        n = position ? margin + (value - 1) * (unit + gap) : value * unit + (value - 1) * gap;
      } else if (kind === "center" && position) n = (L - length) / 2 + value;
      else if (kind === "end" && position) n = L - length - value;
      else if (kind === "toEnd" && !position) n = L - result[axis] - value;
      else fail(position ? "不能用作位置" : "不能用作尺寸", rule);
      if (!Number.isFinite(n) || (!position && n <= 0)) fail("坐标须为有限数值，尺寸须为正数", rule);
      result[index] = n;
      rule.initial = n;
      rule.basis = L;
    }
    if (size?.kind !== "toEnd") resolve(axis + 2);
    resolve(axis);
    if (size?.kind === "toEnd") resolve(axis + 2);
  }
  return owner;
}

function layout(region, width, height, path, initial) {
  const box = frame(width, height, path, region);
  function elements(items, parent, parentPath) {
    return items.map((item, index) => {
      const itemPath = parentPath + "." + elementPart(item, index);
      const node = evaluate(item, "coords", parent, itemPath, initial);
      if (!node.elements) return node;
      const children = elements(node.elements, parent, itemPath);
      return initial ? node : copyMetadata(node, { ...node, elements: children });
    });
  }
  const layers = region.layers.map(layer => {
    const layerPath = path + "." + part(layer.id);
    const node = evaluate(layer, "portal", box, layerPath, initial);
    const portal = node.portal;
    const parent = portal ? frame(portal[2], portal[3], layerPath) : box;
    const items = elements(layer.elements, parent, layerPath);
    return initial ? layer : copyMetadata(node, { ...node, elements: items });
  });
  if (initial) return region;
  const resized = copyMetadata(region, { ...region, width, height, layers });
  if (region.regions) {
    resized.regions = region.regions.map(r => r.id === region.id ? copyMetadata(r, { ...r, width, height, layers }) : r);
  }
  return resized;
}

function initializeLayout(region) {
  layout(region, region.width, region.height, part(region.id), true);
}

function layoutRegion(region, width, height, path = part(region.id)) {
  if (width === region.width && height === region.height) return region;
  return layout(region, width, height, path, false);
}

function layoutInstance(region, item, path) {
  if (item.scale) return region;
  return layoutRegion(region, item.coords[2], item.coords[3], path);
}

module.exports = { initializeLayout, refreshLayout, exceeds, sizeWarnings, layoutRegion, layoutInstance, writeCoordinate };
