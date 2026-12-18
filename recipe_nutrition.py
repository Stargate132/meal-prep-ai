
from nutrition import get_food_nutrition_by_catalog_id
from ingredient_resolver import resolve_or_create_food
from catalog_manager import normalize_name


def calculate_recipe_nutrition(recipe: dict, ignored=None):

    servings = recipe["servings"]

    if servings <= 0:
        raise ValueError("Le nombre de portions doit être positif.")

    totals = {
        "calories": 0,
        "protein_g": 0,
        "carbs_g": 0,
        "fat_g": 0
    }

    calculated_ingredients = []
    unresolved_ingredients = []

    for ingredient in recipe["ingredients"]:

        name = ingredient["name"]
        quantity = ingredient["quantity_g"]
        state = ingredient["state"]
        if quantity is None:
            unresolved_ingredients.append({
                **ingredient, "reason": "Poids avant cuisson non fourni.", "ignored": True,
                "suggestions": []
            })
            continue

        key = (normalize_name(name), state)
        if ignored and key in ignored:
            unresolved_ingredients.append({
                **ignored[key], "name": name, "quantity_g": quantity, "state": state
            })
            continue

        try:
            resolution = resolve_or_create_food(name, state)

        except Exception as error:
            unresolved_ingredients.append({
                "name": name,
                "quantity_g": quantity,
                "state": state,
                "reason": f"Erreur de reconnaissance : {error}",
                "suggestions": []
            })
            continue

        if resolution["status"] not in ("existing", "created"):

            unresolved_ingredients.append({
                "name": name,
                "quantity_g": quantity,
                "state": state,
                "reason": resolution.get(
                    "reason",
                    "Correspondance introuvable ou incertaine."
                ),
                "suggestions": resolution.get("suggestions", [])
            })
            continue

        food = resolution["food"]

        try:
            nutrition = get_food_nutrition_by_catalog_id(
                food_id=food["id"],
                quantity_g=quantity,
                state=state
            )

        except Exception as error:
            unresolved_ingredients.append({
                "name": name,
                "quantity_g": quantity,
                "state": state,
                "reason": str(error),
                "suggestions": []
            })
            continue

        for key in totals:
            totals[key] += nutrition[key]

        calculated_ingredients.append({
            "name": name,
            "food_id": food["id"],
            "resolution_status": resolution["status"],
            "nutrition": nutrition
        })

    totals = {
        key: round(value, 2)
        for key, value in totals.items()
    }

    per_serving = {
        key: round(value / servings, 2)
        for key, value in totals.items()
    }

    return {
        "recipe_name": recipe["name"],
        "servings": servings,
        "totals": totals,
        "per_serving": per_serving,
        "calculated_ingredients": calculated_ingredients,
        "unresolved_ingredients": unresolved_ingredients,
        "is_complete": len(unresolved_ingredients) == 0
    }
