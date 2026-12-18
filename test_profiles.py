import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError

import main
import profile_store


class ProfileTests(TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        for change in (
            patch.object(profile_store, "ROOT", root / "profiles"),
            patch.object(main, "PROFILE_PATH", root / "profile.json"),
            patch.object(main, "MEAL_PLAN_PATH", root / "meal_plan.json"),
            patch.object(main, "PENDING_PATH", root / "pending_ingredients.json"),
        ):
            change.start()
            self.addCleanup(change.stop)
        self.original = {"age": 33, "disliked_foods": ["olives"], "avoid_spicy": True}
        main.save_json(main.PROFILE_PATH, self.original)
        self.second = main.create_profile(main.PersonalProfile(name="Camille", height_cm=170))

    def test_unknown_and_duplicate(self):
        with self.assertRaises(ValueError):
            profile_store.directory("../profile")
        with self.assertRaises(HTTPException) as caught:
            main.create_profile(main.PersonalProfile(name=" CAMILLE "))
        self.assertEqual(caught.exception.status_code, 409)
        self.assertEqual(len(main.list_profiles()), 2)

    def test_concurrent_edits(self):
        def edit(key):
            token = profile_store.active_directory.set(profile_store.directory(key))
            try:
                main.save_json(main.MEAL_PLAN_PATH, {"owner": key})
                main.save_json(main.PENDING_PATH, [key])
                main.update_profile(main.PersonalProfile(name=key, evening_notes=key))
                return main.get_meal_plan(), main.get_pending_ingredients(), main.get_profile()
            finally:
                profile_store.active_directory.reset(token)

        with ThreadPoolExecutor(max_workers=2) as pool:
            first, second = pool.map(edit, ["default", self.second["id"]])
        for key, (plan, pending, profile) in zip(["default", self.second["id"]], [first, second]):
            self.assertEqual((plan["owner"], pending, profile["evening_notes"]), (key, [key], key))
        self.assertEqual(first[2]["disliked_foods"], ["olives"])
        self.assertEqual(second[2]["disliked_foods"], [])
        self.assertEqual(main.get_profile()["age"], 33)
        self.assertEqual(main.get_pending_ingredients(), ["default"])

    def test_store_selection(self):
        ids = list(main.flyers.STORES)
        saved = main.save_stores(main.StoreSelection(store_ids=ids))
        self.assertEqual(saved["shopping"], {"postal_prefix": "G6V", "store_ids": ids})
        with self.assertRaises(ValidationError):
            main.StoreSelection(store_ids=["inconnu"])
        with self.assertRaises(HTTPException):
            main.save_stores(main.StoreSelection(store_ids=["metro-190"] * 2))
        self.assertEqual(main.get_profile(), saved)
        token = profile_store.active_directory.set(profile_store.directory(self.second["id"]))
        try:
            self.assertNotIn("shopping", main.get_profile())
            main.save_stores(main.StoreSelection(store_ids=["metro-190"]))
        finally:
            profile_store.active_directory.reset(token)
        self.assertEqual(main.get_profile(), saved)
        self.assertEqual(main.save_stores(main.StoreSelection(store_ids=[]))["shopping"]["store_ids"], [])

    def test_budget(self):
        folder = profile_store.directory(self.second["id"])
        token = profile_store.active_directory.set(folder)
        self.addCleanup(profile_store.active_directory.reset, token)
        request = main.DailyBudget(
            daily=dict(calories=2300, protein_g=180, fat_g=70, carbs_g=240),
            breakfast=dict(calories=500, protein_g=40, fat_g=15, carbs_g=50),
            evening=dict(calories=400, protein_g=30, fat_g=15, carbs_g=40))
        saved = main.save_daily_budget(request)
        self.assertEqual(saved["macro_targets"], dict(calories=1400, protein_g=110, fat_g=40, carbs_g=150))
        request.evening.protein_g = 150
        with self.assertRaises(HTTPException):
            main.save_daily_budget(request)
        self.assertEqual(main.get_profile(), saved)
        self.assertEqual(json.loads(main.PROFILE_PATH.read_text("utf8")), self.original)
        self.assertNotIn("daily_budget", main.clear_targets())
