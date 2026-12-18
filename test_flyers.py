from unittest import TestCase
from unittest.mock import patch

import requests
import flyers
import macro_planner
import main
from tempfile import TemporaryDirectory
from pathlib import Path


class FlyerTests(TestCase):
    def test_price_storage(self):
        offer = dict(store_id="maxi", id=12, name="Brocoli", codes=[2374],
                     until="2026-12-23", price=2.49, unit="/lb")
        with TemporaryDirectory() as folder, patch.object(main, "PRICE_PATH", Path(folder) / "prices.json"):
            self.assertEqual(main.record_prices([offer, dict(offer, id=13, unit="")]), [offer])
            self.assertEqual(main.record_prices([offer]), [offer])
            self.assertEqual(main.record_prices([]), [offer])
            self.assertEqual(len(main.record_prices([dict(offer, until="2026-12-30")])), 2)

    @patch.object(flyers, "read_store", return_value=([], []))
    def test_all_selected_stores(self, read):
        flyers.current({"shopping": {"store_ids": list(flyers.STORES), "max_stores": 2}})
        self.assertCountEqual([call.args[0] for call in read.call_args_list], flyers.STORES)

    def test_cuts(self):
        self.assertEqual(flyers.codes("Poitrines de poulet"), [841])
        self.assertEqual(flyers.codes("Bœuf haché extra-maigre"), [4996])
        for text in ("Poitrines de poulet panées", "Poulet entier", "Pâté au poulet",
                     "Bœuf haché maigre", "Filets de porc marinés", "Oignons verts"):
            self.assertFalse(flyers.codes(text))

    def test_priority(self):
        profile = {"_sale_codes": {841, 2374, 2380}}
        score = lambda *codes: macro_planner.offer_score(
            [("slug", "titre", [(c, 50) for c in codes])], profile)
        self.assertGreater(score(841), score(2374, 2380))
        self.assertEqual(score(841, 841), score(841))
        self.assertEqual(score(1931), (0, 0))

    @patch.dict(flyers._cache, clear=True)
    def test_partial_failure_dates_preferences_and_cache(self):
        window = dict(valid_from="2020-01-01T00:00:00-05:00", valid_to="2099-01-01T23:59:59-05:00")
        item = dict(window, id=1, flyer_id=7, price="2.49", name="Brocoli")

        def fetch(path, postal):
            if postal == "G6V9X7":
                raise requests.Timeout()
            if path == "flyers":
                return {"flyers": [dict(window, merchant="Maxi", categories=["Groceries"], id=7)]}
            return {"items": [item, dict(item, id=2, valid_to="2021-01-01T00:00:00-05:00"),
                              dict(item, id=3, price=""), dict(item, id=4, flyer_id=99)]}

        profile = {"shopping": {"store_ids": ["maxi-8939", "superc-633"]}}
        with patch.object(flyers, "fetch", side_effect=fetch) as mock:
            result = flyers.current(profile)
            self.assertEqual(result["unavailable"], ["Super C"])
            self.assertEqual([o["id"] for o in result["offers"]], [1])
            mock.reset_mock()
            profile["shopping"]["store_ids"].pop()
            self.assertFalse(flyers.current(dict(profile, disliked_foods=["brocoli"]))["offers"])
            mock.assert_not_called()
            self.assertTrue(flyers.current(profile, refresh=True)["offers"])
            self.assertEqual(mock.call_count, 3)
