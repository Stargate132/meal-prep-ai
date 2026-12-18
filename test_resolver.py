
from ingredient_resolver import resolve_or_create_food


ingredients = [
    ("beurre", "raw"),
    ("sel", "raw"),
    ("poulet hache", "raw"),
    ("boeuf hache", "raw"),
    ("riz blanc", "dry"),
    ("oignons", "raw"),
    ("pommes de terre", "raw"),
    ("celeri", "raw"),
    ("tahini", "raw")
]

for name, state in ingredients:

    print(f"\n--- {name} ---")

    result = resolve_or_create_food(name, state)

    print("Statut :", result["status"])

    if result.get("food"):
        print("ID catalogue :", result["food"]["id"])
        print("Nom :", result["food"]["name"])
        print("Code CNF :", result["mapping"]["food_code"])
        print("Description :", result["mapping"]["description"])

    else:
        print("Raison :", result.get("reason"))

        for suggestion in result.get("suggestions", [])[:3]:
            print(
                "Suggestion :",
                suggestion["food_code"],
                "|",
                suggestion["description_fr"]
            )
