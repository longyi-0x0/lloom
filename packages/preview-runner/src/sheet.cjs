const { Resvg } = require("@resvg/resvg-js");
const { readFile, writeFile } = require("node:fs/promises");
const { join } = require("node:path");

const escape = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// Keep the original evidence files lossless. Very large contact sheets are reduced for image clients.
async function comparison(report, directory, destination) {
  const rows = report.cases;
  const cell = Math.max(166, ...rows.map(row => (row.capture?.width ?? 0) + 32));
  const width = 48 + cell * 3;
  const height = 92 + rows.reduce((sum, row) => sum + (row.capture?.height ?? 40) + 82, 0);
  const scale = Math.min(1, 4096 / width, 8192 / height, Math.sqrt(16_000_000 / (width * height)));
  const svg = [`<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(width * scale)}" height="${Math.ceil(height * scale)}" viewBox="0 0 ${width} ${height}" font-family="Arial, sans-serif"><rect width="100%" height="100%" fill="#f4f6fa"/>`];
  function label(x, y, text, size = 14, color = "#25324a") {
    svg.push(`<text x="${x}" y="${y}" font-size="${size}" fill="${color}">${escape(text)}</text>`);
  }
  label(24, 32, report.components[0].region + "   /   " + report.runner, 20);
  ["Design", "Implementation", "Difference"].forEach((name, i) => label(40 + cell * i, 68, name));
  let y = 84;
  for (const row of rows) {
    label(24, y + 16, row.state ?? "Base", 15);
    const h = row.capture?.height ?? 40;
    if (row.visual) {
      label(width - 100, y + 16, (row.visual.diffRatio * 100).toFixed(2) + "%", 14, "#a82851");
      for (const [i, key] of ["design", "actual", "diff"].entries()) {
        const x = 24 + i * cell;
        const data = await readFile(join(directory, row.visual.images[key]), "base64");
        svg.push(`<rect x="${x}" y="${y+26}" width="${cell-8}" height="${h+32}" rx="8" fill="white"/>`,
          `<image x="${x+16}" y="${y+42}" width="${row.capture.width}" height="${h}" href="data:image/png;base64,${data}"/>`);
      }
    } else label(40, y + 56, row.mapping === "present" ? row.execution : row.mapping, 14, "#a82851");
    y += h + 82;
  }
  svg.push("</svg>");
  await writeFile(destination, new Resvg(svg.join("")).render().asPng());
}
module.exports = { comparison };
