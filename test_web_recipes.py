import unittest
from unittest.mock import patch

import main
import web_recipes as web


PROFILE = {"avoid_spicy": True, "disliked_foods": ["olives noires", "crevettes", "riz brun"]}
PAGE = """
<title>Poêlée de légumes - Canada.ca</title>
<strong>Portions</strong><br>4</div>
<h2>Ingrédients</h2><ul><li>500 g de bœuf haché</li><li>30 ml d’huile</li></ul>
<h2>Préparation</h2><ol><li>Cuire le bœuf.</li></ol>
"""


class WebRecipes(unittest.TestCase):
    def test_mild(self):
        for term in ["épicé", "sauce piquante", "PIMENT FORT", "jalapeño", "sriracha",
                     "flocons de piment", "poivre de Cayenne", "chili", "harissa"]:
            self.assertFalse(web.compatible(PROFILE, [term]), term)
            self.assertTrue(web.compatible({"avoid_spicy": False}, [term]))
        self.assertTrue(web.compatible(PROFILE, ["Poivron rouge", "paprika doux", "épices douces"]))

    def test_all_parts(self):
        for original, replacement in [("Poêlée", "Poêlée épicée"), ("huile", "huile de chili"),
                                      ("Cuire", "Ajouter la sauce piquante puis cuire")]:
            with self.assertRaises(ValueError):
                web.parse_recipe("test", PAGE.replace(original, replacement), PROFILE)
        for term in ["crevette", "olive noire", "riz brun", "olives noires"]:
            self.assertFalse(web.compatible(PROFILE, [term]))

    def test_measures(self):
        meal = web.parse_recipe("test", PAGE, PROFILE)
        meat, oil = meal["recipe"]["ingredients"]
        self.assertEqual((meat["quantity_g"], meat["state"]), (750, "raw"))
        self.assertEqual((oil["amount"], oil["unit"], oil["quantity_g"]), (45, "ml", None))
        self.assertEqual(web.ingredient("½ oignon", 1.5)["amount"], .75)
        self.assertIsNone(web.ingredient("300 g de riz cuit", 1)["quantity_g"])

    @patch("main.get_profile", return_value=PROFILE)
    @patch("main.load_json", return_value=None)
    @patch("main.save_json")
    @patch("main.requests.post")
    @patch("web_recipes.page", return_value="")
    def test_empty_source_preserves_plan(self, page, post, save, load, profile):
        with patch("main.get_inventory", return_value=main.Inventory(revision=0, items=[])), self.assertRaises(main.HTTPException):
            main.web_meal_plan(main.MealPlanRequest())
        save.assert_not_called()
        post.assert_not_called()
