"""Choix de plats du Guide alimentaire canadien, sans génération de texte."""
import html
import random
import re
from fractions import Fraction
from itertools import combinations
from shopping_plan import estimate

import requests

from recipe_inspiration import exclusions, words
from recipe_quality import clean


BASE = "https://www.canada.ca/fr/sante-canada/services/guide-alimentaire/manger-favoriser/cuisine/recettes"
HOT = re.compile(
    r"\b(?:epicee?s?|piquante?s?|spicy|chill?is?|cayenne|jalapenos?|habaneros?|"
    r"sriracha|harissa|tabasco|chipotles?|gochujang|sambal|doubanjiang|wasabi|"
    r"cari|curry|cajun|masala|mapo|forte?s? en bouche|sauce forte|salsa|"
    r"pepperoncini|chile|sauce buffalo|hot sauce|hot peppers?|red pepper flakes|"
    r"piments?(?! doux\b| de la jamaique\b))\b"
)


def compatible(profile, texts):
    dislikes = profile.get("disliked_foods", [])
    if exclusions(dislikes, texts):
        return False
    return not profile.get("avoid_spicy", True) or not any(
        HOT.search(words(re.sub(r"\bépices\b", "aromates", text, flags=re.I))) for text in texts
    )


def page(slug=""):
    url = BASE + ("/" + slug if slug else "") + ".html"
    response = requests.get(url, timeout=(4, 8))
    response.raise_for_status()
    return response.content.decode("utf-8")


def plain(fragment):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", fragment)).split())


def candidates(index, profile, preferences, skip):
    options = []
    for tags, card in re.findall(r'data-wb-tags="([^"]+)"(.*?)</div>', index, re.S):
        if "meal__diner_souper" not in tags or "collection__congelables" not in tags:
            continue
        match = re.search(r'/recettes/([a-z0-9-]+)\.html"', card)
        if not match or match[1] in skip or not compatible(profile, [plain(card)]):
            continue
        if match[1].startswith(("tortillas-", "sauce-", "soupe-simple-dejeuner")):
            continue
        options.append(match[1])
    hints = set(words(preferences).split()) - {"du", "avec", "de", "et", "le", "la"}
    random.shuffle(options)
    proteins = {"dinde", "poulet", "boeuf", "porc", "tofu", "saumon", "orignal",
                "pois", "haricots", "lentilles", "poisson", "tempeh"}
    from portion_recipes import FOODS
    keywords = {841: "poulet", 1931: "porc", 2417: "patate"}
    sale = {keywords.get(c, words(FOODS[c]).split()[0].removesuffix("s"))
            for c in profile.get("_sale_codes", [])}
    def priority(slug):
        tokens = set(slug.split("-"))
        hits = sale & {token.rstrip("s") for token in tokens}
        return (len(tokens & hints), len(hits & proteins), len(hits), bool(tokens & proteins), "soupe" not in tokens)
    options.sort(key=priority, reverse=True)
    return options


FRACTIONS = {"¼": .25, "½": .5, "¾": .75, "⅓": 1/3, "⅔": 2/3, "⅛": .125}


