"""Recherche de deux plats dont une portion de chacun respecte les quatre cibles."""
from decimal import Decimal
from itertools import combinations
import math
import requests

from nutrition import CNF_URL, NUTRIENTS
from portion_recipes import dish_variants, FOODS, DRY
from recipe_inspiration import words
from web_recipes import compatible, page
from shopping_plan import estimate


KEYS = ("calories", "protein_g", "fat_g", "carbs_g")
SLOTS = ("lunch", "dinner")


def nutrient_table():
    ids = ",".join(f"'{code}'" for code in FOODS)
    query = ("SELECT Food_Code, Nutrient_Code, Nutrient_Amount FROM nutrient_amount "
             f"WHERE Food_Code IN ({ids}) AND Nutrient_Code IN ('203','204','205','208')")
    response = requests.get(CNF_URL, params={"q": query}, timeout=20)
    response.raise_for_status()
    rows = response.json()
    if not isinstance(rows, list):
        raise ValueError("Données CNF indisponibles.")
    table = {}
    for row in rows:
        code = int(row["Food_Code"])
        amount = row.get("Nutrient_Amount")
        if amount is not None and math.isfinite(float(amount)) and float(amount) >= 0:
            table.setdefault(code, {})[NUTRIENTS[str(row["Nutrient_Code"])]] = float(amount)
    return {code: values for code, values in table.items() if all(k in values for k in KEYS)}


def matches(meals, targets):
    if not all(meal["nutrition"]["is_complete"] and not meal["nutrition"]["unresolved_ingredients"]
               for meal in meals):
        return False
    for k in KEYS:
        total = sum(Decimal(str(meal["nutrition"]["per_serving"][k])) for meal in meals)
        goal = Decimal(str(targets[k]))
        if abs(total - goal) * 10 > goal:
            return False
    return True


def calculate_portions(recipe, table):
    totals = dict.fromkeys(KEYS, 0)
    details = []
    for item in recipe["ingredients"]:
        code = item["cnf_code"]
        if code not in table or item["name"] != FOODS[code]:
            raise ValueError("Données CNF incomplètes pour " + item["name"])
        values = {k: round(table[code][k] * item["quantity_g"] / 100, 4) for k in KEYS}
        for k in KEYS:
            totals[k] += values[k]
        details.append({"name": item["name"], "nutrition": {**values, "food_code": str(code),
                                                             "quantity_g": item["quantity_g"]}})
    return {"recipe_name": recipe["name"], "servings": 6, "is_complete": True,
            "calculated_ingredients": details, "unresolved_ingredients": [],
            "totals": {k: round(v, 2) for k, v in totals.items()},
            "per_serving": {k: round(v / 6, 2) for k, v in totals.items()}}


def build(dish, factors, table):
    slug, title, amounts, steps = dish
    ingredients = []
    for i, (code, grams) in enumerate(amounts):
        total = round(6 * grams * (factors[i] if i < 3 else 1), 1)
        ingredients.append({"name": FOODS[code], "quantity_g": total, "cnf_code": code,
                            "state": "dry" if code in DRY else "raw"})
    recipe = {"name": title, "servings": 6, "ingredients": ingredients, "instructions": steps,
              "description": "Adaptation en grammes pour tes objectifs. Répartis le plat en six parts égales.",
              "macro_adaptation": True}
    return {"source": {"provider": "canada", "id": slug, "title": title},
            "recipe": recipe, "nutrition": calculate_portions(recipe, table)}


