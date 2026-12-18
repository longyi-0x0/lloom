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
  if (!object(config) || typeof config.name !== "string" || !config.name.trim() || !object(config.devices))
    throw new Error("工程配置需要非空 name 和 devices 对象。");
  const devices = Object.create(null);
  for (const [name, input] of Object.entries(config.devices)) {
    if (!name || name.trim() !== name) throw new Error("设备名不能为空或带有首尾空格。");
    const settings = typeof input === "string" ? { preset: input } : input;
    if (!object(settings)) throw new Error(name + " 需要预设名称或设备对象。");
    const preset = settings.preset === undefined ? {} : presets.get(settings.preset);
    if (!preset) throw new Error(name + " 的设备预设不存在：" + settings.preset);
    function number(key, value, positive = false) {
      if (!Number.isFinite(value) || value < 0 || (positive && value === 0))
        throw new Error(name + " 的 " + key + (positive ? " 必须大于 0。" : " 必须为非负有限数值。"));
      return value;
    }
    const width = number("width", Object.hasOwn(settings, "width") ? settings.width : preset.width, true);
    const height = number("height", Object.hasOwn(settings, "height") ? settings.height : preset.height, true);
    let viewport;
    if (Object.hasOwn(settings, "viewport")) {
      const input = settings.viewport;
      if (!object(input)) throw new Error(name + " 的 viewport 需要对象。");
      viewport = {
        x: number("viewport.x", input.x),
        y: number("viewport.y", input.y),
        width: number("viewport.width", input.width, true),
        height: number("viewport.height", input.height, true),
      };
      if (viewport.x + viewport.width > width || viewport.y + viewport.height > height)
        throw new Error(name + " 的 viewport 超出设备外框。");
    }
    const radius = number("radius", Object.hasOwn(settings, "radius") ? settings.radius : preset.radius ?? 0);
    if (Object.hasOwn(settings, "safeArea") && !object(settings.safeArea))
      throw new Error(name + " 的 safeArea 需要对象。");
    const safeArea = { ...emptyInsets, ...preset.safeArea };
    for (const edge of Object.keys(safeArea))
      if (Object.hasOwn(settings.safeArea ?? {}, edge)) safeArea[edge] = number("safeArea." + edge, settings.safeArea[edge]);
    const content = viewport ?? { width, height };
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
    devices[name] = { width, height, radius, safeArea, viewport, ...assets, ...(preset.chrome && { chrome: preset.chrome }) };
  }
  return { name: config.name.trim(), devices };
}

function annotation(region, name) {
  const value = region.annotations?.find(item => !item.conditional && item.name === name)?.argument;
  return typeof value === "string" ? value.trim() : undefined;
}

function projectSizeResolver(devices) {
  return region => {
    const device = annotation(region, "device");
    if (!annotation(region, "page") || !device)
      throw new Error("省略尺寸需要 @page 和 @device");
    if (!devices || !Object.hasOwn(devices, device))
      throw new Error(`引用的设备「${device}」缺少有效尺寸，请检查 lloom.design.json 的 devices。`);
    return devices[device].viewport ?? devices[device];
  };
}

module.exports = { annotation, projectSizeResolver, readDesignProject };
