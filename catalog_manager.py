
import json
import re
import unicodedata
from pathlib import Path
from profile_store import scoped


CATALOG_PATH = Path(__file__).parent / "catalog" / "food_catalog.json"


def normalize_name(name: str) -> str:
    """Normalise un nom pour faciliter les comparaisons."""

    name = name.lower().strip()
    name = unicodedata.normalize("NFD", name)

    name = "".join(
        char for char in name
        if unicodedata.category(char) != "Mn"
    )

    return " ".join(name.split())


def load_catalog():
    """Charge le catalogue central."""

    with open(scoped(CATALOG_PATH), "r", encoding="utf-8") as file:
        return json.load(file)


def save_catalog(catalog):
    """Sauvegarde le catalogue de façon sécuritaire."""

    path = scoped(CATALOG_PATH)
    temporary_path = path.with_suffix(".json.tmp")

    with open(temporary_path, "w", encoding="utf-8") as file:
        json.dump(catalog, file, ensure_ascii=False, indent=2)

    temporary_path.replace(path)


def find_food(food_name: str):
    """Trouve un aliment à partir de son nom ou d'un alias."""

    catalog = load_catalog()
    search_name = normalize_name(food_name)

    for food in catalog["foods"]:

        possible_names = [
            food["name"],
            *food.get("aliases", [])
        ]

        for name in possible_names:
            if normalize_name(name) == search_name:
                return food

    return None


def make_food_id(name: str) -> str:
    """Crée un identifiant unique à partir du nom."""

    normalized = normalize_name(name)

    return re.sub(
        r"[^a-z0-9]+",
        "_",
        normalized
    ).strip("_")


def add_food(
    name: str,
    category: str = "other",
    aliases: list = None,
    default_unit: str = "g"
):
    """
    Ajoute un aliment au catalogue.
    Refuse les doublons.
    """

    if not name or not name.strip():
        raise ValueError("Le nom de l'aliment est obligatoire.")

    aliases = aliases or []

    # Vérifie si l'aliment existe déjà.
    existing_food = find_food(name)

    if existing_food:
        return {
            "status": "existing",
            "food": existing_food
        }

    catalog = load_catalog()

    # Vérifie également les alias.
    all_names = [
        food["name"]
        for food in catalog["foods"]
    ]

    for food in catalog["foods"]:
        all_names.extend(food.get("aliases", []))

    normalized_names = {
        normalize_name(value)
        for value in all_names
    }

    for alias in aliases:
        if normalize_name(alias) in normalized_names:
            raise ValueError(
                f"L'alias '{alias}' appartient déjà à un autre aliment."
            )

    # Génère un identifiant unique.
    food_id = make_food_id(name)

    existing_ids = {
        food["id"]
        for food in catalog["foods"]
    }

    base_id = food_id
    counter = 2

    while food_id in existing_ids:
        food_id = f"{base_id}_{counter}"
        counter += 1

    new_food = {
        "id": food_id,
        "name": name.strip(),
        "category": category,
        "aliases": aliases,
        "default_unit": default_unit
    }

    catalog["foods"].append(new_food)

    save_catalog(catalog)

    return {
        "status": "created",
        "food": new_food
    }


if __name__ == "__main__":

    test_names = [
        "Poitrine de poulet désossée",
        "Chicken breast",
        "Carottes fraîches",
        "Basmati rice",
        "Brocoli"
    ]

    for name in test_names:
        result = find_food(name)

        if result:
            print(f"{name} -> {result['id']}")
        else:
            print(f"{name} -> NON TROUVÉ")