def sizes(dishes, fixed, table, targets):
    # Sommes de départ par portion. Pour chaque groupe, le même multiplicateur
    # s'applique aux deux plats, sauf au plat que l'utilisateur souhaite garder.
    base = [fixed["nutrition"]["per_serving"][k] if fixed else 0 for k in KEYS]
    groups = [[0.0] * 4 for _ in range(3)]
    for dish in dishes:
        for i, (code, grams) in enumerate(dish[2]):
            dest = groups[i] if i < 3 else base
            for j, k in enumerate(KEYS):
                dest[j] += table[code][k] * grams / 100
    protein, starch, oil = groups
    goals = [targets[k] for k in KEYS]
    # Les huiles de ces variantes ne fournissent que de l'énergie et des lipides.
    # Calculer directement la quantité d'huile proche de la cible de lipides.
    for p in range(10, 37):
        for c in range(9, 37):
            a, b = p / 20, c / 20
            subtotal = [base[j] + a * protein[j] + b * starch[j] for j in range(4)]
            if any(abs(subtotal[j] - goals[j]) > goals[j] * .10 + .05 for j in (1, 3)):
                continue
            low, high = .25, 2.0
            for j in (0, 2):
                low = max(low, (goals[j] * .9 - subtotal[j]) / oil[j])
                high = min(high, (goals[j] * 1.1 - subtotal[j]) / oil[j])
            if low > high + 1e-9:
                continue
            fat = (goals[2] - subtotal[2]) / oil[2]
            for f in (min(high, max(low, fat)), (low + high) / 2):
                diff = [abs(subtotal[j] + oil[j] * f - goals[j]) / max(goals[j], .01)
                        for j in range(4)]
                yield max(diff), sum(diff), (a, b, f)


def offer_score(dishes, profile):
    from flyers import PROTEINS
    hits = {code for dish in dishes for code, _ in dish[2]} & profile.get("_sale_codes", set())
    return len(hits & PROTEINS), len(hits)


def choose_pair(keys, profile, preferences, previous, notify, *, preview=False, titles=None):
    targets = profile["macro_targets"]
    fixed = None
    if len(keys) == 1:
        fixed = previous[next(k for k in SLOTS if k not in keys)]
        if not fixed["nutrition"]["is_complete"] or fixed["nutrition"]["unresolved_ingredients"]:
            raise ValueError("Les macros du repas à conserver sont incomplètes. Recherche les deux recettes ensemble.")
        if not compatible(profile, [fixed["recipe"]["name"], *fixed["recipe"]["instructions"],
                                    *(i["name"] for i in fixed["recipe"]["ingredients"])]):
            raise ValueError("Le repas conservé ne respecte plus tes goûts. Recherche les deux recettes ensemble.")
    notify("Vérification des recettes du Guide alimentaire canadien…")
    index = page()
    notify("Calcul des portions avec le CNF…")
    table = nutrient_table()
    old = {(previous or {}).get(k, {}).get("source", {}).get("id") for k in SLOTS}
    options = []
    for dish in dish_variants():
        slug, title, amounts, steps = dish
        if f"/recettes/{slug}.html" not in index or (fixed and slug in old):
            continue
        if any(code not in table for code, _ in amounts):
            continue
        if compatible(profile, [title, *steps, *(FOODS[code] for code, _ in amounts)]):
            options.append(dish)
    hints = set(words(preferences).split()) - {"de", "la", "le", "du", "avec", "et"}
    choices = []
    for dishes in combinations(options, len(keys)):
        if titles and tuple(dish[1] for dish in dishes) != titles:
            continue
        best = None
        if len({dish[0] for dish in dishes}) != len(dishes):
            continue
        names = " ".join(dish[1] for dish in dishes)
        preference = len(hints & set(words(names).split()))
        repeats = sum(dish[0] in old for dish in dishes)
        for worst, total, factors in sizes(dishes, fixed, table, targets):
            rank = (worst, total)
            if best and rank >= best[0]:
                continue
            trial = {k: build(dish, factors, table) for k, dish in zip(keys, dishes)}
            meals = list(trial.values()) + ([fixed] if fixed else [])
            if matches(meals, targets):
                best = rank, trial
        if best:
            accuracy, pair = best
            shopping, summary = estimate([*pair.values(), *([fixed] if fixed else [])], profile)
            rank = (-preference, repeats == 2, *shopping, repeats, *accuracy)
            choices.append((rank, pair, summary))
    if not choices:
        raise ValueError(f"Aucune combinaison parmi les {len(options)} versions compatibles ne respecte "
                         "les quatre objectifs à ±10 %. Ton plan reste inchangé.")
    choices.sort(key=lambda choice: choice[0])
    if not preview:
        return choices[0][1]
    results = []
    for _, pair, summary in choices:
        names = [pair[k]["recipe"]["name"] for k in SLOTS]
        totals = {k: round(sum(m["nutrition"]["per_serving"][k] for m in pair.values()), 2)
                  for k in KEYS}
        results.append({"titles": names, "totals": totals, "shopping": summary})
    return {"choices": results}
