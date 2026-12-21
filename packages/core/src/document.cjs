const { icons } = require("./icons.cjs");
const { validateConnections } = require("./connector.cjs");
const { initializeLayout, layoutInstance, writeCoordinate, sizeWarnings } = require("./coordinates.cjs");
const shapes = new Map([["rect", 4], ["circle", 3], ["text", 2], ["path", 0], ["icon", 4], ["connector", 0]]);
const isInstance = item => !item.slot && item.type !== "svg" && item.type !== "group" && !shapes.has(item.type);
const quote = JSON.stringify;
const bareId = id => /^[\p{L}_][\p{L}\p{N}_-]*$/u.test(id);
const token = id => bareId(id) ? id : quote(id);

const { references, originalTypes, trivia, copyMetadata } = require("./metadata.cjs");
const { part, elementPart } = require("./paths.cjs");
const { validateEvents } = require("./events.cjs");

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
  const pattern = /\s+|"""[\s\S]*?"""|"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|->|[\p{L}_](?:[\p{L}\p{N}_]|-(?!>))*|#[a-fA-F0-9]+|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|./gu;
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
  function readAnnotations(allowConditions = false) {
    const annotations = [];
    let condition;
    while (take("@")) {
      const conditional = allowConditions && take("!");
      const annotation = { name: id() };
      if (take("(")) {
        if (peek() !== "{" && !peek()?.startsWith('"')) fail("注解参数需要字符串或 JSON 对象");
        annotation.argument = peek() === "{" ? annotationObject() : string();
        expect(")");
      }
      if (conditional) {
        if (condition) fail("每条声明只能使用一个条件注解");
        if (typeof annotation.argument !== "string" || !annotation.argument.trim())
          fail("条件注解 @!" + annotation.name + " 需要非空字符串");
        annotation.conditional = true;
        condition = annotation;
      }
      annotations.push(annotation);
    }
    return annotations;
  }
  function coordinate() {
    const kind = peek();
    if (["center", "end", "toEnd"].includes(kind) && tokens[i + 1]?.[0] !== ".") {
      i++;
      if (!take("(")) return { kind, value: 0 };
      const offset = value({});
      expect(")");
      return { kind, value: offset };
    }
    const number = value({});
    if (typeof number === "number") {
      if (take("%")) return { kind: "percent", value: number };
      if (peek() === "c" || peek() === "r") {
        if (!/^\d+$/.test(kind) || !Number.isSafeInteger(number) || number < 1)
          fail("行列编号和跨度需要正整数字面量");
        return { kind: id() === "c" ? "column" : "row", value: number };
      }
    }
    return number;
  }
  function numberOrToken() {
    return value({});
  }
  function sizeLimit() {
    if (tokens[i + 1]?.[0] !== "." && take("_")) return null;
    return numberOrToken();
  }
  function tuple(n, read = coordinate) {
    expect("(");
    const values = [];
    if (!take(")")) {
      do { values.push(read()); } while (take(","));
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
  function attributes(item, props, depth) {
    if (depth > 32) fail("插槽嵌套超过 32 层");
    while (!take("}")) {
      const key = id();
      if (Object.hasOwn(item.attrs, key) || Object.hasOwn(item.fills ?? {}, key)) fail("重复属性 " + key);
      if (isInstance(item) && take("{")) {
        const fill = { elements: [] };
        while (peek() !== "}") fill.elements.push(parseItem(props, depth + 1));
        attachTrivia(fill, "end", beforeNextToken());
        expect("}");
        (item.fills ??= Object.create(null))[key] = fill;
        continue;
      }
      expect(":");
      if (isInstance(item) && tokens[i + 1]?.[0] === "{") {
        const fill = { type: id(), attrs: Object.create(null) };
        expect("{");
        attributes(fill, props, depth + 1);
        (item.fills ??= Object.create(null))[key] = fill;
      } else item.attrs[key] = value(props);
    }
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
    if (take("{")) attributes(item, props, depth);
    return item;
  }
  function parseItem(props, depth) {
    const leading = beforeNextToken();
    const start = tokens[i]?.index;
    if (peek() === "@" && tokens[i + 1]?.[0] === "scale")
      fail("实例缩放请使用 scale，去掉前面的 @", start);
    const scale = take("scale");
    const item = element(props, depth);
    if (scale) {
      if (!isInstance(item)) fail("scale 仅适用于 Region 实例", start);
      item.scale = true;
    }
    const end = tokens[i - 1].index + tokens[i - 1][0].length;
    ranges?.set(item, [start, end]);
    attachTrivia(item, "before", leading);
    const inside = [];
    while (comments[commentIndex]?.index < end) inside.push(comments[commentIndex++][0]);
    attachTrivia(item, "inside", inside);
    return item;
  }

  const regions = [];
  const declarations = [];
  const groups = new Map();
  function register(id, kind, condition, expression) {
    if (!condition) return;
    const { name, argument } = condition;
    if (!groups.has(name)) groups.set(name, new Map());
    const choices = groups.get(name);
    if (!choices.has(argument)) choices.set(argument, { names: new Map(), fields: Object.create(null) });
    const { names, fields } = choices.get(argument);
    if (names.has(id)) fail(`@!${name}「${argument}」重复声明 ${id}`);
    names.set(id, kind);
    if (kind === "Token") fields[id] = expression;
  }
  const imports = [];
  const regionRanges = new Map();
  const stateRanges = new Map();
  const eventRanges = new Map();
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
    const start = tokens[i].index;
    const annotations = readAnnotations(true);
    const condition = annotations.find(item => item.conditional);
    if (take("token")) {
      headerComments.push(...leading);
      const name = id();
      expect("=");
      const expression = tokenValue();
      register(name, "Token", condition, expression);
      declarations.push({ name, annotations, condition, expression });
      continue;
    }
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
    register(key, "Region", condition);
    if (!isInstance({ type: key })) fail("Region 名称与内置图元冲突");
    const name = peek()?.startsWith('"') ? id() : undefined;
    const size = peek() === "(" ? tuple([2], numberOrToken) : undefined;
    const props = Object.create(null);
    const region = { id: key, width: size?.[0], height: size?.[1], props, layers: [], states: [] };
    if (!size) region.inheritedSize = true;
    if (name !== undefined) region.name = name;
    if (annotations.length) region.annotations = annotations;
    if (docs.length) region.description = docs.join("\n");
    attachTrivia(region, "before", leading.slice(0, leading.length - docs.length));
    regions.push(region);
    expect("{");
    while (peek() !== "}") {
      const leading = beforeNextToken();
      if (take("slot")) {
        const name = id();
        const slots = region.slots ??= Object.create(null);
        if (region.minSize || region.maxSize || region.col || region.row || region.layers.length || region.states.length || region.events ||
            name === "state" || name === "scale" || !isInstance({ type: name }) || Object.hasOwn(props, name) || Object.hasOwn(slots, name))
          fail("插槽须在尺寸和图层前声明，不能使用保留名或重复名称 " + name);
        slots[name] = take("=") ? { type: id(), attrs: Object.create(null) } : null;
        attachTrivia(slots, name, leading);
        continue;
      }
      if (take("prop")) {
        const name = id();
        if (region.minSize || region.maxSize || region.col || region.row || region.layers.length || region.states.length || region.events ||
            name === "state" || Object.hasOwn(region.slots ?? {}, name) || Object.hasOwn(props, name))
          fail("参数须在尺寸范围、栅格、图层、状态和事件前声明，名称唯一且不能为 state");
        expect("=");
        props[name] = value({});
        attachTrivia(props, name, leading);
        continue;
      }
      if (peek() === "grid") fail("grid 已更名为 col，请使用 col (列数, 边距, 间距)");
      if (["minSize", "maxSize", "col", "row"].includes(peek())) {
        const key = id();
        if (region[key] || region.layers.length || region.states.length || region.events)
          fail(key + " 只能在参数之后、图层、状态和事件之前声明一次");
        region[key] = key === "col" || key === "row" ? tuple([3], numberOrToken) : tuple([2], sizeLimit);
        attachTrivia(region, key, leading);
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
      } else if (peek() === "state" || peek() === "default") {
        const isDefault = take("default");
        expect("state");
        if (isDefault && region.states.some(state => state.default))
          fail("每个 Region 只能声明一个 default state", start);
        const state = { ...named(), layers: [], ...(isDefault && { default: true }) };
        if (annotations.length) state.annotations = annotations;
        expect("{");
        while (peek() !== "}") state.layers.push(id());
        attachTrivia(state, "before", [...leading, ...beforeNextToken()]);
        expect("}");
        region.states.push(state);
        stateRanges.set(state, [start, tokens[i - 1].index + 1]);
      } else if (take("on")) {
        const binding = { type: id() };
        // A target always starts with a layer and a dot. This also disambiguates
        // layers named "in" or "on" from a state filter or the next declaration.
        if (tokens[i + 1]?.[0] === ".") {
          const path = [];
          const segments = ranges && [];
          do {
            const start = tokens[i]?.index;
            const name = id();
            path.push(part(name));
            // A rename can leave comments and quoting on all other segments intact.
            segments?.push({ name, start, end: start + tokens[i - 1][0].length });
          } while (take("."));
          binding.target = path.join(".");
          ranges?.set(binding, segments);
        }
        if (take("in")) binding.state = id();
        if (take("->")) binding.alias = id();
        if (annotations.length) binding.annotations = annotations;
        const end = tokens[i - 1].index + tokens[i - 1][0].length;
        while (comments[commentIndex]?.index < end) leading.push(comments[commentIndex++][0]);
        attachTrivia(binding, "before", leading);
        (region.events ??= []).push(binding);
        eventRanges.set(binding, [start, end]);
      } else fail(annotations.length ? "注解后需要 layer、portal、state、default state 或 on" : "需要 layer、portal、state、default state、on、prop 或 slot");
    }
    attachTrivia(region, "end", beforeNextToken());
    expect("}");
    regionRanges.set(region, [following, tokens[i - 1].index + 1]);
  }
  for (const [name, choices] of groups) {
    const [first, { names: expected }] = choices.entries().next().value;
    for (const [choice, { names: actual }] of choices) {
      for (const key of new Set([...expected.keys(), ...actual.keys()])) {
        if (expected.get(key) !== actual.get(key))
          throw new Error(`@!${name} 的声明不一致：${key} 在「${first}」为 ${expected.get(key) ?? "未声明"}，在「${choice}」为 ${actual.get(key) ?? "未声明"}`);
      }
    }
  }
  return { regions, declarations, groups, imports, comments, headerComments: [...headerComments, ...beforeNextToken()], regionRanges, stateRanges, eventRanges };
}

