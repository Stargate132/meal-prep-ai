
from recipe_nutrition import calculate_recipe_nutrition

recipe = {
    "name": "Poulet au riz basmati",
    "servings": 4,
    "ingredients": [
        {
            "name": "Poitrine de poulet",
            "quantity_g": 400,
            "state": "raw"
        },
        {
            "name": "Riz basmati",
            "quantity_g": 300,
            "state": "dry"
        },
        {
            "name": "Carottes",
            "quantity_g": 200,
            "state": "raw"
        },
        {
            "name": "Brocoli",
            "quantity_g": 200,
            "state": "raw"
        }
    ]
}

result = calculate_recipe_nutrition(recipe)

print("\n--- NUTRITION DE LA RECETTE ---")
print("Recette :", result["recipe_name"])
print("Portions :", result["servings"])
print("Calcul complet :", result["is_complete"])

print("\n--- TOTAL DE LA RECETTE ---")
print(result["totals"])

print("\n--- PAR PORTION ---")
print(result["per_serving"])

print("\n--- INGRÉDIENTS NON RÉSOLUS ---")

for ingredient in result["unresolved_ingredients"]:
    print(ingredient["name"], ":", ingredient["reason"])
