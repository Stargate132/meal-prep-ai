from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError

import main
import macro_planner as planner


def meal(value):
    return {"nutrition": {"per_serving": dict.fromkeys(planner.KEYS, value),
                          "is_complete": True, "unresolved_ingredients": []}}


class MacroTests(TestCase):
    def setUp(self):
        inventory = patch("main.get_inventory", return_value=main.Inventory(revision=0, items=[]))
        inventory.start()
        self.addCleanup(inventory.stop)

    @patch("macro_planner.page", return_value="/recettes/poulet-zaatar-sur-plaque.html /recettes/riz-frit-poulet.html")
    @patch("macro_planner.nutrient_table")
    def test_low_carb_sides_keep_two_distinct_recipes(self, nutrients, index):
        table = {code: dict.fromkeys(planner.KEYS, 0) for code in planner.FOODS}
        table[841].update(calories=120, protein_g=22, fat_g=3)
        table[4471].update(calories=350, carbs_g=80)
        table[2417].update(calories=80, carbs_g=18)
        for code in (2385, 2225, 2374, 2380):
            table[code].update(calories=24, carbs_g=5, protein_g=1)
        for code in (422, 424):
            table[code].update(calories=885, fat_g=100)
        nutrients.return_value = table
        targets = dict(calories=943, protein_g=90, fat_g=49, carbs_g=33)
        pair = planner.choose_pair(planner.SLOTS, {"macro_targets": targets}, "", None, lambda _: None)
        self.assertTrue(planner.matches(list(pair.values()), targets))
        self.assertEqual(len({meal["source"]["id"] for meal in pair.values()}), 2)
        self.assertEqual({meal["recipe"]["ingredients"][1]["cnf_code"] for meal in pair.values()}, {2225, 2385})
        profile = {"macro_targets": targets}
        with patch("main.get_profile", return_value=profile), patch("main.load_json", return_value=None), patch("main.save_json") as save:
            choices = main.meal_choices(main.MealPlanRequest())["choices"]
            save.assert_not_called()
            titles = tuple(choices[0]["titles"])
            selected = planner.choose_pair(planner.SLOTS, profile, "", None, lambda _: None, titles=titles)
            self.assertEqual(tuple(m["recipe"]["name"] for m in selected.values()), titles)
            with self.assertRaises(ValueError):
                planner.choose_pair(planner.SLOTS, profile, "", None, lambda _: None, titles=("A", "B"))

    def test_each_limit_inclusive(self):
        targets = dict.fromkeys(planner.KEYS, 100)
        self.assertTrue(planner.matches([meal(40), meal(50)], targets))
        self.assertTrue(planner.matches([meal(40), meal(70)], targets))
        for key in planner.KEYS:
            for value in (49.99, 70.01):
                second = meal(60)
                second["nutrition"]["per_serving"][key] = value
                self.assertFalse(planner.matches([meal(40), second], targets))
        second = meal(60)
        second["nutrition"]["is_complete"] = False
        self.assertFalse(planner.matches([meal(40), second], targets))

    def test_profile_round_trip(self):
        with TemporaryDirectory() as directory, patch.object(main, "PROFILE_PATH", Path(directory) / "profile.json"):
            initial = {"avoid_spicy": True, "disliked_foods": ["crevettes"]}
            main.save_json(main.PROFILE_PATH, initial)
            targets = main.MacroTargets(calories=1400, protein_g=110, fat_g=40, carbs_g=150)
            main.save_targets(targets)
            self.assertEqual(main.get_profile(), {**initial, "macro_targets": targets.model_dump()})
            self.assertEqual(main.clear_targets(), initial)
            with self.assertRaises(ValidationError):
                main.MacroTargets(calories=1200, protein_g=-1, fat_g=60, carbs_g=90)

    @patch("macro_planner.page", return_value="/recettes/poulet-zaatar-sur-plaque.html /recettes/riz-frit-poulet.html")
    @patch("macro_planner.nutrient_table")
    def test_pair_and_failures(self, nutrients, index):
        # Données synthétiques réservées au test de sélection.
        table = {code: dict.fromkeys(planner.KEYS, 0) for code in planner.FOODS}
        table[841].update(calories=120, protein_g=22, fat_g=3)
        table[4471].update(calories=350, protein_g=7, carbs_g=80)
        table[2417].update(calories=80, protein_g=2, carbs_g=17)
        for code in (422, 424):
            table[code].update(calories=900, fat_g=100)
        nutrients.return_value = table
        targets = dict(calories=1153, protein_g=93, fat_g=32, carbs_g=115)
        profile = {"macro_targets": targets}
        pair = planner.choose_pair(planner.SLOTS, profile, "", None, lambda msg: None)
        self.assertTrue(planner.matches(list(pair.values()), targets))
        self.assertNotEqual(pair["lunch"]["source"], pair["dinner"]["source"])
        for item in pair.values():
            self.assertEqual(item["recipe"]["servings"], 6)
            self.assertEqual(item["nutrition"], planner.calculate_portions(item["recipe"], table))
        with self.assertRaises(ValueError):
            planner.choose_pair(planner.SLOTS, {**profile, "disliked_foods": ["poulet"]}, "", None, print)
        targets["calories"] = 9000
        with patch("main.get_profile", return_value=profile), patch("main.load_json", return_value=pair), patch("main.save_json") as save:
            with self.assertRaises(HTTPException) as error:
                main.web_meal_plan(main.MealPlanRequest())
            self.assertEqual(error.exception.status_code, 422)
            save.assert_not_called()

    def test_replacement_keeps_other_meal(self):
        previous = {"lunch": meal(45), "dinner": meal(50)}
        profile = {"macro_targets": dict.fromkeys(planner.KEYS, 100)}
        replacement = {**meal(55), "recipe": {"macro_adaptation": True}}
        with patch("main.get_profile", return_value=profile), patch("main.load_json", return_value=previous), patch("main.save_json"), patch("main.select_online", return_value={"dinner": replacement}):
            result = main.web_meal_plan(main.MealPlanRequest(replace_meal="dinner"))
            self.assertEqual(result["lunch"], previous["lunch"])
            self.assertEqual(result["dinner"], replacement)
