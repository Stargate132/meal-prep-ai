
from nutrition import get_food_nutrition_by_catalog_id

ingredients = [
    {
        "id": "chicken_breast",
        "quantity_g": 400,
        "state": "raw"
    },
    {
        "id": "basmati_rice",
        "quantity_g": 300,
        "state": "dry"
    }
]

for ingredient in ingredients:
    result = get_food_nutrition_by_catalog_id(
        food_id=ingredient["id"],
        quantity_g=ingredient["quantity_g"],
        state=ingredient["state"]
    )

    print(f"\n--- {result['food_id']} ---")
    print(f"Aliment CNF : {result['food_description']}")
    print(f"Quantité : {result['quantity_g']} g")
    print(f"Calories : {result['calories']} kcal")
    print(f"Protéines : {result['protein_g']} g")
    print(f"Glucides : {result['carbs_g']} g")
    print(f"Lipides : {result['fat_g']} g")
    print(f"Approximation : {result['is_approximation']}")
