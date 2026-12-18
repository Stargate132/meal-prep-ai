import { measure, displayName } from "./groceries";

// Helvetica est une police PDF standard. L'hexadécimal garde le fichier ASCII
// et empêche les noms d'ingrédients de modifier les commandes de dessin.
const winAnsi = { "œ": 156, "Œ": 140, "’": 146, "‘": 145, "–": 150, "—": 151, "…": 133 };
function hex(text) {
  return Array.from(text.normalize("NFC").replace(/\s/g, " "), char => {
    const code = winAnsi[char] ?? char.codePointAt(0);
    return (code > 255 ? 63 : code).toString(16).padStart(2, "0");
  }).join("");
}

function pdfDocument(pages) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count " + pages.length + " /Kids [" +
      pages.map((_, i) => (5 + i * 2) + " 0 R").join(" ") + "] >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
  ];
  for (const stream of pages) {
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] " +
      "/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + (objects.length + 2) + " 0 R >>");
    objects.push("<< /Length " + stream.length + " >>\nstream\n" + stream + "endstream");
  }
  let file = "%PDF-1.4\n";
  let table = "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  objects.forEach((obj, i) => {
    table += String(file.length).padStart(10, "0") + " 00000 n \n";
    file += (i + 1) + " 0 obj\n" + obj + "\nendobj\n";
  });
  file += table + "trailer\n<< /Size " + (objects.length + 1) +
    " /Root 1 0 R >>\nstartxref\n" + file.length + "\n%%EOF\n";
  return new Blob([file], { type: "application/pdf" });
}

export function groceryPdf(items, checked) {
  const pages = [];
  const purple = "0.36 0.2 0.66";
  const ink = "0.16 0.13 0.24";
  const muted = "0.38 0.36 0.44";
  const date = new Date().toLocaleDateString("fr-CA");
  const remaining = items.filter(item => !checked.includes(item.id)).length;
  const rowHeight = items.length > 24 ? 22 : 25;
  const context = document.createElement("canvas").getContext("2d");
  let page, y;

  function text(value, x, size = 10, color = ink, bold = false, right = false) {
    context.font = (bold ? "bold " : "") + size + "px Arial";
    if (right) x -= context.measureText(value).width;
    page += "BT /F" + (bold ? 2 : 1) + " " + size + " Tf " + color + " rg " +
      x.toFixed(2) + " " + y + " Td <" + hex(value) + "> Tj ET\n";
  }

  function startPage() {
    page = "";
    y = 748;
    text("MEAL PREP AI", 40, 10, purple, true);
    text(date, 572, 10, muted, false, true);
    y -= 32;
    text("Liste d’épicerie", 40, 24, ink, true);
    text(remaining + " à acheter sur " + items.length, 572, 11, purple, true, true);
    page += "0.94 0.92 0.99 rg 36 670 540 26 re f\n";
    y = 679;
    text("INGRÉDIENT", 65, 9, purple, true);
    ["REPAS 1", "REPAS 2", "À ACHETER"].forEach((label, i) =>
      text(label, 398 + i * 84, 9, purple, true, true));
    y = 43;
    text("Quantités pour les deux recettes · Mesures des recettes", 40, 9, muted);
    text("Page " + (pages.length + 1), 572, 9, muted, false, true);
    y = 651;
  }

  let store;
  startPage();
  for (const item of items) {
    const done = checked.includes(item.id);
    const lines = [];
    let name = displayName(item);
    context.font = "11px Arial";
    while (name) {
      let n = Math.min(65, name.length);
      while (n > 1 && context.measureText(name.slice(0, n)).width > 252) n--;
      if (n < name.length && name.lastIndexOf(" ", n) > 0) n = name.lastIndexOf(" ", n);
      lines.push(name.slice(0, n));
      name = name.slice(n).trimStart();
    }
    const heading = item.store && item.store !== store ? 24 : 0;
    if (y - heading - (lines.length - 1) * 14 - (item.note ? 14 : 0) < 72 && y < 651) {
      pages.push(page);
      startPage();
      store = null;
    }
    if (item.store && item.store !== store) {
      store = item.store;
      text(store, 40, 13, purple, true);
      y -= 24;
    }
    page += purple + " RG 1 w 41 " + (y - 2) + " 11 11 re S\n";
    if (done) page += "1.6 w 43 " + (y + 4) + " m 46 " + y + " l 51 " + (y + 7) + " l S\n";
    [item.lunch, item.dinner, item.buy].forEach((amount, i) =>
      text(amount ? measure(amount, item.unit) : "–", 398 + i * 84, 10, i === 2 ? purple : muted, i === 2, true));
    for (const line of lines) {
      if (y < 72) {
        pages.push(page);
        startPage();
      }
      text(line, 65, 11, done ? muted : ink);
      y -= 14;
    }
    if (item.note) {
      text(item.note, 65, 9, purple);
      y -= 14;
    }
    page += "0.87 0.85 0.91 RG 0.5 w 36 " + (y + 4) + " m 576 " + (y + 4) + " l S\n";
    y -= rowHeight - 14;
  }
  pages.push(page);
  return pdfDocument(pages);
}

export function downloadGroceries(items, checked) {
  const url = URL.createObjectURL(groceryPdf(items, checked));
  const link = document.createElement("a");
  link.href = url;
  link.download = "liste-epicerie-" + new Date().toLocaleDateString("fr-CA") + ".pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
