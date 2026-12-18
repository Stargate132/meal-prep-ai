import test from "node:test";
import assert from "node:assert/strict";
import { analyze, perKg, withDeals } from "./src/deals.js";

const today = "2026-12-18";
const offer = { name: "Courgettes", store_id: "a", store: "A", codes: [2225],
  price: 7.5, unit: "/kg", id: 9, until: "2026-12-23" };
const history = ["2026-11-25", "2026-12-02", "2026-12-09", "2026-12-16"]
  .map((until, i) => ({ ...offer, until, price: [9, 11, 100, 8][i], id: i }));

test("Seuil inclusif de 25 % sur quatre médianes hebdomadaires", () => {
  const [result] = analyze([offer], [...history, ...history, offer], today);
  assert.equal(result.median, 10);
  assert.equal(result.percent, 25);
  assert.equal(result.weeks, 4);
  assert.equal(analyze([{ ...offer, price: 7.51 }], history, today)[0].exceptional, false);
});

test("Les anciens prix, doublons, formats et magasins incompatibles ne créent pas de rabais", () => {
  const old = history[0];
  const rows = [...history.slice(1), history[1], { ...old, until: "2026-01-07" },
    { ...old, store_id: "b" }, { ...old, unit: "" }, { ...old, name: "Courgettes biologiques" }];
  const [result] = analyze([offer], rows, today);
  assert.equal(result.weeks, 3);
  assert.equal(result.exceptional, false);
  assert.equal(perKg({ ...offer, codes: [1, 2] }), null);
  assert.deepEqual(analyze(history, [], today), []);
});

test("Le meilleur prix entre magasins ne suffit pas à déclencher une alerte", () => {
  const other = { ...offer, store_id: "b", store: "B", unit: "/100 g", price: 1 };
  const [result] = analyze([offer, other], [], today);
  assert.equal(result.comparison.difference, 2.5);
  assert.equal(result.exceptional, false);
});

test("Le stockage local de secours déduplique les actualisations", () => {
  const db = new Map();
  globalThis.localStorage = { getItem: key => db.get(key), setItem: (k,v) => db.set(k,v) };
  const data = { offers: [{ ...offer, until: "2099-01-01" }] };
  withDeals(data, "A");
  withDeals(data, "A");
  assert.equal(JSON.parse(db.get("meal-prep-ai.prices.A")).length, 1);
  delete globalThis.localStorage;
});
