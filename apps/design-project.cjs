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
    throw new Error("工程配置需要非空 name 和 surfaces 对象。");
  if (Object.hasOwn(config, "windows"))
    throw new Error("请将 windows 迁移到 surfaces，具名视口请使用 viewports。");
  const modern = Object.hasOwn(config, "surfaces");
  if (modern && Object.hasOwn(config, "devices"))
    throw new Error("工程配置只能使用 surfaces 或旧版 devices 中的一项。");
  const definitions = modern ? config.surfaces : config.devices;
  if (!object(definitions)) throw new Error("工程配置需要 surfaces 对象。");
  const surfaces = Object.create(null);
  for (const [name, input] of Object.entries(definitions)) {
    if (!name || name.trim() !== name || (modern && name.includes("/")))
      throw new Error("视窗名不能为空、带有首尾空格或包含 /。");
    const settings = typeof input === "string" ? { preset: input } : input;
    if (!object(settings)) throw new Error(name + " 需要预设名称或视窗对象。");
    if (Object.hasOwn(settings, "surface"))
      throw new Error(name + " 不再支持 surface 分组，请直接在 surfaces 下定义宿主空间。");
    const preset = settings.preset === undefined ? {} : presets.get(settings.preset);
    if (!preset) throw new Error(name + " 的视窗预设不存在：" + settings.preset);
    function number(key, value, positive = false) {
      if (!Number.isFinite(value) || value < 0 || (positive && value === 0))
        throw new Error(name + " 的 " + key + (positive ? " 必须大于 0。" : " 必须为非负有限数值。"));
      return value;
    }
    const width = number("width", Object.hasOwn(settings, "width") ? settings.width : preset.width, true);
    const height = number("height", Object.hasOwn(settings, "height") ? settings.height : preset.height, true);
    const single = Object.hasOwn(settings, "viewport");
    const named = Object.hasOwn(settings, "viewports");
    if (single && named) throw new Error(name + " 的 viewport 和 viewports 不能同时使用。");
    const viewports = Object.create(null);
    const viewportMode = named ? "named" : single ? "single" : "full";
    if (single || named) {
      const key = named ? "viewports" : "viewport";
      const input = settings[key];
      if (!object(input) || !Object.keys(input).length)
        throw new Error(name + " 的 " + key + " 需要非空对象。");
      for (const [area, value] of named ? Object.entries(input) : [["default", input]]) {
        if (!area || area.trim() !== area || area.includes("/"))
          throw new Error(name + " 的视口名称不能为空、带有首尾空格或包含 /。");
        const field = named ? "viewports." + area : "viewport";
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
    } else viewports.default = { x: 0, y: 0, width, height };
    const radius = number("radius", Object.hasOwn(settings, "radius") ? settings.radius : preset.radius ?? 0);
    if (Object.hasOwn(settings, "safeArea") && !object(settings.safeArea))
      throw new Error(name + " 的 safeArea 需要对象。");
    const safeArea = { ...emptyInsets, ...preset.safeArea };
    for (const edge of Object.keys(safeArea))
      if (Object.hasOwn(settings.safeArea ?? {}, edge)) safeArea[edge] = number("safeArea." + edge, settings.safeArea[edge]);
    const content = viewports.default ?? { width, height };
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
    surfaces[name] = { width, height, radius, safeArea, viewports, viewportMode, ...assets,
      ...(preset.chrome && { chrome: preset.chrome }) };
  }
  const flows = Object.create(null);
  if (Object.hasOwn(config, "flows")) {
    if (!object(config.flows)) throw new Error("工程配置的 flows 需要对象。");
    for (const [surface, steps] of Object.entries(config.flows)) {
      if (!Object.hasOwn(surfaces, surface)) throw new Error("流程引用了未知 Surface「" + surface + "」。");
      if (!Array.isArray(steps) || steps.some(step =>
        !object(step) || ["from", "to", "label"].some(field => typeof step[field] !== "string" || !step[field].trim())))
        throw new Error("「" + surface + "」的流程需要包含 from、to 和 label 的跳转列表。");
      const triggers = new Set();
      flows[surface] = steps.map(({ from, to, label, event }) => {
        if (event === undefined) return { from, to, label };
        if (typeof event !== "string" || !event.trim())
          throw new Error("「" + surface + "」的流程 event 需要非空字符串。");
        const key = JSON.stringify([from, event]);
        if (triggers.has(key))
          throw new Error("「" + surface + "」的流程重复绑定「" + from + "」的事件「" + event + "」。");
        triggers.add(key);
        return { from, to, label, event };
      });
    }
  }
  return { name: config.name.trim(), surfaces, devices: surfaces, flows };
}

function annotation(region, name) {
  const value = region.annotations?.find(item => !item.conditional && item.name === name)?.argument;
  return typeof value === "string" ? value.trim() : undefined;
}

function projectViewport(region) {
  const note = region.annotations?.find(item => !item.conditional && item.name === "viewport");
  if (!note) {
    const surface = annotation(region, "device");
    return surface ? { surface } : undefined;
  }
  const parts = typeof note.argument === "string" ? note.argument.trim().split("/") : [];
  if (parts.length < 1 || parts.length > 2 || parts.some(part => !part || part.trim() !== part))
    throw new Error('@viewport 需要 "Surface 名" 或 "Surface 名/视口名"。');
  return { surface: parts[0], name: parts[1] };
}

function resolveProjectViewport(surfaces, reference) {
  const { surface, name } = reference;
  if (!surfaces || !Object.hasOwn(surfaces, surface))
    throw new Error(`引用的 Surface「${surface}」缺少有效尺寸，请检查 lloom.design.json 的 surfaces。`);
  const definition = surfaces[surface];
  if (definition.viewportMode === "named" && name === undefined)
    throw new Error(`Surface「${surface}」使用 viewports，请用 @viewport("${surface}/视口名") 明确指定视口。`);
  if (definition.viewportMode !== "named" && name !== undefined)
    throw new Error(`Surface「${surface}」只有一个未命名视口，请用 @viewport("${surface}")。`);
  const viewport = definition.viewports[name ?? "default"];
  if (!viewport) throw new Error(`Surface「${surface}」未声明视口「${name}」。`);
  return viewport;
}

function projectSizeResolver(surfaces) {
  return region => {
    const reference = projectViewport(region);
    if (!annotation(region, "page") || !reference)
      throw new Error("省略尺寸需要 @page 和 @viewport");
    return resolveProjectViewport(surfaces, reference);
  };
}

module.exports = { annotation, projectViewport, resolveProjectViewport, projectSizeResolver, readDesignProject };
