"""Les recherches externes utilisent uniquement des termes prédéfinis."""
import random
import re

import requests

from recipe_quality import clean


SEARCHES = {
    "chicken": "poulet", "beef": "boeuf", "pork": "porc", "salmon": "saumon",
    "lentil": "lentille", "lamb": "agneau", "turkey": "dinde", "tofu": "tofu",
}
GROUPS = [
    ("olive noire", "olives noires", "black olive"),
    *SEARCHES.items(), ("crab", "crabe"), ("lobster", "homard"),
    ("crevette", "shrimp", "prawn"), ("riz brun", "riz complet", "brown rice"),
    ("parmesan", "parmigiano"), ("cottage cheese", "fromage cottage"),
    ("mushroom", "champignon"), ("onion", "oignon"), ("garlic", "ail"),
    ("cilantro", "coriander", "coriandre"), ("bell pepper", "poivron"),
    ("tomato", "tomate", "tomatoes"), ("egg", "oeuf"), ("cheese", "fromage"),
]
TECHNIQUES = {
    "marinat": "marinade", "simmer": "mijotage", "stir-fry": "sauté au wok",
    "grill": "grillade", "roast": "rôtissage", "brais": "braisage",
    "blend": "mixer", "porridge": "texture de bouillie", "carameliz": "caramélisation",
    "toast": "torréfaction", "glaze": "glaçage", "steam": "cuisson vapeur",
    "sear": "saisir", "bake": "cuisson au four", "knead": "pétrissage",
}


def words(text):
    return " ".join(re.findall(r"\w+", clean(text)))


def exclusions(dislikes, texts):
    haystack = "\n".join(words(text) for text in texts)
    matches = []
    for food in dislikes:
        name = words(food)
        if not name:
            continue
        variants = {name.removesuffix("s")}
        for group in GROUPS:
            if name in group or name.removesuffix("s") in group:
                variants.update(group)
        if any(re.search(r"\b" + re.escape(term) + r"s?\b", haystack) for term in variants if term):
            matches.append(food)
    return matches


def fetch_meals(term):
    response = requests.get("https://www.themealdb.com/api/json/v1/1/search.php",
                            params={"s": term}, timeout=6)
    response.raise_for_status()
    data = response.json()
    if not isinstance(data, dict) or "meals" not in data or not isinstance(data["meals"], (list, type(None))):
        raise ValueError("Réponse TheMealDB invalide")
    meals = []
    for row in data["meals"] or []:
        if not isinstance(row, dict) or not re.fullmatch("[0-9]+", str(row.get("idMeal", ""))):
            continue
        title = str(row.get("strMeal") or "").strip()[:100]
        ingredients = [str(row.get(f"strIngredient{i}") or "").strip()[:80] for i in range(1, 21)]
        ingredients = [name for name in ingredients if name]
        method = str(row.get("strInstructions") or "").lower()
        techniques = [label for term, label in TECHNIQUES.items() if term in method]
        if title and ingredients:
            meals.append({"id": str(row["idMeal"]), "title": title, "ingredients": ingredients,
                          "techniques": techniques})
    return meals


def pick_sources(keys, dislikes, preferences, previous):
    terms = list(SEARCHES)
    random.shuffle(terms)
    terms.sort(key=lambda term: not exclusions([term], [preferences]))
    seen = {meal.get("source", {}).get("id") for meal in (previous or {}).values()
            if isinstance(meal, dict)}
    sources = {}
    for term in terms[:4]:
        try:
            meals = fetch_meals(term)
        except (ValueError, requests.RequestException):
            continue
        options = [meal for meal in meals if meal["id"] not in seen and
                   not exclusions(dislikes, [meal["title"], *meal["ingredients"]])]
        if options:
            chosen = random.choice(options)
            sources[keys[len(sources)]] = chosen
            seen.add(chosen["id"])
            if len(sources) == len(keys):
                break
    return sources
