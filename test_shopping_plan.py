import unittest
from unittest.mock import patch

import macro_planner
from shopping_plan import estimate


def meal(*ingredients):
    return {"recipe": {"ingredients": ingredients}}


class ShoppingPlanTests(unittest.TestCase):
    def test_shared_stock_and_partial_prices(self):
        beef = dict(name="Bœuf", quantity_g=500, state="raw", cnf_code=4996)
        stock = dict(name=" BOEUF ", amount=100, state="raw", unit="g")
        profile = {
            "_inventory": [stock, stock, dict(stock, state="dry"), dict(stock, unit="ml")],
            "_sale_codes": {4996, 2394},
            "_offers": [dict(codes=[4996], store="A", price=10, unit="/lb"),
                        dict(codes=[4996], store="B", price=15, unit="/kg"),
                        dict(codes=[2394], store="A", price=2, unit="")],
        }
        _, result = estimate([meal(beef), meal(beef, dict(name="Ail", quantity_g=12, cnf_code=2394))], profile)
        self.assertEqual(result["used"], ["Bœuf"])
        self.assertEqual(result["missing"], 2)
        self.assertEqual(result["cost"], 12)
        self.assertEqual(result["priced"][0]["grams"], 800)
        self.assertEqual(stock["amount"], 100)
        _, covered = estimate([meal(dict(beef, quantity_g=50))], profile)
        self.assertEqual((covered["cost"], covered["deals"]), (0, []))
        self.assertIsNone(estimate([meal(beef)], {})[1]["cost"])

    @patch("macro_planner.page", return_value="/recettes/a.html /recettes/b.html /recettes/c.html")
    def test_stock_changes_first_duo(self, page):
        dishes = [(name, name, [(code, 100), (4471, 100), (422, 10)], ["Cuire"])
                  for name, code in zip("abc", (841, 815, 1931))]
        table = {code: dict.fromkeys(macro_planner.KEYS, 0) for code in macro_planner.FOODS}
        for code in (841, 815, 1931):
            table[code].update(calories=100, protein_g=20)
        table[4471].update(calories=300, carbs_g=70)
        table[422].update(calories=900, fat_g=100)
        profile = {"macro_targets": dict(calories=980, protein_g=40, carbs_g=140, fat_g=20)}
        with patch("macro_planner.nutrient_table", return_value=table), patch("macro_planner.dish_variants", return_value=dishes):
            def first():
                return macro_planner.choose_pair(macro_planner.SLOTS, profile, "", None, lambda _: None, preview=True)["choices"][0]
            self.assertEqual(first()["titles"], ["a", "b"])
            profile["_inventory"] = [dict(name=macro_planner.FOODS[1931], amount=600, unit="g", state="raw")]
            self.assertIn("c", first()["titles"])
