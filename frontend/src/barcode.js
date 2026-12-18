export function validCode(code) {
  if (!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) return false;
  if (/^0+$/.test(code)) return false;
  return [...code].reverse().reduce((sum, digit, i) =>
    sum + Number(digit) * (i % 2 ? 3 : 1), 0) % 10 === 0;
}

export function productDraft(product) {
  const name = [product.product_name_fr, product.product_name, product.product_name_en]
    .find(value => typeof value === "string" && value.trim())?.trim() ?? "";
  const match = String(product.quantity ?? "").trim()
    .match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|l)(?:\s*[℮e])?$/i);
  if (!match) return { name, amount: "", unit: "g" };
  const unit = match[2].toLowerCase();
  const scale = { kg: 1000, g: 1, ml: 1, cl: 10, l: 1000 }[unit];
  const amount = Number(match[1].replace(",", ".")) * scale;
  return { name, amount: amount > 0 ? Number(amount.toFixed(4)) : "", unit: unit.endsWith("l") ? "ml" : "g" };
}

export async function lookupProduct(code, signal) {
  const fields = "code,product_name_fr,product_name,product_name_en,quantity,brands";
  const response = await fetch(
    "https://world.openfoodfacts.org/api/v2/product/" + code + ".json?fields=" + fields,
    { signal, referrerPolicy: "no-referrer", credentials: "omit" },
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error();
  const { product, status } = await response.json();
  if (status !== 1 || !product || String(product.code).padStart(14, "0") !== code.padStart(14, "0")) return null;
  return product;
}
