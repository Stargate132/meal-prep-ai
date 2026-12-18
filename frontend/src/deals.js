const day = 86400000;
const week = day * 7;

export function perKg(offer) {
  const unit = offer.unit?.replace(/\s/g, "").toLowerCase();
  const kg = { "/lb": 0.45359237, "/kg": 1, "/100g": 0.1 }[unit];
  return typeof kg === "number" && offer.codes?.length === 1 &&
    Number.isFinite(offer.price) && offer.price > 0 ? offer.price / kg : null;
}

function product(offer) {
  const name = offer.name.trim().toLowerCase().replace(/\s+/g, " ");
  // Une annonce peut proposer aussi l'aubergine au même prix.
  if (offer.codes[0] === 2225 && name.split(" ou ").some(part => /^courgettes?( vertes?)?$/.test(part)))
    return "2225:courgette";
  return offer.codes[0] + ":" + name;
}

function weekOf(end) {
  // Semaines du lundi au dimanche, à partir de la date de fin de l'annonce.
  return Math.floor((end + 3 * day) / week);
}

export function analyze(offers, history, today) {
  const now = Date.parse(today);
  const current = offers.filter(o => perKg(o) && Date.parse(o.until) >= now);
  const rows = [];
  for (const offer of current) {
    const price = perKg(offer);
    const key = product(offer);
    const weeks = new Map();
    for (const old of history) {
      const end = Date.parse(old?.until);
      const value = perKg(old ?? {});
      if (!value || !Number.isFinite(end) || end >= now || old.store_id !== offer.store_id ||
          typeof old.name !== "string" || product(old) !== key) continue;
      const period = weekOf(end);
      const age = weekOf(Date.parse(offer.until)) - period;
      if (age < 1 || age > 12) continue;
      weeks.set(period, Math.min(value, weeks.get(period) ?? Infinity));
    }
    const values = [...weeks.values()].sort((a,b) => a - b);
    const n = values.length;
    const median = n >= 4 ? (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2 : null;
    const exceptional = median !== null && price <= median * 0.75 + 1e-9;
    const others = current.filter(o => product(o) === key && o.store_id !== offer.store_id)
      .sort((a,b) => perKg(a) - perKg(b));
    const next = others[0];
    const best = next && price < perKg(next) &&
      !current.some(o => product(o) === key && perKg(o) < price);
    rows.push({ ...offer, priceKg: price, weeks: n, median, exceptional,
      percent: exceptional ? Math.round((1 - price / median) * 100) : null,
      comparison: best ? { store: next.store, difference: perKg(next) - price } : null });
  }
  return rows.sort((a,b) => b.percent - a.percent || (b.comparison?.difference ?? 0) - (a.comparison?.difference ?? 0));
}

export function withDeals(data, active) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const storageKey = "meal-prep-ai.prices." + active;
  let local = [];
  let failed = false;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (!Array.isArray(saved)) throw new Error();
    local = saved.filter(row => Date.parse(row.until) >= Date.parse(today) - 13 * week);
    // Les anciennes versions du serveur ne conservent pas encore l'historique.
    if (!data.history) {
      const byId = new Map();
      for (const o of [...local, ...data.offers]) {
        if (perKg(o)) byId.set([o.store_id, o.id, o.until].join(":"), o);
      }
      local = [...byId.values()];
      localStorage.setItem(storageKey, JSON.stringify(local));
    }
  } catch { failed = true; }
  const history = [...local, ...(data.history ?? [])];
  const rows = analyze(data.offers, history, today);
  const offers = data.offers.map(o => rows.find(r => r.id === o.id && r.store_id === o.store_id) ?? o);
  return { ...data, offers, rows, localOnly: !data.history, failed: failed && !data.history };
}
