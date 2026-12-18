
from food_search import search_food

searches = [
    "green onion",
    "spring onion",
    "scallion",
    "salt",
    "table salt",
    "beurre",
    "poulet hache",
    "boeuf hache",
    "riz blanc",
    "oignons",
    "pommes de terre"
]

for term in searches:

    print(f"\n--- {term} ---")

    try:
        results = search_food(term, limit=10)

        for item in results:
            print(
                item["Food_Code"],
                "|",
                item["Food_Description_FR"],
                "|",
                item["Food_Description_EN"]
            )

        if not results:
            print("Aucun résultat.")

    except Exception as error:
        print("ERREUR :", error)
