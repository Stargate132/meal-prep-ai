
import re

from food_search import search_food
from catalog_manager import normalize_name


STOPWORDS = {
    "de", "du", "des", "d", "la", "le", "les",
    "a", "au", "aux", "en", "et", "un", "une"
}

PREPARATION_WORDS = {
    "moulu", "moulue", "moulus", "moulues",
    "frais", "fraiche", "fraiches",
    "entier", "entiere", "entiers", "entieres",
    "hache", "hachee", "haches", "hachees",
    "emince", "emincee", "emincees",
    "seche", "sechee", "seches",
    "deshydrate", "deshydratee",
    "poudre", "ground", "fresh", "whole",
    "chopped", "minced", "dried", "powder"
}


PREFERRED_CODES = {
    "beurre": "92",
    "sel": "214",
    "sel de table": "214",
    "poulet hache": "918",
    "boeuf hache": "2683",
    "riz blanc": "4471",
    "oignon": "2401",
    "oignons": "2401",
    "pomme de terre": "2417",
    "pommes de terre": "2417",
    "gingembre frais": "2091",
    "gingembre": "2091"
}


SYNONYMS = {
    "beurre": ["butter"],
    "sel": ["salt", "table salt"],
    "poulet hache": ["ground chicken", "chicken"],
    "boeuf hache": ["ground beef", "beef"],
    "riz blanc": ["white rice", "long grain white rice"],
    "oignon": ["onion"],
    "oignons": ["onion"],
    "pommes de terre": ["potato", "potatoes"],
    "pomme de terre": ["potato", "potatoes"],
    "huile d olive": ["olive oil"],
    "riz basmati": ["basmati rice", "white rice"],
    "gingembre frais": ["gingembre", "ginger"],
    "gingembre": ["ginger"]
}


def get_tokens(name):
    tokens = re.findall(r"\w+", normalize_name(name))

    result = []

    for token in tokens:
        if token in STOPWORDS or len(token) <= 1:
            continue

        if token in PREPARATION_WORDS:
            continue

        if token == "oignons":
            token = "oignon"
        elif token == "pommes":
            token = "pomme"

        result.append(token)

    return result


def simplify_ingredient_name(name):
    tokens = get_tokens(name)
    return " ".join(tokens) if tokens else name


def match_ingredient(ingredient_name: str, state: str = None):

    normalized_name = normalize_name(ingredient_name)

    search_names = [
        simplify_ingredient_name(ingredient_name)
    ]

    for key, alternatives in SYNONYMS.items():
        if normalize_name(key) == normalized_name:
            search_names.extend(alternatives)

    unique_search_names = []
    seen = set()

    for name in search_names:
        normalized = normalize_name(name)

        if normalized and normalized not in seen:
            seen.add(normalized)
            unique_search_names.append(name)

    candidates = {}

    for search_name in unique_search_names:

        try:
            results = search_food(search_name, limit=100)
        except Exception:
            continue

        for item in results:

            code = str(item["Food_Code"])

            description_fr = item["Food_Description_FR"] or ""
            description_en = item["Food_Description_EN"] or ""

            tokens_fr = set(get_tokens(description_fr))
            tokens_en = set(get_tokens(description_en))
            all_tokens = tokens_fr | tokens_en

            search_tokens = set(get_tokens(search_name))
            ingredient_tokens = set(get_tokens(ingredient_name))

            score = 0

            # Correspondance des mots principaux.
            score += len(search_tokens & all_tokens) * 10

            if search_tokens and (
                search_tokens.issubset(tokens_fr)
                or search_tokens.issubset(tokens_en)
            ):
                score += 20

            if ingredient_tokens.issubset(all_tokens):
                score += 15

            # Favorise l'état demandé.
            if state == "raw":
                if "cru" in tokens_fr or "raw" in tokens_en:
                    score += 20
                if "cuit" in tokens_fr or "cooked" in tokens_en:
                    score -= 30

            elif state == "dry":
                if "sec" in tokens_fr or "dry" in tokens_en:
                    score += 20
                if "cuit" in tokens_fr or "cooked" in tokens_en:
                    score -= 30

            # Écarte certains produits composés.
            forbidden = {
                "sauce", "soupe", "soup", "salade",
                "casserole", "conserve", "canned",
                "snack", "grignotises", "farine", "flour"
            }

            if all_tokens & forbidden:
                score -= 35

            if (
                code not in candidates
                or score > candidates[code]["score"]
            ):
                candidates[code] = {
                    "food_code": code,
                    "description_fr": description_fr,
                    "description_en": description_en,
                    "score": score,
                    "searched_as": search_name
                }

    matches = list(candidates.values())

    # Priorité aux aliments dont le code CNF a été vérifié.
    preferred_code = PREFERRED_CODES.get(normalized_name)

    if preferred_code:
        preferred = [
            item for item in matches
            if item["food_code"] == preferred_code
        ]

        if preferred:
            preferred[0]["score"] = 1000
            matches = preferred + [
                item for item in matches
                if item["food_code"] != preferred_code
            ]

    matches.sort(key=lambda item: item["score"], reverse=True)

    return matches


if __name__ == "__main__":

    ingredients = [
        ("beurre", "raw"),
        ("sel", "raw"),
        ("poulet hache", "raw"),
        ("boeuf hache", "raw"),
        ("riz blanc", "dry"),
        ("oignons", "raw"),
        ("pommes de terre", "raw"),
        ("gingembre frais", "raw")
    ]

    for name, state in ingredients:

        print(f"\n--- {name} ({state}) ---")

        matches = match_ingredient(name, state)

        for match in matches[:5]:
            print(
                match["food_code"],
                "| Score:", match["score"],
                "|", match["description_fr"],
                "|", match["description_en"]
            )

        if not matches:
            print("Aucune correspondance.")
