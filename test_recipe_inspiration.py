import unittest
from unittest.mock import Mock, patch

import requests

import main
from recipe_inspiration import exclusions, pick_sources
from test_recipe_quality import example, response


class TestInspiration(unittest.TestCase):
    def test_exclusions(self):
        self.assertEqual(exclusions(["crevettes", "crab", "riz brun", "ail"],
                                    ["Prawn", "crabes", "brown rice", "volaille"]),
                         ["crevettes", "crab", "riz brun"])
        self.assertTrue(exclusions(["Bœuf"], ["boeuf haché"]))

    @patch("recipe_inspiration.fetch_meals")
    def test_no_profile_sent(self, fetch):
        fetch.return_value = [
            {"id": "1", "title": "Chicken", "ingredients": ["Mushrooms"]},
            {"id": "2", "title": "Chicken curry", "ingredients": ["Chicken"]},
        ]
        result = pick_sources(["lunch"], ["champignons"], "Poulet, mon texte privé", None)
        fetch.assert_called_once_with("chicken")
        self.assertEqual(result["lunch"]["id"], "2")

    @patch("recipe_inspiration.fetch_meals", side_effect=requests.Timeout)
    def test_offline(self, fetch):
        with self.assertRaises(main.HTTPException) as caught:
            main.inspiration(["lunch"], {}, "")
        self.assertEqual(caught.exception.status_code, 503)

    @patch("main.get_profile", return_value={})
    @patch("main.get_meal_plan", return_value={"lunch": {"recipe": {"name": "A"}}, "dinner": {"recipe": {"name": "B"}}})
    @patch("main.save_json")
    @patch("main.requests.post")
    @patch("main.pick_sources", return_value={})
    def test_required_for_every_generation(self, pick, post, save, plan, profile):
        for slot in (None, "lunch", "dinner"):
            with self.assertRaises(main.HTTPException) as error:
                main.generate_meal_plan(main.MealPlanRequest(replace_meal=slot, web_inspiration=False))
            self.assertEqual(error.exception.status_code, 503)
        with self.assertRaises(main.HTTPException) as error:
            main.generate_recipe(main.RecipeRequest(prompt="Poulet"))
        self.assertEqual(error.exception.status_code, 503)
        self.assertEqual(pick.call_count, 4)
        post.assert_not_called()
        save.assert_not_called()

    @patch("main.log_rejection")
    @patch("main.requests.post")
    def test_retry_disliked_food(self, post, log):
        bad = example()
        bad.instructions.append("Ajouter des champignons.")
        post.side_effect = [response(bad), response(example())]
        self.assertEqual(main.generate_checked("chef", "lunch", dislikes=["mushrooms"],
                                               sources={"recette": {"title": "Chicken"}}), example())
        self.assertEqual(post.call_count, 2)
