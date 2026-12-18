import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

import main
from recipe_quality import quality_errors


def example(name="Poitrine de poulet désossée sans peau", grams=1200):
    return main.Recipe.model_validate({
        "name": "Poulet rôti", "description": "Test", "servings": 6,
        "preparation_minutes": 10, "cooking_minutes": 30,
        "ingredients": [{"name": name, "quantity_g": grams, "state": "raw"}],
        "instructions": ["Faire cuire le poulet."],
        "storage": {"fridge_days": 3, "freezer_months": 1},
    })


def response(recipe):
    return Mock(json=lambda: {"message": {"content": recipe.model_dump_json()}})


class TestQuality(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.log = Path(tmp.name) / "rejections.jsonl"
        journal = patch("main.REJECTIONS_PATH", self.log)
        journal.start()
        self.addCleanup(journal.stop)

    def test_optional_side(self):
        recipe = example()
        recipe.instructions.append("Servir avec du riz ou du quinoa selon vos préférences.")
        self.assertEqual(quality_errors(recipe), [])
        recipe.instructions.append("Faire cuire le riz.")
        self.assertIn("riz", " ".join(quality_errors(recipe)))
        recipe.instructions = ["Cuire le poulet. Servir avec du quinoa."]
        self.assertIn("quinoa", " ".join(quality_errors(recipe)))

    def test_chicken(self):
        for cut in ("Poulet blanc", "Poulet cuissot", "Poulet"):
            self.assertTrue(quality_errors(example(cut), True))
        for cut in ("Haut de cuisse de poulet", "Poulet haché", "Pilon de poulet"):
            self.assertFalse(quality_errors(example(cut), True))

    def test_combined_weight_and_duplicates(self):
        recipe = example()
        recipe.ingredients += example("Haut de cuisse de poulet").ingredients
        errors = " ".join(quality_errors(recipe, True))
        self.assertIn("une seule coupe", errors)
        self.assertIn("350 g", errors)
        self.assertTrue(quality_errors(example(grams=12), True))

    def test_steps(self):
        recipe = example()
        recipe.instructions = ["Faire sauter le tofu."]
        errors = " ".join(quality_errors(recipe))
        self.assertIn("poulet", errors)
        self.assertIn("tofu", errors)

    @patch("main.requests.post")
    def test_retry(self, post):
        post.side_effect = [response(example("Poulet cuissot")), response(example())]
        result = main.generate_checked("chef", "lunch", sources={"recette": {"title": "Chicken"}})
        self.assertEqual(result, example())
        self.assertIn("cuissot", post.call_args.kwargs["json"]["messages"][-1]["content"])

    @patch("main.pick_sources", side_effect=[
        {"lunch": {"title": "Chicken", "id": "1"}, "dinner": {"title": "Curry", "id": "2"}},
        {"lunch": {"title": "BBQ", "id": "3"}},
    ])
    @patch("main.save_json")
    @patch("main.get_profile", return_value={})
    @patch("main.requests.post")
    def test_failed_retry_never_saves(self, post, profile, save, sources):
        post.return_value = response(example("Poulet blanc"))
        with self.assertRaises(main.HTTPException) as caught:
            main.generate_meal_plan(main.MealPlanRequest())
        self.assertEqual(caught.exception.status_code, 422)
        self.assertEqual(post.call_count, 5)
        entries = [json.loads(line) for line in self.log.read_text("utf8").splitlines()]
        self.assertEqual([entry["source_id"] for entry in entries], ["1", "1", "1", "1", "3"])
        save.assert_not_called()

    @patch("main.pick_sources", side_effect=[
        {"lunch": {"title": "Chicken", "id": "1"}, "dinner": {"title": "Curry", "id": "2"}},
        {"dinner": {"title": "BBQ", "id": "3"}},
    ])
    @patch("main.requests.post")
    def test_only_retry_dinner(self, post, sources):
        dinner = example()
        dinner.name = "Poulet BBQ"
        post.side_effect = [response(example())] + [response(example("Poulet blanc"))] * 4 + [response(dinner)]
        with patch("main.get_profile", return_value={}), patch("main.load_json", return_value=None), \
                patch("main.save_json"), patch("main.calculate_recipe_nutrition", return_value={}):
            plan = main.generate_meal_plan(main.MealPlanRequest())
        self.assertEqual(plan["lunch"]["recipe"], example().model_dump())
        self.assertEqual(plan["dinner"]["source"]["id"], "3")
        self.assertEqual(post.call_count, 6)
        self.assertEqual(sources.call_args.args[0], ["dinner"])
