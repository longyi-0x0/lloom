const { icons } = require("./icons.cjs");
const { validateConnections } = require("./connector.cjs");
const shapes = new Map([["rect", 4], ["circle", 3], ["text", 2], ["path", 0], ["icon", 4], ["connector", 0]]);
const isInstance = item => item.type !== "svg" && item.type !== "group" && !shapes.has(item.type);
const quote = JSON.stringify;
const bareId = id => /^[\p{L}_][\p{L}\p{N}_-]*$/u.test(id);
const token = id => bareId(id) ? id : quote(id);

const references = new WeakMap();
const originalTypes = new WeakMap();
const trivia = new WeakMap();

function attachTrivia(node, key, comments) {
  if (!comments.length) return;
  if (!trivia.has(node)) trivia.set(node, new Map());
  const entries = trivia.get(node);
  entries.set(key, [...(entries.get(key) ?? []), ...comments]);
}

function commentLines(node, key, indent = "") {
  return (trivia.get(node)?.get(key) ?? []).map(comment => indent + comment);
}

function parseModule(source, ranges) {
  const pattern = /\s+|"""[\s\S]*?"""|"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|[\p{L}_][\p{L}\p{N}_-]*|#[a-fA-F0-9]+|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|./gu;
  const comments = [];
  const tokens = [];
  for (const match of source.matchAll(pattern)) {
    if (!match[0].trim()) continue;
    if (match[0].startsWith("//") || match[0].startsWith("/*")) {
      comments.push(match);
      continue;
    }
    tokens.push(match);
  }
  let i = 0;
  const peek = () => tokens[i]?.[0];
  let commentIndex = 0;
  const headerComments = [];
  function beforeNextToken() {
    const result = [];
    const offset = tokens[i]?.index ?? source.length;
    while (comments[commentIndex]?.index < offset) result.push(comments[commentIndex++][0]);
    return result;
  }
  function fail(message, offset = tokens[i]?.index ?? source.length) {
    const lines = source.slice(0, offset).split("\n");
    throw new Error("第" + lines.length + "行第" + (lines.at(-1).length + 1) + "列：" + message);
  }
  function take(s) {
    if (peek() !== s) return false;
    i++;
    return true;
  }
  function expect(s) {
    if (!take(s)) fail("需要 " + s);
  }
  function string() {
    const raw = peek();
    if (!raw?.startsWith('"') || raw.length < 2) fail("需要字符串");
    i++;
    if (raw.startsWith('"""')) return raw.slice(3, -3);
    try { return JSON.parse(raw); } catch { fail("字符串转义无效"); }
  }
  function id() {
    if (peek()?.startsWith('"')) {
      const key = string();
      if (!key.trim()) fail("名称不能为空");
      return key;
    }
    if (!peek() || !/^[\p{L}_]/u.test(peek())) fail("需要标识符");
    return tokens[i++][0];
  }
  function named() {
    const key = id();
    return { id: key, name: peek()?.startsWith('"') ? id() : key };
  }
  function annotationObject() {
    const start = tokens[i].index;
    // Strings are single tokens. Parse the original slice so JSON rejects DSL comments.
    let depth = 0;
    do {
      if (!peek() || peek() === ")") fail("注解 JSON 对象缺少 }");
      if (take("{")) depth++;
      else if (take("}")) depth--;
      else i++;
    } while (depth);
    const raw = source.slice(start, tokens[i - 1].index + 1);
    try {
      return JSON.parse(raw, (_, value) => {
        if (typeof value === "number" && !Number.isFinite(value)) throw new RangeError();
        return value;
      });
    } catch (error) {
      const position = Number(/position (\d+)/.exec(error.message)?.[1] ?? 0);
      fail("无效的注解 JSON 对象", start + position);
    }
  }
  function readAnnotations() {
    const annotations = [];
    while (take("@")) {
      const annotation = { name: id() };
      if (take("(")) {
        if (peek() !== "{" && !peek()?.startsWith('"')) fail("注解参数需要字符串或 JSON 对象");
        annotation.argument = peek() === "{" ? annotationObject() : string();
        expect(")");
      }
      annotations.push(annotation);
    }
    return annotations;
  }
  function tuple(n) {
    expect("(");
    const values = [];
    if (!take(")")) {
      do { values.push(value({})); } while (take(","));
      expect(")");
    }
    if (!n.includes(values.length)) fail("坐标数量错误");
    return values;
  }
  function value(props) {
    if (peek()?.startsWith('"')) return string();
    if (peek()?.startsWith("#")) return tokens[i++][0];
    if (Number.isFinite(Number(peek()))) return Number(tokens[i++][0]);
    const key = id();
    const path = [key];
    while (take(".")) path.push(id());
    if (path.length === 1 && Object.hasOwn(props, key)) return { prop: key };
    return { path };
  }
  function tokenValue(depth = 0) {
    if (depth > 32) fail("Token 分组嵌套超过 32 层");
    if (!take("{")) return value({});
    const fields = Object.create(null);
    while (!take("}")) {
      const key = id();
      if (Object.hasOwn(fields, key)) fail("重复 Token 成员 " + key);
      expect(":");
      fields[key] = tokenValue(depth + 1);
    }
    return { fields };
  }
  function element(props, depth = 0) {
    if (depth > 32) fail("编组嵌套超过 32 层");
    const type = id();
    const takesString = type === "path" || type === "svg";
    const named = /^[\p{L}_]/u.test(peek() ?? "") && (!takesString || tokens[i + 1]?.[0].startsWith('"'));
    const identity = take("@") || named ? { id: id() } : {};
    if (type === "group") {
      const coords = tuple([2]);
      expect("{");
      const elements = [];
      const group = { type, ...identity, coords, elements };
      while (peek() !== "}") elements.push(parseItem(props, depth + 1));
      attachTrivia(group, "end", beforeNextToken());
      expect("}");
      return group;
    }
    if (type === "svg") return { type, ...identity, source: string() };
    const count = shapes.get(type) ?? 4;
    const item = { type, ...identity, coords: count ? tuple(type === "text" ? [2, 4] : [count]) : [], attrs: Object.create(null) };
    if (type === "path" || (type === "text" && item.coords.length === 2)) item.content = value(props);
    if (take("{")) {
      while (!take("}")) {
        const key = id();
        if (Object.hasOwn(item.attrs, key)) fail("重复属性 " + key);
        expect(":");
        item.attrs[key] = value(props);
      }
    }
    return item;
  }
  function parseItem(props, depth) {
    const leading = beforeNextToken();
    const start = tokens[i]?.index;
    const item = element(props, depth);
    const end = tokens[i - 1].index + tokens[i - 1][0].length;
    ranges?.set(item, [start, end]);
    attachTrivia(item, "before", leading);
    const inside = [];
    while (comments[commentIndex]?.index < end) inside.push(comments[commentIndex++][0]);
    attachTrivia(item, "inside", inside);
    return item;
  }

  const regions = [];
  const declarations = new Map();
  const imports = [];
  const regionRanges = new Map();
  const stateRanges = new Map();
  while (peek()) {
    const leading = beforeNextToken();
    if (take("import")) {
      headerComments.push(...leading);
      const names = [];
      expect("{");
      do { names.push(id()); } while (take(","));
      expect("}");
      expect("from");
      imports.push({ names, path: string() });
      continue;
    }
    if (take("token")) {
      headerComments.push(...leading);
      const name = id();
      if (declarations.has(name)) fail("重复 Token " + name);
      expect("=");
      declarations.set(name, tokenValue());
      continue;
    }
    const start = tokens[i].index;
    const annotations = readAnnotations();
    const docs = [];
    let following = start;
    for (let index = commentIndex - 1; index >= commentIndex - leading.length; index--) {
      const comment = comments[index];
      if (!comment[0].startsWith("///") || /\r?\n[ \t]*\r?\n/.test(source.slice(comment.index + comment[0].length, following))) break;
      docs.unshift(comment[0].replace(/^\/\/\/ ?/, ""));
      following = comment.index;
    }
    expect("region");
    const key = id();
    if (!isInstance({ type: key })) fail("Region 名称与内置图元冲突");
    const name = peek()?.startsWith('"') ? id() : undefined;
    const size = tuple([2]);
    const props = Object.create(null);
    const region = { id: key, width: size[0], height: size[1], props, layers: [], states: [] };
    if (name !== undefined) region.name = name;
    if (annotations.length) region.annotations = annotations;
    if (docs.length) region.description = docs.join("\n");
    attachTrivia(region, "before", leading.slice(0, leading.length - docs.length));
    regions.push(region);
    expect("{");
    while (peek() !== "}") {
      const leading = beforeNextToken();
      if (take("prop")) {
        const name = id();
        if (region.layers.length || name === "state" || Object.hasOwn(props, name)) fail("参数须在图层前声明，名称唯一且不能为 state");
        expect("=");
        props[name] = value({});
        attachTrivia(props, name, leading);
        continue;
      }
      const start = tokens[i]?.index;
      const annotations = readAnnotations();
      if (peek() === "layer" || peek() === "portal") {
        if (annotations.length) leading.push(...beforeNextToken());
        const kind = tokens[i++][0];
        const layer = { ...named(), elements: [] };
        if (annotations.length) layer.annotations = annotations;
        if (kind === "portal") layer.portal = tuple([4]);
        expect("{");
        attachTrivia(layer, "before", leading);
        while (peek() !== "}") layer.elements.push(parseItem(props, 0));
        attachTrivia(layer, "end", beforeNextToken());
        expect("}");
        region.layers.push(layer);
      } else if (take("state")) {
        const state = { ...named(), layers: [] };
        if (annotations.length) state.annotations = annotations;
        expect("{");
        while (peek() !== "}") state.layers.push(id());
        attachTrivia(state, "before", [...leading, ...beforeNextToken()]);
        expect("}");
        region.states.push(state);
        stateRanges.set(state, [start, tokens[i - 1].index + 1]);
      } else fail(annotations.length ? "注解后需要 layer、portal 或 state" : "需要 layer、portal、state 或 prop");
    }
    attachTrivia(region, "end", beforeNextToken());
    expect("}");
    regionRanges.set(region, [following, tokens[i - 1].index + 1]);
  }
  return { regions, declarations, imports, comments, headerComments: [...headerComments, ...beforeNextToken()], regionRanges, stateRanges };

}

