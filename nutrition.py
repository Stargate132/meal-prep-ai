
import requests
import json
from pathlib import Path
from profile_store import scoped

CNF_URL = "https://health-infobase.canada.ca/api/cnf/query"

# Codes officiels des nutriments CNF
NUTRIENTS = {
    "203": "protein_g",
    "204": "fat_g",
    "205": "carbs_g",
    "208": "calories"
}


def get_food_nutrition(food_code: str, quantity_g: float):
    """
    Récupère les valeurs nutritionnelles CNF.
    Les valeurs CNF sont exprimées par 100 g.
    """

    if quantity_g <= 0:
        raise ValueError("La quantité doit être supérieure à zéro.")

    query = f"""
    SELECT Nutrient_Code, Nutrient_Amount
    FROM nutrient_amount
    WHERE Food_Code = '{food_code}'
    AND Nutrient_Code IN ('203', '204', '205', '208')
    """

    response = requests.get(
        CNF_URL,
        params={"q": query},
        timeout=30
    )

    response.raise_for_status()
    rows = response.json()

    values = {}

    for row in rows:
        code = str(row["Nutrient_Code"])

        if code in NUTRIENTS:
            values[NUTRIENTS[code]] = float(row["Nutrient_Amount"])

    missing = set(NUTRIENTS.values()) - set(values.keys())

    if missing:
        raise ValueError(
            f"Nutriments manquants dans la CNF : {missing}"
        )

    factor = quantity_g / 100

    return {
        "food_code": food_code,
        "quantity_g": quantity_g,
        "protein_g": round(values["protein_g"] * factor, 2),
        "fat_g": round(values["fat_g"] * factor, 2),
        "carbs_g": round(values["carbs_g"] * factor, 2),
        "calories": round(values["calories"] * factor, 2)
    }


def get_food_nutrition_by_catalog_id(
    food_id: str,
    quantity_g: float,
    state: str
):
    """
    Calcule les macros à partir du catalogue central.

    Accepte :
    - les correspondances vérifiées manuellement;
    - les correspondances acceptées automatiquement.

    Conserve les informations de fiabilité.
    """

    mappings_path = (
        Path(__file__).parent
        / "catalog"
        / "food_mappings.json"
    )

    with open(scoped(mappings_path), "r", encoding="utf-8") as file:
        data = json.load(file)

    mapping = data["mappings"].get(food_id)

    if not mapping:
        raise ValueError(
            f"Aucune correspondance CNF pour : {food_id}"
        )

    manually_verified = mapping.get("verified", False)
    automatically_accepted = mapping.get("auto_accepted", False)

    if not manually_verified and not automatically_accepted:
        raise ValueError(
            f"La correspondance de {food_id} n'est pas validée."
        )

    if state != mapping["state"]:
        raise ValueError(
            f"État incompatible pour {food_id}. "
            f"Attendu : {mapping['state']}, reçu : {state}"
        )

    result = get_food_nutrition(
        food_code=mapping["food_code"],
        quantity_g=quantity_g
    )

    result["food_id"] = food_id
    result["food_description"] = mapping["description"]
    result["is_approximation"] = mapping.get(
        "is_approximation", False
    )
    result["match_type"] = mapping.get(
        "match_type",
        "unknown"
    )
    result["verified"] = manually_verified
    result["auto_accepted"] = automatically_accepted

    return result
