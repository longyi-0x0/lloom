const emptyInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const presets = new Map([
  ["desktop", { width: 1280, height: 800 }],
  ["tablet", { width: 820, height: 1180, radius: 18, safeArea: { top: 24, bottom: 20 } }],
  ["mobile", { width: 390, height: 844, radius: 40, safeArea: { top: 47, bottom: 34 }, chrome: "phone" }],
  ["iPhone 16 Pro", { width: 402, height: 874, radius: 48, safeArea: { top: 62, bottom: 34 }, chrome: "phone" }],
]);
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);

function readDesignProject(source) {
  let config;
  try {
    config = JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new Error("JSON 无效：" + error.message);
  }
  if (!object(config) || typeof config.name !== "string" || !config.name.trim())
    throw new Error("工程配置需要非空 name 和 windows 对象。");
  if (Object.hasOwn(config, "windows") && Object.hasOwn(config, "devices"))
    throw new Error("工程配置只能使用 windows 或旧版 devices 中的一项。");
  const modern = Object.hasOwn(config, "windows");
  const definitions = modern ? config.windows : config.devices;
  if (!object(definitions)) throw new Error("工程配置需要 windows 对象。");
  const windows = Object.create(null);
  for (const [name, input] of Object.entries(definitions)) {
    if (!name || name.trim() !== name || (modern && name.includes("/")))
      throw new Error("视窗名不能为空、带有首尾空格或包含 /。");
    const settings = typeof input === "string" ? { preset: input } : input;
    if (!object(settings)) throw new Error(name + " 需要预设名称或视窗对象。");
    const preset = settings.preset === undefined ? {} : presets.get(settings.preset);
    if (!preset) throw new Error(name + " 的视窗预设不存在：" + settings.preset);
    function number(key, value, positive = false) {
      if (!Number.isFinite(value) || value < 0 || (positive && value === 0))
        throw new Error(name + " 的 " + key + (positive ? " 必须大于 0。" : " 必须为非负有限数值。"));
      return value;
    }
    const width = number("width", Object.hasOwn(settings, "width") ? settings.width : preset.width, true);
    const height = number("height", Object.hasOwn(settings, "height") ? settings.height : preset.height, true);
    let viewports;
    if (Object.hasOwn(settings, "viewport")) {
      const input = settings.viewport;
      if (!object(input) || !Object.keys(input).length)
        throw new Error(name + " 的 viewport 需要非空对象。");
      const rectangle = ["x", "y", "width", "height"].some(key => Object.hasOwn(input, key) && !object(input[key]));
      const entries = rectangle ? [["default", input]] : Object.entries(input);
      viewports = Object.create(null);
      for (const [area, value] of entries) {
        if (!area || area.trim() !== area || area.includes("/"))
          throw new Error(name + " 的内容区名称不能为空、带有首尾空格或包含 /。");
        const field = rectangle ? "viewport" : "viewport." + area;
        if (!object(value)) throw new Error(name + " 的 " + field + " 需要矩形对象。");
        const rect = {
          x: number(field + ".x", value.x),
          y: number(field + ".y", value.y),
          width: number(field + ".width", value.width, true),
          height: number(field + ".height", value.height, true),
        };
        if (rect.x + rect.width > width || rect.y + rect.height > height)
          throw new Error(name + " 的 " + field + " 超出视窗外框。");
        viewports[area] = rect;
      }
    }
    const radius = number("radius", Object.hasOwn(settings, "radius") ? settings.radius : preset.radius ?? 0);
    if (Object.hasOwn(settings, "safeArea") && !object(settings.safeArea))
      throw new Error(name + " 的 safeArea 需要对象。");
    const safeArea = { ...emptyInsets, ...preset.safeArea };
    for (const edge of Object.keys(safeArea))
      if (Object.hasOwn(settings.safeArea ?? {}, edge)) safeArea[edge] = number("safeArea." + edge, settings.safeArea[edge]);
    const content = viewports?.default ?? { width, height };
    if (safeArea.left + safeArea.right >= content.width || safeArea.top + safeArea.bottom >= content.height)
      throw new Error(name + " 的安全区超出画布。");
    const assets = {};
    for (const field of ["overlay", "background"]) {
      if (!Object.hasOwn(settings, field)) continue;
      const path = settings[field];
      if (typeof path !== "string" || !/^(?![\/\\])[^:#?\\]+\.svg$/i.test(path))
        throw new Error(name + " 的 " + field + " 需要相对 SVG 路径。");
      assets[field] = path;
    }
    const surface = settings.surface;
    if (surface !== undefined && (typeof surface !== "string" || !surface.trim() || surface.trim() !== surface))
      throw new Error(name + " 的 surface 需要不带首尾空格的名称。");
    windows[name] = { width, height, radius, safeArea, viewports, ...assets,
      ...(surface !== undefined && { surface }), ...(preset.chrome && { chrome: preset.chrome }) };
  }
  const flows = Object.create(null);
  if (Object.hasOwn(config, "flows")) {
    if (!object(config.flows)) throw new Error("工程配置的 flows 需要对象。");
    const surfaces = new Set(Object.entries(windows).map(([name, window]) => window.surface ?? name));
    for (const [surface, steps] of Object.entries(config.flows)) {
      if (!surfaces.has(surface)) throw new Error("流程引用了未知 Surface「" + surface + "」。");
      if (!Array.isArray(steps) || steps.some(step =>
        !object(step) || ["from", "to", "label"].some(field => typeof step[field] !== "string" || !step[field].trim())))
        throw new Error("「" + surface + "」的流程需要包含 from、to 和 label 的跳转列表。");
      flows[surface] = steps.map(({ from, to, label }) => ({ from, to, label }));
    }
  }
  return { name: config.name.trim(), windows, devices: windows, flows };
}

function annotation(region, name) {
  const value = region.annotations?.find(item => !item.conditional && item.name === name)?.argument;
  return typeof value === "string" ? value.trim() : undefined;
}

function projectViewport(region) {
  const note = region.annotations?.find(item => !item.conditional && item.name === "viewport");
  if (!note) {
    const window = annotation(region, "device");
    return window ? { window, name: "default" } : undefined;
  }
  const parts = typeof note.argument === "string" ? note.argument.trim().split("/") : [];
  if (parts.length < 1 || parts.length > 2 || parts.some(part => !part || part.trim() !== part))
    throw new Error('@viewport 需要 "视窗名" 或 "视窗名/内容区名"。');
  return { window: parts[0], name: parts[1] ?? "default" };
}

function resolveProjectViewport(windows, reference) {
  const { window, name } = reference;
  if (!windows || !Object.hasOwn(windows, window))
    throw new Error(`引用的视窗「${window}」缺少有效尺寸，请检查 lloom.design.json 的 windows。`);
  const definition = windows[window];
  if (definition.viewports && Object.hasOwn(definition.viewports, name)) return definition.viewports[name];
  if (!definition.viewports && name === "default")
    return { x: 0, y: 0, width: definition.width, height: definition.height };
  throw new Error(`视窗「${window}」未声明内容区「${name}」。`);
}

function projectSizeResolver(windows) {
  return region => {
    const reference = projectViewport(region);
    if (!annotation(region, "page") || !reference)
      throw new Error("省略尺寸需要 @page 和 @viewport");
    return resolveProjectViewport(windows, reference);
  };
}

module.exports = { annotation, projectViewport, resolveProjectViewport, projectSizeResolver, readDesignProject };