function link(source, ranges, options) {
  const modules = new Map();
  const active = new Set();
  function load(id, text, entry) {
    if (active.has(id)) throw new Error("循环导入 " + [...active, id].join(" → "));
    if (modules.has(id)) return modules.get(id);
    if (active.size >= 32) throw new Error("导入嵌套超过 32 层");
    active.add(id);
    const module = parseModule(text, entry ? ranges : undefined);
    module.bindings = new Map();
    modules.set(id, module);
    function bind(name, binding) {
      if (module.bindings.has(name)) throw new Error("重复声明 " + name);
      module.bindings.set(name, binding);
    }
    for (const region of module.regions) bind(region.id, { region });
    for (const [name, expression] of module.declarations) bind(name, { expression, module });
    module.exports = new Map(module.bindings);
    for (const declaration of module.imports) {
      const imported = options.resolveImport?.(declaration.path, id);
      if (!imported) throw new Error("无法解析导入 " + declaration.path);
      const dependency = load(imported.id, imported.source, false);
      for (const name of declaration.names) {
        const binding = dependency.exports.get(name);
        if (!binding) throw new Error(declaration.path + " 未声明 " + name);
        bind(name, binding);
      }
    }
    active.delete(id);
    return module;
  }

  const root = load(options.id ?? "<入口>", source, true);
  const usedIds = new Set(root.regions.map(region => region.id));
  const regionIds = new Map(root.regions.map(region => [region, region.id]));
  for (const module of modules.values()) {
    if (module === root) continue;
    for (const region of module.regions) {
      const base = region.id;
      let id = base;
      for (let suffix = 2; usedIds.has(id); suffix++) id = base + "-" + suffix;
      usedIds.add(id);
      regionIds.set(region, id);
    }
  }

  const resolving = new Set();
  const resolved = new Map();
  function resolve(expression, module, strict = false) {
    if (!expression?.path) return expression;
    const path = expression.path;
    const binding = module.bindings.get(path[0]);
    if (binding?.expression === undefined && path.length === 1 && !strict) return path[0];
    let target = binding?.expression;
    for (const segment of path.slice(1)) target = target?.fields?.[segment];
    const label = path.join(".");
    if (target === undefined) throw new Error("未知 Token " + label);
    if (target?.fields) throw new Error("Token 分组需要指定叶子 " + label);
    if (resolving.has(target)) throw new Error("循环 Token 引用 " + [...resolving].map(ref => ref.path.join(".")).concat(label).join(" → "));
    if (!target?.path) return target;
    if (resolved.has(target)) return resolved.get(target);
    resolving.add(target);
    const value = resolve(target, binding.module, true);
    resolving.delete(target);
    resolved.set(target, value);
    return value;
  }
  function verifyTokens(fields, module) {
    for (const expression of Object.values(fields)) {
      if (expression?.fields) verifyTokens(expression.fields, module);
      else resolve(expression, module, true);
    }
  }
  function assign(owner, key, module) {
    const expression = owner[key];
    const value = resolve(expression, module);
    if (expression?.path && (expression.path.length > 1 || module.bindings.get(expression.path[0])?.expression !== undefined)) {
      if (!references.has(owner)) references.set(owner, new Map());
      references.get(owner).set(String(key), { expression, value });
    }
    owner[key] = value;
  }
  function coordinates(owner, keys, module, positiveAt) {
    keys.forEach((key, index) => {
      assign(owner, key, module);
      if (!Number.isFinite(owner[key]) || (index >= positiveAt && owner[key] <= 0))
        throw new Error("坐标须为有限数值，尺寸须为正数");
    });
  }
  function elements(items, module) {
    for (const item of items) {
      if (item.coords) coordinates(item.coords, Object.keys(item.coords), module, 2);
      for (const key of Object.keys(item.attrs ?? {})) assign(item.attrs, key, module);
      if (Object.hasOwn(item, "content")) assign(item, "content", module);
      if (item.elements) elements(item.elements, module);
      if (!isInstance(item)) continue;
      const child = module.bindings.get(item.type)?.region;
      if (!child && !options.allowUnknown) throw new Error("未知 Region " + item.type);
      if (child && regionIds.get(child) !== item.type) {
        originalTypes.set(item, item.type);
        item.type = regionIds.get(child);
      }
    }
  }
  for (const module of modules.values()) {
    verifyTokens(Object.fromEntries(module.declarations), module);
    for (const region of module.regions) {
      coordinates(region, ["width", "height"], module, 0);
      for (const key of Object.keys(region.props)) assign(region.props, key, module);
      for (const layer of region.layers) {
        if (layer.portal) coordinates(layer.portal, Object.keys(layer.portal), module, 2);
        elements(layer.elements, module);
      }
      region.id = regionIds.get(region);
    }
  }
  return { ...root, definitions: [...modules.values()].flatMap(module => module.regions) };
}