def ingredient(line, factor):
    # On conserve les volumes et les unités de la source, sans déduire de densité.
    match = re.match(r"^(\d+(?:[.,]\d+)?|\d+/\d+|un[e]?|[¼½¾⅓⅔⅛])(?:\s*([¼½¾⅓⅔⅛]))?\s+(.+)$", line, re.I)
    if not match:
        raise ValueError("Mesure non reconnue")
    number, fraction, name = match.groups()
    number = number.lower()
    amount = FRACTIONS.get(number, 1) if not number[0].isdigit() else float(Fraction(number.replace(",", ".")))
    amount += FRACTIONS.get(fraction, 0)
    if not amount or re.match(r"^(à |ou \d|\d+/\d+ )", name):
        raise ValueError("Quantité ambiguë")
    unit = ""
    measure = re.match(r"^(kg|g|ml|l)\b\s*(?:\([^)]*\)\s*)?(.+)$", name, re.I)
    if measure:
        unit, name = measure.groups()
        unit = unit.lower()
        if unit in ("kg", "l"):
            amount *= 1000
            unit = "g" if unit == "kg" else "ml"
        name = re.sub(r"^(?:de |d[’'])", "", name)
    weight = re.search(r"\((?:environ )?(\d+)\s*g\b[^)]*\)", name)
    if weight and not unit and not re.search(r"chacun|paquet|boîte|conserve|sachet", name):
        amount, unit = int(weight[1]), "g"
        name = name.replace(weight[0], "").strip()
    quantity = round(amount * factor, 4)
    result = {"name": name, "amount": quantity, "unit": unit, "quantity_g": None, "state": None}
    # Un poids cuit ou un état incertain ne doit jamais devenir un poids cru.
    if unit == "g" and not re.search(r"\b(cuit\w*|precuit\w*|conserve|fume\w*|bouillon|sauce|jus)\b", clean(name)):
        if re.search(r"\b(poulet|boeuf|porc|veau|dinde|saumon|truite|poisson)\b", clean(name)):
            result.update(quantity_g=quantity, state="raw")
        elif re.search(r"\b(riz|quinoa|pates|spaghettis?|lentilles)\b", clean(name)):
            result.update(quantity_g=quantity, state="dry")
    return result


def parse_recipe(slug, markup, profile):
    title = re.search(r"<title>(.*?) - Canada.ca</title>", markup, re.S)
    servings = re.search(r"Portions</strong>\s*<br\s*/?>\s*(\d+)\s*</div>", markup)
    sections = re.split(r"<h2\b[^>]*>", markup)
    if not title or not servings or not int(servings[1]):
        raise ValueError("Fiche incomplète")
    title = plain(title[1])
    count = int(servings[1])

    def lines(heading):
        block = next((s for s in sections if plain(s.split("</h2>")[0]) == heading), "")
        return [plain(li) for li in re.findall(r"<li\b[^>]*>(.*?)</li>", block, re.S) if plain(li)]

    ingredients, steps = lines("Ingrédients"), lines("Préparation")
    if not ingredients or not steps or not compatible(profile, [title, *ingredients, *steps]):
        raise ValueError("Plat incompatible")

    def minutes(label):
        value = re.search(label + r"</strong>\s*<br\s*/?>\s*(\d+)\s*min(?:utes?)?\s*</div>", markup)
        return int(value[1]) if value else None

    return {
        "source": {"provider": "canada", "id": slug, "title": title, "servings": count},
        "recipe": {"name": title, "servings": 6, "instructions": steps,
                   "ingredients": [ingredient(line, 6 / count) for line in ingredients],
                   "preparation_minutes": minutes("Temps de préparation"),
                   "cooking_minutes": minutes("Temps de cuisson")},
    }


def choose(keys, profile, preferences, previous, notify):
    skip = {meal.get("source", {}).get("id") for meal in (previous or {}).values() if isinstance(meal, dict)}
    options = candidates(page(), profile, preferences, skip)
    pool = []
    compare = bool(profile.get("_inventory")) and keys != ["recette"]
    for slug in list(dict.fromkeys(options))[:16]:
        key = keys[min(len(pool), len(keys) - 1)]
        notify({"lunch": "Recherche du repas 1…", "dinner": "Recherche du repas 2…"}.get(key, "Recherche en cours…"))
        try:
            meal = parse_recipe(slug, page(slug), profile)
        except (requests.RequestException, ValueError):
            continue
        pool.append(meal)
        if len(pool) == len(keys) and not compare:
            return dict(zip(keys, pool))
        if len(pool) == 5:
            break
    if len(pool) >= len(keys):
        fixed = [previous[k] for k in ("lunch", "dinner") if k not in keys and previous]
        hints = set(words(preferences).split()) - {"du", "avec", "de", "et", "le", "la"}

        def rank(pair):
            names = " ".join(m["recipe"]["name"] for m in pair)
            score, _ = estimate([*pair, *fixed], profile)
            return -len(hints & set(words(names).split())), score

        return dict(zip(keys, min(combinations(pool, len(keys)), key=rank)))
    raise ValueError("Pas assez de plats compatibles dans les fiches consultées. Ton plan reste inchangé.")
