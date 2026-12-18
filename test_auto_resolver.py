
from ingredient_resolver import resolve_or_create_food

ingredients = [
    ("Cumin moulu", "raw"),
    ("Coriandre moulue", "raw")
]

for name, state in ingredients:

    print(f"\n--- {name} ---")

    result = resolve_or_create_food(name, state)

    print("Statut :", result["status"])

    if result["status"] == "created":
        print("Nouvel aliment :", result["food"])
        print("Correspondance :", result["mapping"])

    elif result["status"] == "existing":
        print("Déjà enregistré :", result["food"]["id"])

    else:
        print("Raison :", result.get("reason"))
        print("Suggestions :", result.get("suggestions"))
