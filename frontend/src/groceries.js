import { perKg } from "./deals.js";

export const locations = ["Garde-manger", "Réfrigérateur", "Congélateur"];

export function purchaseLocation(row, selections) {
  return selections[row.id] ?? row.location ?? (row.state === "raw" ? locations[1] : locations[0]);
}

export function purchases(rows, checked, selections) {
  return rows.filter(row => row.buy > 0 && checked.includes(row.id)).map(row => ({
    name: row.name, amount: row.buy, unit: row.unit, state: row.state ?? null,
    location: purchaseLocation(row, selections),
  }));
}

export function measure(value, unit = "g") {
  return value.toLocaleString("fr-CA", { maximumFractionDigits: 4 }) + (unit ? " " + unit : "");
}

export function displayName(item) {
  return item.name + (item.state ? (item.state === "dry" ? " (sec)" : " (cru)") : "");
}

function foodKey(name, state, unit) {
  const normalized = name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
    .replaceAll("’", "'").replaceAll("œ", "oe");
  return JSON.stringify(unit === "g" ? [normalized, state] : [normalized, state, unit]);
}

export function groceries(plan, inventory = []) {
  const rows = new Map();
  for (const meal of ["lunch", "dinner"]) {
    for (const item of plan[meal].recipe.ingredients) {
      const name = item.name.trim().replace(/\s+/g, " ");
      const unit = item.unit ?? "g";
      const id = foodKey(name, item.state, unit);
      if (!rows.has(id)) {
        rows.set(id, { id, name, unit, state: item.state, code: item.cnf_code, lunch: 0, dinner: 0 });
      }
      const row = rows.get(id);
      if (row.code !== item.cnf_code) row.code = null;
      row[meal] += item.amount ?? item.quantity_g;
    }
  }
  for (const item of inventory) {
    const key = foodKey(item.name.trim().replace(/\s+/g, " "), item.state, item.unit);
    const row = rows.get(key);
    if (row) {
      row.stock = (row.stock ?? 0) + item.amount;
      row.location ??= item.location;
    }
  }
  for (const row of rows.values()) {
    row.buy = Math.max(0, Number((row.lunch + row.dinner - (row.stock ?? 0)).toFixed(4)));
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, "fr-CA"));
}

export function byStore(items, stores, offers, choices) {
  if (!stores.length) return [{ name: "", items }];
  const groups = stores.map(([id, name]) => ({ id, name, items: [] }));
  for (const item of items) {
    const matches = groups.flatMap(group => offers.filter(o =>
      o.store_id === group.id && o.codes.includes(item.code)));
    if (item.unit === "g") {
      const rate = offer => perKg(offer) ?? Infinity;
      matches.sort((a, b) => rate(a) - rate(b));
    }
    const auto = matches[0]?.store_id ?? groups[0].id;
    const manual = groups.find(g => g.id === choices[item.id]);
    const group = manual ?? groups.find(g => g.id === auto);
    const offer = matches.find(o => o.store_id === group.id);
    const note = offer ? (offer.exceptional ? "Rabais exceptionnel · −" + offer.percent + " % · " : "Circulaire · ") + offer.price.toFixed(2).replace(".", ",") +
      " $" + (offer.unit || " · format à vérifier") + " · au " + offer.until : "";
    const alternatives = matches.filter(o => o !== offer && o.url);
    group.items.push({ ...item, offer, alternatives, note, manual: manual?.id, auto });
  }
  return groups;
}

export function copyText(groups, checked) {
  return groups.flatMap(group => {
    const lines = group.items.filter(i => !checked.includes(i.id)).map(i =>
      displayName(i) + " — " + measure(i.buy, i.unit) + (i.note ? " · " + i.note : ""));
    return lines.length ? [[group.name, ...lines].filter(Boolean).join("\n")] : [];
  }).join("\n\n");
}
