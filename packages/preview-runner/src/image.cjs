const { PNG } = require("pngjs");

function captureBox(svg) {
  const match = /\bviewBox="([^"]+)"/.exec(svg.markup);
  if (!match) throw new Error("Design render has no viewBox.");
  const [x, y, width, height] = match[1].split(/\s+/).map(Number);
  const left = Math.floor(Math.min(0, x));
  const top = Math.floor(Math.min(0, y));
  const w = Math.ceil(x + width) - left;
  const h = Math.ceil(y + height) - top;
  if (!(w >= 1 && h >= 1 && w <= 4096 && h <= 4096 && w * h <= 8_000_000))
    throw new Error("The design capture is outside the supported viewport size.");
  return { x: left, y: top, width: w, height: h, svgX: x - left, svgY: y - top };
}

function validateImage(bytes, { width, height }) {
  if (bytes.length < 24 || bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) !== height)
    throw new Error(`Expected a ${width} × ${height} PNG. Check the capture bounds and display scale.`);
  const image = PNG.sync.read(bytes);
  if (image.width !== width || image.height !== height) throw new Error("Invalid PNG dimensions.");
  const pixels = image.data;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] === 255) continue;
    for (let c = i; c < i + 3; c++) pixels[c] = 255 - Math.round((255 - pixels[c]) * pixels[i + 3] / 255);
  }
  return pixels;
}

// Both Web and native evidence use 1x PNGs, composited over white.
function compareImages(design, actual, { width, height }, tolerance) {
  const expected = validateImage(design, {width, height});
  const received = validateImage(actual, {width, height});
  const output = new PNG({ width, height });
  let count = 0, maxChannelDelta = 0, oneLevelPixels = 0;
  let left = width, top = height, right = -1, bottom = -1;
  for (let i = 0; i < expected.length; i += 4) {
    const delta = Math.max(
      Math.abs(expected[i] - received[i]),
      Math.abs(expected[i + 1] - received[i + 1]),
      Math.abs(expected[i + 2] - received[i + 2]),
    );
    maxChannelDelta = Math.max(maxChannelDelta, delta);
    if (delta === 1) oneLevelPixels++;
    if (delta > tolerance) {
      count++;
      const x = (i / 4) % width;
      const y = Math.floor(i / (4 * width));
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
      output.data.writeUInt32BE(0xdc2660ff, i);
    } else {
      const light = Math.min(255, Math.round(192 + received[i] / 4));
      output.data.writeUInt32BE(light * 0x1010100 + 255, i);
    }
  }
  return {
    count, maxChannelDelta, oneLevelPixels, ratio: count / (width * height),
    bounds: count ? { x: left, y: top, width: right - left + 1, height: bottom - top + 1 } : null,
    image: PNG.sync.write(output),
  };
}

module.exports = { captureBox, compareImages, validateImage };
