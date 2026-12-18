import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError

import main
import profile_store


class InventoryTests(unittest.TestCase):
    def test_profile_and_revision(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(
            main, "INVENTORY_PATH", Path(folder) / "inventory.json"
        ):
            stock = main.get_inventory()
            old = stock.model_copy(deep=True)
            item = main.StockItem(name="Riz", amount=200, unit="g", state="dry",
                                  location="Garde-manger")
            stock.items.append(item)
            main.update_inventory(stock)
            token = profile_store.active_directory.set(Path(folder) / "other")
            try:
                self.assertEqual(main.get_inventory().items, [])
            finally:
                profile_store.active_directory.reset(token)
            with self.assertRaises(HTTPException) as conflict:
                main.update_inventory(old)
            self.assertEqual(conflict.exception.status_code, 409)
            saved = main.get_inventory()
            self.assertEqual(saved.items, [item])
            saved.items.clear()
            main.update_inventory(saved)
            self.assertEqual(main.get_inventory().items, [])

    def test_invalid_stock(self):
        for name, amount in [(" ", 1), ("Riz", 0), ("Riz", -1)]:
            with self.assertRaises(ValidationError):
                main.StockItem(name=name, amount=amount, unit="g", state="dry",
                               location="Garde-manger")
