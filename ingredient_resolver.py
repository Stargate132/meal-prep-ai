
import json
import re
from pathlib import Path
from profile_store import scoped

from catalog_manager import normalize_name, load_catalog, find_food
from ingredient_matcher import match_ingredient, simplify_ingredient_name


BASE_PATH = Path(__file__).parent
CATALOG_PATH = BASE_PATH / "catalog" / "food_catalog.json"
MAPPINGS_PATH = BASE_PATH / "catalog" / "food_mappings.json"


def make_food_id(name):
    normalized = normalize_name(name)
    return re.sub(r"[^a-z0-9]+", "_", normalized).strip("_")


def detect_category(name):
    normalized = normalize_name(name)

    if any(word in normalized for word in [
        "cumin", "coriandre", "poivre", "paprika",
        "epice", "curcuma", "curry"
    ]):
        return "spice"

    if any(word in normalized for word in ["huile", "oil"]):
        return "oil"

    if any(word in normalized for word in [
        "poulet", "boeuf", "porc", "viande"
    ]):
        return "meat"

    if any(word in normalized for word in [
        "riz", "avoine", "farine", "pate", "quinoa"
    ]):
        return "grain"

    return "other"


def save_json(path, data):
    temporary_path = path.with_suffix(path.suffix + ".tmp")

    with open(temporary_path, "w", encoding="utf-8") as file:
        json.dump(data, file, ensure_ascii=False, indent=2)

    temporary_path.replace(path)


def canonical_food(ingredient_name):
    return find_food(ingredient_name) or find_food(simplify_ingredient_name(ingredient_name))


def resolve_or_create_food(ingredient_name, state="raw"):

    catalog = load_catalog()

    food = canonical_food(ingredient_name)

    with open(scoped(MAPPINGS_PATH), "r", encoding="utf-8") as file:
        mappings_data = json.load(file)

    mappings = mappings_data.setdefault("mappings", {})

    # 1. Réutilise seulement les correspondances vérifiées.
    if food and food["id"] in mappings:

        existing_mapping = mappings[food["id"]]

        if existing_mapping.get("state") != state:
            return {"status": "uncertain", "ingredient": ingredient_name,
                    "reason": "Une correspondance existe pour un autre état.",
                    "suggestions": []}

        if (
            existing_mapping.get("verified") is True
            and existing_mapping.get("state") == state
        ):
            return {
                "status": "existing",
                "food": food,
                "mapping": existing_mapping
            }

    if food and state in food.get("without_cnf", []):
        return {"status": "uncertain", "ingredient": ingredient_name,
                "reason": "Aliment ajouté sans code CNF.", "suggestions": []}

    # 2. Recherche les correspondances CNF.
    matches = match_ingredient(ingredient_name, state)

    if not matches:
        return {
            "status": "not_found",
            "ingredient": ingredient_name,
            "reason": "Aucune correspondance trouvée dans la CNF.",
            "suggestions": []
        }

    best_match = matches[0]

    # 3. Seules les correspondances prioritaires validées
    # dans ingredient_matcher.py sont acceptées automatiquement.
    if best_match["score"] < 1000:
        return {
            "status": "uncertain",
            "ingredient": ingredient_name,
            "reason": (
                "Correspondance non vérifiée. "
                "Validation manuelle nécessaire."
            ),
            "suggestions": matches[:5]
        }

    # 4. Crée l'aliment dans le catalogue s'il n'existe pas.
    if food is None:

        food_id = make_food_id(ingredient_name)

        existing_ids = {
            item["id"] for item in catalog["foods"]
        }

        base_id = food_id
        counter = 2

        while food_id in existing_ids:
            food_id = f"{base_id}_{counter}"
            counter += 1

        food = {
            "id": food_id,
            "name": ingredient_name,
            "category": detect_category(ingredient_name),
            "aliases": [ingredient_name],
            "default_unit": "g"
        }

        catalog["foods"].append(food)

    # 5. Enregistre uniquement une correspondance prioritaire.
    mapping = {
        "source": "CNF",
        "food_code": str(best_match["food_code"]),
        "description": best_match["description_fr"],
        "state": state,
        "match_type": "preferred",
        "is_approximation": False,
        "verified": True,
        "auto_accepted": True,
        "resolution_method": "verified_preferred_code",
        "match_score": best_match["score"]
    }

    mappings[food["id"]] = mapping

    save_json(scoped(CATALOG_PATH), catalog)
    save_json(scoped(MAPPINGS_PATH), mappings_data)

    return {
        "status": "created",
        "food": food,
        "mapping": mapping
    }
