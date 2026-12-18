import { validCode } from "./barcode.js";

// Largeurs des quatre bandes de chaque chiffre EAN, en modules.
const widths = ["3211", "2221", "2122", "1411", "1132", "1231", "1114", "1312", "1213", "3112"];
const parity = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG",
  "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

function decode(runs, start, count) {
  const middle = start + 3 + count * 4;
  const end = middle + 5 + count * 4;
  const module = (runs[start] + runs[start + 1] + runs[start + 2]) / 3;
  if (runs[start - 1] < 3 * module || runs[end + 3] < 3 * module) return;
  for (const pos of [start, middle, end]) {
    for (let i = 0; i < (pos === middle ? 5 : 3); i++) {
      if (Math.abs(runs[pos + i] / module - 1) > 0.7) return;
    }
  }
  let pattern = "", code = "";
  for (let i = 0; i < count * 2; i++) {
    const pos = start + 3 + i * 4 + (i >= count ? 5 : 0);
    const bands = runs.slice(pos, pos + 4);
    const scale = bands.reduce((a, b) => a + b) / 7;
    if (Math.abs(scale / module - 1) > 0.55) return;
    const key = bands.map(n => Math.round(n / scale)).join("");
    let digit = widths.indexOf(key);
    if (digit < 0 && i < count && count === 6) {
      digit = widths.indexOf([...key].reverse().join(""));
      pattern += "G";
    } else if (i < count) pattern += "L";
    if (digit < 0) return;
    code += digit;
  }
  if (count === 6) code = parity.indexOf(pattern) + code;
  if (validCode(code)) return code;
}

export function scanLine(line, threshold) {
  const runs = [0];
  for (const pixel of line) {
    const dark = pixel < threshold;
    if (dark === (runs.length % 2 === 1)) runs.push(0);
    runs[runs.length - 1]++;
  }
  for (let start = 1; start + 43 < runs.length; start += 2) {
    const code = (start + 59 < runs.length && decode(runs, start, 6)) || decode(runs, start, 4);
    if (code) return code;
  }
}

export function readPixels(image) {
  const canvas = document.createElement("canvas");
  const w = image.videoWidth || image.width, h = image.videoHeight || image.height;
  const scale = Math.min(1, (image.videoWidth ? 1100 : 2200) / Math.max(w, h));
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { width, height, data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const hits = new Map();
  // Deux lignes distinctes doivent donner le même code avec une clé valide.
  for (const vertical of [false, true]) {
    const length = vertical ? height : width;
    const breadth = vertical ? width : height;
    const line = new Uint8Array(length);
    for (let row = 0; row < (image.videoWidth ? 24 : 100); row++) {
      const y = Math.floor(breadth * (0.5 + (row % 2 ? -row : row) / 220));
      for (let x = 0; x < length; x++) {
        const offset = 4 * (vertical ? x * width + y : y * width + x);
        line[x] = (data[offset] + 2 * data[offset + 1] + data[offset + 2]) / 4;
      }
      const low = Math.min(...line), range = Math.max(...line) - low;
      if (range < 35) continue;
      let code;
      for (const ratio of [0.5, 0.4, 0.6, 0.3, 0.7]) {
        const threshold = low + range * ratio;
        code = scanLine(line, threshold) || scanLine(line.reverse(), threshold);
        if (code) break;
      }
      if (code && hits.has(code)) return code;
      if (code) hits.set(code, true);
    }
  }
  return "";
}

export async function readPhoto(file) {
  const image = await createImageBitmap(file);
  try {
    if ("BarcodeDetector" in window) {
      try {
        const detector = new window.BarcodeDetector({ formats: ["ean_8", "ean_13", "upc_a"] });
        const results = await detector.detect(image);
        const result = results.find(item => validCode(item.rawValue));
        if (result) return result.rawValue;
      } catch {
        // Lecture locale de secours quand le navigateur ne gère pas ces formats.
      }
    }
    return readPixels(image);
  } finally {
    image.close();
  }
}