function parseRegions(source, ranges, options) {
  return link(source, ranges, { ...options, allowUnknown: true }).regions;
}

function replaceRegion(source, definition) {
  const document = parseModule(source);
  const parsed = parseModule(definition);
  if (parsed.regions.length !== 1 || parsed.imports.length || parsed.declarations.size)
    throw new Error("请提供单个 Region 定义");
  const [region] = parsed.regions;
  const original = document.regions.find(item => item.id === region.id);
  const [start, end] = document.regionRanges.get(original) ?? [source.length, source.length];
  const replacement = definition.trim();
  const after = original
    ? source.slice(0, start) + replacement + source.slice(end)
    : source.trimEnd() + "\n\n" + replacement + "\n";
  if (!document.imports.length) readDocument(after);
  return { id: region.id, after };
}

function readDocument(source, regionId, rangesOrOptions, rangeOptions) {
  const ranges = rangesOrOptions instanceof Map ? rangesOrOptions : undefined;
  const options = (ranges ? rangeOptions : rangesOrOptions) ?? {};
  const module = link(source, ranges, options);
  validate(module.definitions);
  const region = regionId ? module.definitions.find(r => r.id === regionId) : module.regions[0];
  if (!region) throw new Error("未知 Region " + regionId);
  return selectRegion(module, region);
}

