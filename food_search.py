
import re
import requests

from threading import Lock
from functools import lru_cache
from catalog_manager import normalize_name

CNF_URL = "https://health-infobase.canada.ca/api/cnf/query"

STOPWORDS = {
    "de", "du", "des", "d", "la", "le", "les",
    "a", "au", "aux", "en", "et"
}


def fetch_rows(query):
    response = requests.get(CNF_URL, params={"q": query}, timeout=30)
    response.raise_for_status()
    rows = response.json()
    if not isinstance(rows, list):
        raise ValueError("Réponse CNF invalide")
    for row in rows:
        if not isinstance(row, dict) or not re.fullmatch(r"[0-9]+", str(row.get("Food_Code", ""))):
            raise ValueError("Code CNF invalide")
        if not (row.get("Food_Description_FR") or row.get("Food_Description_EN")):
            raise ValueError("Description CNF absente")
    return rows


COLUMNS = "Food_Code, Food_Description_FR, Food_Description_EN"
index_lock = Lock()

PREPARED = re.compile(
    r"\b(charcuterie|deli|farci\w*|stuffed|pane[es]*|breaded|panure|"
    r"prets a manger|fast foods|soupe[s]?|soup[s]?|sandwich\w*|"
    r"tartinade|pizza[s]?|sauce[s]?|ketchup|saucisse[s]?|sausage[s]?|"
    r"melange|mix|aromatise\w*|flavou?red|assaisonn\w*|seasoned|"
    r"frit[es]*|fried|enfarine\w*|battered)\b"
)


def interactive_rank(row, tokens, query):
    """Classer les fiches CNF indépendamment de l'ordre des mots recherchés."""
    fr, en = (normalize_name(row.get(key) or "") for key in
              ("Food_Description_FR", "Food_Description_EN"))
    text = f"{fr} {en}"
    words = set(re.findall(r"\w+", text))
    first = {desc.split(",", 1)[0] for desc in (fr, en)}
    # Certaines fiches commencent par une catégorie plutôt que par l'aliment.
    for desc in (fr, en):
        category, _, rest = desc.partition(", ")
        if category in {"grains cerealiers", "grains", "poisson", "fish"}:
            first.add(rest.split(",", 1)[0])
    main_words = set(re.findall(r"\w+", " ".join(first)))
    prepared = bool(PREPARED.search(text)) and not PREPARED.search(query)
    raw = bool(words & {"raw", "cru", "crue", "crus", "crues", "dry", "uncooked"})
    # Préférer la coupe sans peau par défaut, sauf si la peau est demandée.
    skinless = ("skinless" in words or "meat only" in en) and not tokens & {"peau", "skin"}
    return (
        query in (fr, en),
        len(tokens & words),
        not prepared,
        bool(main_words & tokens),
        raw,
        "grains" in words and bool(words & {"ordinaire", "regular"}),
        ", viande seulement," in fr and fr.count(",") == 2 and len(tokens) == 1,
        skinless,
        query in first,
        query in fr or query in en,
        -len(words),
    )


@lru_cache(maxsize=1)
def food_index():
    # Les requêtes LIKE du CNF distinguent les accents. Filtrer les noms en mémoire.
    rows = fetch_rows(f"SELECT {COLUMNS} FROM food_name ORDER BY Food_Code")
    if not rows:
        raise ValueError("Index CNF vide")
    return [(row, normalize_name(row.get("Food_Description_FR") or ""),
             normalize_name(row.get("Food_Description_EN") or "")) for row in rows]


def food_by_code(code):
    if not re.fullmatch(r"[0-9]{1,10}", code):
        raise ValueError("Code CNF invalide")
    rows = fetch_rows(f"SELECT {COLUMNS} FROM food_name WHERE Food_Code = '{code}'")
    return next((row for row in rows if str(row["Food_Code"]) == code), None)


@lru_cache(maxsize=256)
def search_food(
    food_name: str,
    limit: int | None = 30,
    strict: bool = False
):

    food_name = food_name.strip().lower()

    if len(food_name) < 2:
        return []

    original_tokens = re.findall(
        r"[^\W_]+",
        food_name
    )

    token_groups = []

    for token in original_tokens:

        normalized = normalize_name(token)

        if normalized in STOPWORDS or len(normalized) < 2:
            continue

        variants = list(dict.fromkeys([
            token,
            normalized
        ]))

        token_groups.append(variants)

    if not token_groups:
        return []

    if strict:
        with index_lock:
            index = food_index()
        tokens = [normalize_name(group[0]) for group in token_groups]
        results = [row for row, fr, en in index
                   if all(token in fr or token in en for token in tokens)]
    else:
        conditions = []

        for variants in token_groups:

            variant_conditions = []

            for token in variants:

                safe_token = token.replace("'", "''")

                variant_conditions.append(
                    f"Food_Description_FR LIKE '%{safe_token}%'"
                )

                variant_conditions.append(
                    f"Food_Description_EN LIKE '%{safe_token}%'"
                )

            conditions.append(
                "(" + " OR ".join(variant_conditions) + ")"
            )

        operator = " OR "

        query = f"""
        SELECT DISTINCT
            Food_Code,
            Food_Description_FR,
            Food_Description_EN
        FROM food_name
        WHERE {operator.join(conditions)}
        """

        results = fetch_rows(query)

    normalized_query = normalize_name(food_name)

    search_tokens = [
        normalize_name(token)
        for token in original_tokens
        if normalize_name(token) not in STOPWORDS
    ]

    def score(item):

        descriptions = [
            normalize_name(
                item.get("Food_Description_FR") or ""
            ),
            normalize_name(
                item.get("Food_Description_EN") or ""
            )
        ]

        scores = []

        for description in descriptions:

            points = 0

            if description == normalized_query:
                points += 1000

            if description.split(",", 1)[0] == normalized_query:
                points += 100

            if description.startswith(normalized_query):
                points += 300

            if normalized_query in description:
                points += 150

            words = set(re.findall(r"\w+", description))

            for token in search_tokens:

                if token in words:
                    points += 50

                elif token in description:
                    points += 15

            scores.append(points)

        return max(scores)

    if strict:
        terms = set(tokens)
        results.sort(key=lambda row: interactive_rank(row, terms, normalized_query), reverse=True)
    else:
        results.sort(key=score, reverse=True)

    if limit is None:
        return results

    return results[:limit]


if __name__ == "__main__":

    while True:

        search = input(
            "\nRechercher un aliment (exit pour quitter) : "
        )

        if search.lower() == "exit":
            break

        try:

            results = search_food(
                search,
                limit=None,
                strict=True
            )

            print(f"\n{len(results)} résultats trouvés.\n")

            for item in results:

                print(
                    f"{item['Food_Code']} | "
                    f"{item['Food_Description_FR']} | "
                    f"{item['Food_Description_EN']}"
                )

        except Exception as error:

            print(f"Erreur : {error}")
