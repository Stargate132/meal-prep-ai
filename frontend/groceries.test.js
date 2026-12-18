import test from "node:test";
import assert from "node:assert/strict";
import { groceries, byStore, copyText, purchases } from "./src/groceries.js";

const stores = [["a", "Maxi"], ["b", "Super C"]];
const meal = { recipe: { ingredients: [
  { name: "Courgette", quantity_g: 300, cnf_code: 2225 },
  { name: "Sel", quantity_g: 2 },
] } };
const items = groceries({ lunch: meal, dinner: meal });

test("Le transfert ajoute seulement le manque coché et ne se répète pas", () => {
  const plan = { lunch: meal, dinner: meal };
  const stock = [{ name: "Courgette", amount: 200, unit: "g", state: null, location: "Réfrigérateur" }];
  const rows = groceries(plan, stock);
  const id = rows.find(row => row.name === "Courgette").id;
  assert.deepEqual(purchases(rows, [], {}), []);
  const added = purchases(rows, [id], { [id]: "Congélateur" });
  assert.deepEqual(added, [{ ...stock[0], amount: 400, location: "Congélateur" }]);
  const after = groceries(plan, [...stock, ...added]);
  assert.deepEqual(purchases(after, [id], {}), []);
  assert.equal(after.find(row => row.name === "Sel").buy, 4);
  assert.equal(stock[0].amount, 200);
});

test("Les réserves compatibles se cumulent sans changer les repas", () => {
  const rice = { name: "Riz", state: "dry", quantity_g: 300 };
  const recipe = { ingredients: [rice] };
  const plan = { lunch: { recipe }, dinner: { recipe } };
  const stock = { name: " riz ", state: "dry", amount: 100, unit: "g" };
  const rows = groceries(plan, [stock, stock, { ...stock, unit: "ml" }, { ...stock, state: "raw" }]);
  assert.equal(rows[0].buy, 400);
  assert.equal(rows[0].lunch, 300);
  assert.equal(copyText(byStore(rows, [], [], {}), []), "Riz (sec) — 400 g");
  assert.equal(groceries(plan, [{ ...stock, amount: 800 }])[0].buy, 0);
});
const offers = [
  { store_id: "a", codes: [2225], price: 3, unit: "/lb" },
  { store_id: "b", codes: [2225], price: 2.49, unit: "/lb" },
];

test("Les annonces restent accessibles après un changement manuel de magasin", () => {
  const ads = offers.map(o => ({ ...o, url: "https://example.org/" + o.store_id }));
  const groups = byStore(items, [...stores, ["c", "Autre"]], ads, { [items[0].id]: "c" });
  assert.deepEqual(groups[2].items[0].alternatives.map(o => o.url), [ads[1].url, ads[0].url]);
});

test("Chaque ingrédient est compté une fois, les quantités sont additionnées", () => {
  const groups = byStore(items, stores, offers, {});
  assert.deepEqual(groups.map(g => g.items.map(i => i.name)), [["Sel"], ["Courgette"]]);
  assert.match(copyText(groups, []), /Maxi\nSel — 4 g\n\nSuper C\nCourgette — 600 g/);
  assert.equal(copyText(groups, [items[0].id]), "Maxi\nSel — 4 g");
});

test("Un format inconnu ne remplace pas un tarif au poids", () => {
  for (const unit of ["", "/paquet"]) {
    const groups = byStore(items, stores, [offers[0], { ...offers[1], unit }], {});
    assert.equal(groups[0].items.length, 2);
  }
});

test("Le prix par gramme permet de comparer livre, kilo et 100 g", () => {
  for (const [unit, price, store] of [["/kg", 5, "b"], ["/kg", 8, "a"], ["/100 g", 0.75, "a"]]) {
    const groups = byStore(items, stores, [offers[0], { ...offers[1], unit, price }], {});
    assert.equal(groups.find(g => g.items.some(i => i.code === 2225)).id, store);
  }
});

test("Le choix manuel reste prioritaire tant que le magasin est coché", () => {
  const choices = { [items[0].id]: "a" };
  assert.equal(byStore(items, stores, offers, choices)[0].items.length, 2);
  assert.equal(byStore(items, stores.slice(1), offers, choices)[0].items.length, 2);
  assert.equal(byStore(items, [], [], choices)[0].items, items);
});