function selectRegion(module, region) {
  return {
    ...region, regions: module.definitions,
    ...(module.comments.length || module.imports.length || module.declarations.size ? { module } : {}),
  };
}

function readDocuments(source, options = {}) {
  const module = link(source, undefined, options);
  if (module.definitions.length) validate(module.definitions);
  return module.regions.map(region => selectRegion(module, region));
}

function readSourceRegions(source) {
  const { regions, regionRanges, stateRanges } = parseModule(source);
  return regions.map(region => ({
    id: region.id,
    name: region.name,
    description: region.description,
    annotations: region.annotations,
    range: regionRanges.get(region),
    states: region.states.map(state => ({
      id: state.id, name: state.name, range: stateRanges.get(state),
      ...(state.annotations && { annotations: state.annotations }),
    })),
  }));
}

function unique(items, label) {
  const map = new Map(items.map(item => [item.id, item]));
  if (map.size !== items.length) throw new Error(label + " id 必须唯一");
  return map;
}

const numericStyles = new Set(["radius", "size", "weight", "opacity", "strokeWidth", "lineHeight"]);
const colorStyles = new Set(["fill", "stroke", "color"]);

function validateTokenStyles(attrs) {
  for (const key of references.get(attrs)?.keys() ?? []) {
    const value = attrs[key];
    if (numericStyles.has(key) && !Number.isFinite(value)) throw new Error(key + " 需要数字");
    if (colorStyles.has(key) && (typeof value !== "string" || !/^#(?:[a-f\d]{3}|[a-f\d]{4}|[a-f\d]{6}|[a-f\d]{8})$/i.test(value)))
      throw new Error(key + " 需要十六进制颜色");
  }
}

const styles = new Set(["fill", "color", "stroke", "strokeWidth", "radius", "size", "weight", "align", "opacity"]);
function* walkElements(elements) {
  for (const element of elements) {
    yield element;
    if (element.elements) yield* walkElements(element.elements);
  }
}

function validate(regions) {
  if (!regions.length) throw new Error("至少需要一个 Region");
  const index = unique(regions, "Region");
  const costs = new Map();
  const visiting = new Set();
  function visit(region) {
    if (visiting.has(region)) throw new Error("循环引用 " + [...visiting, region].map(r => r.id).join(" → "));
    if (visiting.size >= 32) throw new Error("Region 嵌套超过 32 层");
    if (costs.has(region)) return costs.get(region);
    visiting.add(region);
    const layers = unique(region.layers, region.id + " 图层");
    if (!layers.size) throw new Error(region.id + " 至少需要一个图层");
    unique(region.states, region.id + " 状态");
    for (const state of region.states) {
      if (!state.layers.length || new Set(state.layers).size !== state.layers.length) throw new Error("状态图层为空或重复 " + state.id);
      for (const id of state.layers) if (!layers.has(id)) throw new Error("未知图层 " + id);
    }
    let depth = 1, nodes = layers.size, size = 0;
    for (const layer of region.layers) {
      unique(layer.elements.filter(item => item.id), region.id + "." + layer.id + " 元素");
      validateConnections(layer.elements, require("./objects.cjs").geometryBounds);
      for (const item of walkElements(layer.elements)) {
        nodes++;
        size += JSON.stringify(item).length;
        if (item.type === "svg") continue;
        if (item.type === "group") {
          unique(item.elements.filter(element => element.id), "编组元素");
          continue;
        }
        if (item.type === "text" && item.coords.length === 4) {
          if (typeof item.attrs.content !== "string" && !item.attrs.content?.prop)
            throw new Error("文本框需要 content");
          if (item.attrs.lineHeight !== undefined && !(Number.isFinite(item.attrs.lineHeight) && item.attrs.lineHeight > 0))
            throw new Error("lineHeight 必须为正数");
          if (item.attrs.wrap !== undefined && !["true", "false"].includes(item.attrs.wrap))
            throw new Error("wrap 需要 true 或 false");
        }
        if (item.type === "icon") {
          const { name, ...style } = item.attrs;
          if (typeof name !== "string" || !Object.hasOwn(icons, name)) throw new Error("未知图标 " + name);
          if (Object.keys(style).some(key => !["color", "strokeWidth", "opacity"].includes(key))) throw new Error("未知图标属性");
          validateTokenStyles(style);
          continue;
        }
        if (item.type === "connector") {
          const { from, to, route, end, dash, label, ...style } = item.attrs;
          if (route !== undefined && !["straight", "orthogonal", "curve"].includes(route)) throw new Error("未知连接路线 " + route);
          if (end !== undefined && !["none", "arrow"].includes(end)) throw new Error("未知连接箭头 " + end);
          if (dash !== undefined && (typeof dash !== "string" || !/^\d+(?:\.\d+)?(?:\s+\d+(?:\.\d+)?)*$/u.test(dash))) throw new Error("无效的虚线间隔");
          if (Object.keys(style).some(key => !["stroke", "strokeWidth", "opacity"].includes(key))) throw new Error("未知连接属性");
          validateTokenStyles(style);
          continue;
        }
        if (!isInstance(item)) {
          validateTokenStyles(item.attrs);
          for (const key of Object.keys(item.attrs)) if (!styles.has(key) && !(item.type === "text" && item.coords.length === 4 && ["content", "lineHeight", "wrap"].includes(key))) throw new Error("未知图形属性 " + key);
          continue;
        }
        const child = index.get(item.type);
        if (!child) throw new Error("未知 Region " + item.type);
        for (const [key, val] of Object.entries(item.attrs)) {
          if (key === "state") {
            if (!child.states.some(s => s.id === val)) throw new Error("未知子状态 " + val);
          } else if (!Object.hasOwn(child.props, key)) throw new Error("未知参数 " + key);
        }
        const cost = visit(child);
        nodes += cost.nodes;
        size += cost.size;
        depth = Math.max(depth, cost.depth + 1);
      }
    }
    if (nodes > 20000 || size > 8000000 || depth > 32) throw new Error("Region 展开规模超限 " + region.id);
    visiting.delete(region);
    const cost = { depth, nodes, size };
    costs.set(region, cost);
    return cost;
  }
  regions.forEach(visit);
}

const literal = v => typeof v === "object" ? token(v.prop) : quote(v);

function expressionSource(value) {
  if (value?.fields) {
    return "{ " + Object.entries(value.fields).map(([key, child]) => token(key) + ": " + expressionSource(child)).join(" ") + " }";
  }
  return value?.path ? value.path.map(token).join(".") : literal(value);
}

function field(owner, key) {
  const ref = references.get(owner)?.get(String(key));
  return ref && Object.is(ref.value, owner[key]) ? expressionSource(ref.expression) : literal(owner[key]);
}

function copyMetadata(from, to) {
  const refs = references.get(from);
  if (refs) references.set(to, refs);
  if (trivia.has(from)) trivia.set(to, trivia.get(from));
  return to;
}
function writeElement(item, includeComments = false, includeInside = includeComments, indent = "") {
  const markup = indent + writeElementBody(item, indent);
  return [...(includeComments ? commentLines(item, "before", indent) : []),
    ...(includeInside ? commentLines(item, "inside", indent) : []), markup].join("\n");
}

function writeElementBody(item, indent) {
  const identity = item.id ? " " + (bareId(item.id) && item.type !== "path" ? item.id : "@" + quote(item.id)) : "";
  if (item.type === "svg") {
    const body = item.source;
    return "svg" + identity + " " + (body.includes('"""') || body.endsWith('"') ? quote(body) : '"""' + body + '"""');
  }
  const coords = item.coords.length ? " (" + item.coords.map((_, index) => field(item.coords, index)).join(", ") + ")" : "";
  if (item.type === "group") {
    const inner = indent + "  ";
    return [
      "group" + identity + coords + " {",
      ...item.elements.map(child => writeElement(child, true, true, inner)),
      ...commentLines(item, "end", inner),
      indent + "}",
    ].join("\n");
  }
  const text = item.content === undefined ? "" : " " + field(item, "content");
  const attrs = Object.entries(item.attrs).map(([k]) => token(k) + ": " + field(item.attrs, k));
  return token(originalTypes.get(item) ?? item.type) + identity + coords + text + (attrs.length ? " { " + attrs.join(" ") + " }" : "");
}

function writeAnnotations(node, indent = "") {
  return (node.annotations ?? []).map(({ name, argument }) =>
    indent + "@" + token(name) + (argument === undefined ? "" : "(" + quote(argument) + ")"));
}

function writeRegion(region) {
  const name = obj => token(obj.id) + (obj.id === obj.name ? "" : " " + quote(obj.name));
  const lines = commentLines(region, "before");
  if (region.description !== undefined) lines.push(...region.description.split("\n").map(line => "/// " + line));
  lines.push(...writeAnnotations(region));
  const heading = token(region.id) + (region.name ? " " + quote(region.name) : "");
  lines.push("region " + heading + " (" + field(region, "width") + ", " + field(region, "height") + ") {");
  for (const k of Object.keys(region.props ?? {})) {
    lines.push(...commentLines(region.props, k, "  "), "  prop " + token(k) + " = " + field(region.props, k));
  }
  for (const layer of region.layers) {
    const header = layer.portal
      ? "portal " + name(layer) + " (" + layer.portal.map((_, index) => field(layer.portal, index)).join(", ") + ")"
      : "layer " + name(layer);
    lines.push(...commentLines(layer, "before", "  "), ...writeAnnotations(layer, "  "), "  " + header + " {");
    for (const item of layer.elements ?? []) lines.push(writeElement(item, true, true, "    "));
    lines.push(...commentLines(layer, "end", "    "), "  }");
  }
  for (const state of region.states) {
    lines.push(...commentLines(state, "before", "  "), ...writeAnnotations(state, "  "),
      "  state " + name(state) + " { " + state.layers.map(token).join(" ") + " }");
  }
  return [...lines, ...commentLines(region, "end", "  "), "}"].join("\n");
}

function moduleHeader(module, comments = false) {
  if (!module) return [];
  const lines = comments ? [...module.headerComments] : [];
  for (const { names, path } of module.imports)
    lines.push("import { " + names.map(token).join(", ") + " } from " + quote(path));
  for (const [key, value] of module.declarations)
    lines.push("token " + token(key) + " = " + expressionSource(value));
  return lines;
}

function serializeDocument(document) {
  const { module } = document;
  const imported = new Set(module?.definitions.filter(region => !module.regions.includes(region)));
  const regions = (document.regions ?? [document]).filter(region => !imported.has(region));
  if (imported.size && imported.has(document.regions.find(region => region.id === document.id)))
    throw new Error("请在声明文件中编辑导入的 Region");
  const lines = module ? moduleHeader(module, true) : [];
  const body = regions.map(region => writeRegion(region.id === document.id ? copyMetadata(region, document) : region));
  return [...lines, ...body].join("\n\n") + "\n";
}

function writeDocument(document) {
  const source = serializeDocument(document);
  if (!document.module?.imports.length) readDocument(source);
  return source;
}

function scrubStates(states, layerIds, layersFor = state => state.layers) {
  return states.map(state => copyMetadata(state, { ...state, layers: layersFor(state).filter(id => layerIds.has(id)) }))
    .filter(state => state.layers.length);
}

module.exports = { token, parseRegions, writeElement, moduleHeader, serializeDocument, replaceRegion, readDocument, readDocuments, readSourceRegions, writeDocument, writeRegion, scrubStates, isInstance, walkElements };
