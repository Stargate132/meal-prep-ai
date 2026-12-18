
import requests
from recipe_nutrition import calculate_recipe_nutrition

# Demande une vraie recette à Qwen
response = requests.post(
    "http://127.0.0.1:8000/api/generate",
    json={
        "prompt": (
            "Crée une recette de meal prep pour 4 portions "
            "avec poitrine de poulet, riz basmati, carottes "
            "et brocoli. Utilise des ingrédients individuels, "
            "des quantités en grammes et indique leur état "
            "(raw ou dry). Retourne une recette complète en français."
        )
    },
    timeout=180
)

response.raise_for_status()

recipe = response.json()["recipe_data"]

# Calcule automatiquement les macros
result = calculate_recipe_nutrition(recipe)

print("\n--- RECETTE GÉNÉRÉE PAR QWEN ---")
print(recipe["name"])

print("\n--- RÉSULTATS NUTRITIONNELS ---")
print("Calcul complet :", result["is_complete"])
print("Total :", result["totals"])
print("Par portion :", result["per_serving"])

print("\n--- INGRÉDIENTS NON RÉSOLUS ---")

for ingredient in result["unresolved_ingredients"]:
    print(ingredient["name"], ":", ingredient["reason"])