const regionCondition = region => region.annotations?.find(item => item.conditional);

function resolveSize(region, moduleId, options) {
  const { id, name, description, annotations = [] } = region;
  const size = options.resolveRegionSize?.({ id, name, description, annotations }, moduleId);
  if (size === undefined) throw new Error("省略尺寸时需要宿主通过 resolveRegionSize 提供宽高");
  const { width, height } = size ?? {};
  if (![width, height].every(value => Number.isFinite(value) && value > 0))
    throw new Error("resolveRegionSize 返回的宽高须为正的有限数值");
  region.width = width;
  region.height = height;
}

function link(source, ranges, options) {
  const conditions = new Map();
  const selected = new Map();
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
    for (const [name, choices] of module.groups) {
      if (!conditions.has(name)) conditions.set(name, new Set());
      const values = conditions.get(name);
      for (const choice of choices.keys()) values.add(choice);
      const requested = options.conditions?.[name];
      if (!selected.has(name) || choices.has(requested))
        selected.set(name, choices.has(requested) ? requested : values.values().next().value);
    }
    const enabled = condition => {
      if (!condition) return true;
      const choices = module.groups.get(condition.name);
      const current = selected.get(condition.name);
      return condition.argument === (choices.has(current) ? current : choices.keys().next().value);
    };
    module.inactive = [];
    module.regions = module.regions.filter((region, index) => {
      if (enabled(regionCondition(region))) {
        if (!region.inheritedSize) return true;
        try {
          resolveSize(region, id, options);
          return true;
        } catch (cause) {
          const offset = module.regionRanges.get(region)[0];
          const line = text.slice(0, offset).split("\n").length;
          const message = cause instanceof Error ? cause.message : String(cause);
          const error = new Error(`第${line}行：${region.id} ${message}`, { cause });
          if (!options.onRegionSizeError) throw error;
          options.onRegionSizeError(error, id);
        }
      }
      module.inactive.push({ index, region, raw: text.slice(...module.regionRanges.get(region)) });
      return false;
    });
    for (const region of module.regions) bind(region.id, { region });
    module.tokens = new Map();
    for (const { name, condition, expression } of module.declarations) {
      if (!enabled(condition)) continue;
      bind(name, { expression, module });
      module.tokens.set(name, expression);
    }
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
  function resolve(expression, module, strict = false, cache = resolved) {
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
    if (cache.has(target)) return cache.get(target);
    resolving.add(target);
    const value = resolve(target, binding.module, true, cache);
    resolving.delete(target);
    cache.set(target, value);
    return value;
  }
  // Hosts may inspect resolved alternatives without changing the live bindings.
  function inspectTokens(module) {
    for (const [name, choices] of module.groups) {
      if (choices.size < 2 || !Object.keys(choices.values().next().value.fields).length) continue;
      const variants = new Map();
      for (const [choice, { fields }] of choices) {
        const scope = { bindings: new Map(module.bindings) };
        for (const [id, binding] of scope.bindings)
          if (binding.module === module)
            scope.bindings.set(id, { module: scope, expression: fields[id] ?? binding.expression });
        const cache = new Map();
        const evaluate = expression => expression?.fields
          ? Object.fromEntries(Object.entries(expression.fields).map(([key, value]) => [key, evaluate(value)]))
          : resolve(expression, scope, true, cache);
        variants.set(choice, evaluate({ fields }));
      }
      options.inspectTokens(name, variants);
    }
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
  function coordinates(owner, keys, module, positiveAt, node) {
    keys.forEach((key, index) => {
      const rule = owner[key];
      if (node && rule?.kind) {
        const expression = rule.value;
        rule.value = resolve(expression, module, true);
        if (!Number.isFinite(rule.value)) throw new Error(rule.kind + " 偏移须为有限数值");
        if (expression?.path) rule.token = expressionSource(expression);
        (node.coordRules ??= {})[key] = rule;
        return;
      }
      assign(owner, key, module);
      if (!Number.isFinite(owner[key]) || (index >= positiveAt && owner[key] <= 0))
        throw new Error("坐标须为有限数值，尺寸须为正数");
    });
  }
  function elements(items, module, slots = {}) {
    for (const item of items) {
      if (item.coords) coordinates(item.coords, Object.keys(item.coords), module, 2, item);
      if (isInstance(item) && Object.hasOwn(slots, item.type)) {
        if (item.scale || item.fills || Object.keys(item.attrs).length) throw new Error("插槽放置只接受外框 " + item.type);
        item.slot = true;
        continue;
      }
      const child = isInstance(item) && module.bindings.get(item.type)?.region;
      const declaredSlots = child?.slots ?? (!child && isInstance(item) ? options.fragmentSlots?.get(item.type) : undefined);
      for (const key of Object.keys(item.attrs ?? {})) {
        if (!Object.hasOwn(declaredSlots ?? {}, key)) {
          assign(item.attrs, key, module);
          continue;
        }
        const ref = item.attrs[key];
        const type = typeof ref === "string" ? ref : ref?.path?.length === 1 ? ref.path[0] : ref?.prop;
        if (!type || !isInstance({ type })) throw new Error("插槽需要 Region 引用 " + key);
        (item.fills ??= Object.create(null))[key] = { type, attrs: Object.create(null) };
        delete item.attrs[key];
      }
      for (const [key, fill] of Object.entries(item.fills ?? {})) {
        if ((child || declaredSlots) && !Object.hasOwn(declaredSlots ?? {}, key)) throw new Error("未知插槽 " + key);
        if (fill.type && !isInstance(fill)) throw new Error("插槽需要 Region 引用 " + key);
        if (fill.elements) elements(fill.elements, module);
        else elements([fill], module);
      }
      if (Object.hasOwn(item, "content")) assign(item, "content", module);
      if (item.elements) elements(item.elements, module, slots);
      if (!isInstance(item)) continue;
      if (!child && !options.allowUnknown) throw new Error("未知 Region " + item.type);
      if (child && regionIds.get(child) !== item.type) {
        originalTypes.set(item, item.type);
        item.type = regionIds.get(child);
      }
    }
  }
  for (const module of modules.values()) {
    if (options.inspectTokens) inspectTokens(module);
    verifyTokens(Object.fromEntries(module.tokens), module);
    for (const region of module.regions) {
      coordinates(region, ["width", "height"], module, 0);
      for (const key of ["minSize", "maxSize"]) {
        const limits = region[key];
        if (!limits) continue;
        for (const axis of [0, 1]) {
          if (limits[axis] === null) continue;
          assign(limits, axis, module);
          if (!Number.isFinite(limits[axis]) || limits[axis] <= 0)
            throw new Error(region.id + " " + key + " 需要正的有限数值或 _");
        }
      }
      for (const axis of [0, 1]) {
        if ((region.minSize?.[axis] ?? 0) > (region.maxSize?.[axis] ?? Infinity))
          throw new Error(region.id + " " + (axis ? "高度" : "宽度") + "的 minSize 不能大于 maxSize");
      }
      const warnings = sizeWarnings(region, true);
      if (warnings.length) throw new Error(region.id + " 默认" + warnings.join("，"));
      for (const key of ["col", "row"]) {
        if (region[key]) coordinates(region[key], [0, 1, 2], module, 3);
      }
      for (const key of Object.keys(region.props)) assign(region.props, key, module);
      for (const fill of Object.values(region.slots ?? {})) {
        if (fill && !isInstance(fill)) throw new Error("插槽默认值需要 Region 引用 " + fill.type);
        if (fill) elements([fill], module);
      }
      for (const layer of region.layers) {
        if (layer.portal) coordinates(layer.portal, Object.keys(layer.portal), module, 2, layer);
        elements(layer.elements, module, region.slots);
      }
      region.id = regionIds.get(region);
      initializeLayout(region);
    }
  }
  const selectors = Array.from(conditions, ([name, values]) =>
    ({ name, values: [...values], selected: selected.get(name) }));
  // Track imports at link time. Newly inserted or extracted Regions are always local.
  const imported = [...modules.values()].filter(module => module !== root).flatMap(module => module.regions);
  return { ...root, selectors, imported: new Set(imported), definitions: [...root.regions, ...imported] };
}

function parseRegions(source, ranges, options) {
  return link(source, ranges, { ...options, allowUnknown: true }).regions;
}

function replaceRegion(source, definition, options) {
  const document = parseModule(source);
  const parsed = parseModule(definition);
  if (parsed.regions.length !== 1 || parsed.imports.length || parsed.declarations.length)
    throw new Error("请提供单个 Region 定义");
  const [region] = parsed.regions;
  const condition = regionCondition(region);
  const original = document.regions.find(item => item.id === region.id &&
    regionCondition(item)?.name === condition?.name && regionCondition(item)?.argument === condition?.argument);
  const [start, end] = document.regionRanges.get(original) ?? [source.length, source.length];
  const replacement = definition.trim();
  const after = original
    ? source.slice(0, start) + replacement + source.slice(end)
    : source.trimEnd() + "\n\n" + replacement + "\n";
  if (!document.imports.length) readDocument(after, undefined, options);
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
    ...(module.selectors.length ? { conditions: module.selectors } : {}),
    ...(module.comments.length || module.imports.length || module.declarations.length || module.groups.size || module.inactive.length ? { module } : {}),
  };
}

