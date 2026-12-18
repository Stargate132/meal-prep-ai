"""Achats pour les deux recettes, sans écrire dans l'inventaire."""
from collections import defaultdict
import unicodedata


def key(item):
    # Même identité que foodKey dans frontend/src/groceries.js.
    name = " ".join(item["name"].lower().split()).replace("œ", "oe").replace("’", "'")
    name = "".join(c for c in unicodedata.normalize("NFD", name)
                   if not unicodedata.category(c).startswith("M"))
    return name, item.get("state"), item["unit"] if item.get("unit") is not None else "g"


def estimate(meals, profile):
    from flyers import PROTEINS

    stock = defaultdict(float)
    for item in profile.get("_inventory", []):
        stock[key(item)] += item["amount"]
    needs = {}
    for meal in meals:
        for item in meal["recipe"]["ingredients"]:
            identity = key(item)
            code = item.get("cnf_code")
            row = needs.setdefault(identity, {"name": item["name"], "amount": 0, "code": code})
            if row["code"] != code:
                row["code"] = None
            row["amount"] += item["amount"] if item.get("amount") is not None else item["quantity_g"]

    prices = {}
    for offer in profile.get("_offers", []):
        grams = {"/lb": 453.59237, "/kg": 1000, "/100g": 100}.get(
            "".join(offer["unit"].lower().split()))
        if grams and len(offer["codes"]) == 1:
            code = offer["codes"][0]
            rate = offer["price"] / grams
            if code not in prices or rate < prices[code][0]:
                prices[code] = rate, offer["store"]

    used, deals, priced = [], [], []
    missing = 0
    coverage = 0
    proteins = 0
    for identity, row in needs.items():
        amount = row["amount"]
        buy = max(0, round(amount - stock[identity], 4))
        if stock[identity]:
            used.append(row["name"])
            coverage += min(1, stock[identity] / amount)
        if not buy:
            continue
        missing += 1
        code = row["code"]
        if code in profile.get("_sale_codes", ()):
            deals.append(row["name"])
            proteins += int(code in PROTEINS)
        if identity[2] == "g" and code in prices:
            rate, store = prices[code]
            priced.append({"name": row["name"], "store": store, "grams": buy,
                           "cost": round(rate * buy, 2)})
    summary = {"used": used, "missing": missing, "deals": deals, "priced": priced,
               "cost": round(sum(p["cost"] for p in priced), 2) if priced or not missing else None}
    # Un prix inconnu ne doit jamais faire passer un duo pour moins cher.
    return (-round(coverage, 5), missing, -proteins, -len(deals)), summary