function readDocuments(source, options = {}) {
  const module = link(source, undefined, options);
  if (module.definitions.length) validate(module.definitions);
  return module.regions.map(region => selectRegion(module, region));
}

function readSourceRegions(source) {
  const { regions, regionRanges, stateRanges, eventRanges } = parseModule(source);
  return regions.map(region => ({
    id: region.id,
    name: region.name,
    description: region.description,
    annotations: region.annotations,
    ...(region.inheritedSize && { inheritedSize: true }),
    range: regionRanges.get(region),
    ...(region.events && { events: region.events.map(event => ({ ...event, range: eventRanges.get(event) })) }),
    states: region.states.map(state => ({
      id: state.id, name: state.name, range: stateRanges.get(state),
      ...(state.default && { default: true }),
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
function* walkElements(elements, includeFills = false) {
  for (const element of elements) {
    yield element;
    if (element.elements) yield* walkElements(element.elements, includeFills);
    if (includeFills) for (const fill of Object.values(element.fills ?? {}))
      yield* walkElements(fill.elements ?? [fill], true);
  }
}

// Inline fills have no design size. Evaluate their rules only on a placement copy.
function inlineRegion(name, elements) {
  return { id: name, width: 0, height: 0, props: {}, states: [],
    layers: [{ id: "Main", name: "Main", elements }] };
}

function resolveSlot(region, item, fills) {
  const fill = Object.hasOwn(fills ?? {}, item.type) ? fills[item.type] : region.slots[item.type];
  return fill?.type ? { ...fill, coords: item.coords } :
    { type: item.type, coords: item.coords, attrs: {}, inline: inlineRegion(item.type, fill?.elements ?? []) };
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
    const states = unique(region.states, region.id + " 状态");
    for (const state of region.states) {
      if (!state.layers.length || new Set(state.layers).size !== state.layers.length) throw new Error("状态图层为空或重复 " + state.id);
      for (const id of state.layers) if (!layers.has(id)) throw new Error("未知图层 " + id);
    }
    if (region.events) validateEvents(region, layers, states);
    let depth = 1, nodes = layers.size, size = 0;
    const placements = new Map();
    function include(item, count = 1, extraDepth = 1) {
      const child = item.elements ? inlineRegion("slot", item.elements) : index.get(item.type);
      if (!child) throw new Error("未知 Region " + item.type);
      for (const [key, val] of Object.entries(item.attrs ?? {})) {
        if (key === "state") {
          if (!child.states.some(s => s.id === val)) throw new Error("未知子状态 " + val);
        } else if (!Object.hasOwn(child.props, key)) throw new Error("未知参数 " + key);
      }
      const cost = visit(child);
      nodes += count * cost.nodes;
      size += count * cost.size;
      depth = Math.max(depth, cost.depth + extraDepth);
      for (const [name, fill] of Object.entries(item.fills ?? {}))
        include(fill, count * (cost.placements.get(name) ?? 1), extraDepth + 1);
    }
    for (const layer of region.layers) {
      unique(layer.elements.filter(item => item.id), region.id + "." + layer.id + " 元素");
      validateConnections(layer.elements, require("./objects.cjs").geometryBounds);
      for (const item of walkElements(layer.elements)) {
        nodes++;
        size += JSON.stringify(item).length;
        if (item.slot) {
          placements.set(item.type, (placements.get(item.type) ?? 0) + 1);
          continue;
        }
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
        include(item);
      }
    }
    for (const [name, fill] of Object.entries(region.slots ?? {}))
      if (fill) include(fill, placements.get(name) ?? 1);
    if (nodes > 20000 || size > 8000000 || depth > 32) throw new Error("Region 展开规模超限 " + region.id);
    visiting.delete(region);
    const cost = { depth, nodes, size, placements };
    costs.set(region, cost);
    return cost;
  }
  regions.forEach(visit);
  // Validate instance sizes only after checking recursion and expansion limits.
  function checkInstances(items, path, region, fills) {
    items.forEach((item, i) => {
      const target = path + "." + elementPart(item, i);
      if (item.elements) return checkInstances(item.elements, target, region, fills);
      if (item.slot) item = resolveSlot(region, item, fills);
      if (!isInstance(item)) return;
      const child = item.inline ?? index.get(item.type);
      const instance = layoutInstance(child, item, target);
      if (instance !== child || item.fills) checkLayers(instance, target, item.fills);
    });
  }
  function checkLayers(region, path, fills) {
    for (const layer of region.layers) checkInstances(layer.elements, path + "." + part(layer.id), region, fills);
  }
  regions.forEach(region => checkLayers(region, part(region.id)));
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

function writeElement(item, includeComments = false, includeInside = includeComments, indent = "") {
  const markup = indent + (item.scale ? "scale " : "") + writeElementBody(item, indent);
  return [...(includeComments ? commentLines(item, "before", indent) : []),
    ...(includeInside ? commentLines(item, "inside", indent) : []), markup].join("\n");
}

function writeElementBody(item, indent) {
  const identity = item.id ? " " + (bareId(item.id) && item.type !== "path" ? item.id : "@" + quote(item.id)) : "";
  if (item.type === "svg") {
    const body = item.source;
    return "svg" + identity + " " + (body.includes('"""') || body.endsWith('"') ? quote(body) : '"""' + body + '"""');
  }
  const coords = item.coords?.length ? " (" + coordinateSource(item, item.coords) + ")" : "";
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
  const type = originalTypes.get(item) ?? item.type;
  if (item.fills) {
    const inner = indent + "  ";
    const lines = [token(type) + identity + coords + " {", ...attrs.map(a => inner + a)];
    for (const [name, fill] of Object.entries(item.fills)) {
      const prefix = inner + token(name);
      if (fill.elements) {
        lines.push(prefix + " {", ...fill.elements.map(e => writeElement(e, true, true, inner + "  ")),
          ...commentLines(fill, "end", inner + "  "), inner + "}");
      } else lines.push(prefix + ": " + writeElementBody(fill, inner));
    }
    return [...lines, indent + "}"].join("\n");
  }
  return (type === "scale" ? quote(type) : token(type)) + identity + coords + text + (attrs.length ? " { " + attrs.join(" ") + " }" : "");
}

function coordinateSource(owner, coords) {
  return coords.map((_, index) => writeCoordinate(owner, coords, index, field(coords, index))).join(", ");
}

function annotationSource({ name, argument, conditional }) {
  return (conditional ? "@!" : "@") + token(name) + (argument === undefined ? "" : "(" + quote(argument) + ")");
}

function writeAnnotations(node, indent = "") {
  return (node.annotations ?? []).map(annotation => indent + annotationSource(annotation));
}

function writeEventTarget(binding) {
  return binding.target.split(".").map(decodeURIComponent).map(token).join(".");
}

function writeRegion(region) {
  const name = obj => token(obj.id) + (obj.id === obj.name ? "" : " " + quote(obj.name));
  const lines = commentLines(region, "before");
  if (region.description !== undefined) lines.push(...region.description.split("\n").map(line => "/// " + line));
  lines.push(...writeAnnotations(region));
  const heading = token(region.id) + (region.name ? " " + quote(region.name) : "");
  const size = region.inheritedSize ? "" : " (" + field(region, "width") + ", " + field(region, "height") + ")";
  lines.push("region " + heading + size + " {");
  for (const k of Object.keys(region.props ?? {})) {
    lines.push(...commentLines(region.props, k, "  "), "  prop " + token(k) + " = " + field(region.props, k));
  }
  for (const [key, fill] of Object.entries(region.slots ?? {})) {
    lines.push(...commentLines(region.slots, key, "  "), "  slot " + token(key) + (fill ? " = " + token(originalTypes.get(fill) ?? fill.type) : ""));
  }
  for (const key of ["minSize", "maxSize", "col", "row"]) {
    const tuple = region[key];
    if (!tuple) continue;
    const values = tuple.map((value, index) => value === null ? "_" : field(tuple, index));
    lines.push(...commentLines(region, key, "  "), "  " + key + " (" + values.join(", ") + ")");
  }
  for (const layer of region.layers) {
    const header = layer.portal
      ? "portal " + name(layer) + " (" + coordinateSource(layer, layer.portal) + ")"
      : "layer " + name(layer);
    lines.push(...commentLines(layer, "before", "  "), ...writeAnnotations(layer, "  "), "  " + header + " {");
    for (const item of layer.elements ?? []) lines.push(writeElement(item, true, true, "    "));
    lines.push(...commentLines(layer, "end", "    "), "  }");
  }
  for (const state of region.states) {
    lines.push(...commentLines(state, "before", "  "), ...writeAnnotations(state, "  "),
      "  " + (state.default ? "default " : "") + "state " + name(state) + " { " + state.layers.map(token).join(" ") + " }");
  }
  for (const event of region.events ?? []) {
    const target = event.target ? " " + writeEventTarget(event) : "";
    const state = event.state ? " in " + token(event.state) : "";
    const alias = event.alias ? " -> " + token(event.alias) : "";
    lines.push(...commentLines(event, "before", "  "), ...writeAnnotations(event, "  "),
      "  on " + token(event.type) + target + state + alias);
  }
  return [...lines, ...commentLines(region, "end", "  "), "}"].join("\n");
}

function moduleHeader(module, comments = false) {
  if (!module) return [];
  const lines = comments ? [...module.headerComments] : [];
  for (const { names, path } of module.imports)
    lines.push("import { " + names.map(token).join(", ") + " } from " + quote(path));
  for (const { name, annotations, expression } of module.declarations)
    lines.push([...annotations.map(annotationSource), "token " + token(name) + " = " + expressionSource(expression)].join(" "));
  return lines;
}

function serializeDocument(document) {
  const { module } = document;
  const imported = module?.imported;
  const regions = (document.regions ?? [document]).filter(region => !imported?.has(region));
  if (imported?.size && [...imported].some(region => region.id === document.id))
    throw new Error("请在声明文件中编辑导入的 Region");
  const lines = module ? moduleHeader(module, true) : [];
  const body = regions.map(region => writeRegion(region.id === document.id ? copyMetadata(region, document) : region));
  for (const { index, region, raw } of module?.inactive ?? [])
    body.splice(index, 0, [...commentLines(region, "before"), raw].join("\n"));
  return [...lines, ...body].join("\n\n") + "\n";
}

function writeDocument(document, options) {
  const source = serializeDocument(document);
  if (!document.module?.imports.length) {
    // Validate the omitted-size form even when the caller only kept the resolved document.
    const inherited = new Map((document.regions ?? [document])
      .filter(region => region.inheritedSize).map(region => [region.id, region]));
    readDocument(source, undefined, {
      ...options,
      resolveRegionSize: options?.resolveRegionSize ?? (region => inherited.get(region.id)),
      conditions: Object.fromEntries((document.conditions ?? []).map(item => [item.name, item.selected])),
    });
  }
  return source;
}

function scrubStates(states, layerIds, layersFor = state => state.layers) {
  return states.map(state => copyMetadata(state, { ...state, layers: layersFor(state).filter(id => layerIds.has(id)) }))
    .filter(state => state.layers.length);
}

module.exports = { resolveSlot, token, parseRegions, writeElement, moduleHeader, serializeDocument, replaceRegion, readDocument, readDocuments, readSourceRegions, writeDocument, writeRegion, scrubStates, isInstance, walkElements };
