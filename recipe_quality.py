"""Contrôles des recettes nouvellement générées, avant tout calcul CNF."""
import re
from collections import Counter

from catalog_manager import normalize_name


GUIDANCE = """
Pour le poulet, utilise une seule coupe clairement nommée, par exemple
« Poitrine de poulet désossée sans peau », « Haut de cuisse de poulet
désossé sans peau », « Pilon de poulet » ou « Poulet haché ».
Évite « poulet blanc », « poulet cuissot » et les doublons.
Ne confonds pas les grammes par personne et ceux de la recette complète.
Nomme chaque ingrédient dans les étapes, y compris l'huile et chaque épice.
N'ajoute pas d'aliment absent de la liste pendant la préparation.
Ne propose pas d'accompagnement facultatif. Si un féculent est nécessaire,
indique son poids sec dans les ingrédients et utilise-le dans les étapes.
"""

CHICKEN = re.compile(r"\b(?:poulets?|chicken)\b")
CUT = re.compile(
    r"\b(?:poitrines?|cuisses?|pilons?|ailes?|filets?|escalopes?|hauts? de cuisse|"
    r"hache[es]*|entier[es]*|foies?|breast|thigh|drumstick|ground|wing)\b"
)
MEAT = re.compile(r"\b(?:poulets?|chicken|dinde|boeuf|porc|veau|agneau)\b")
OTHER = re.compile(r"\b(?:bouillon|fond|sauce|graisse|base|assaisonnement|epices|stock|broth)\b")
FOODS = {
    "poulet", "porc", "boeuf", "dinde", "saumon", "thon", "tofu", "crevette",
    "riz", "quinoa", "pate", "brocoli", "carotte", "courgette", "poivron",
    "oignon", "tomate", "ail", "huile", "beurre", "creme", "fromage", "oeuf",
    "gingembre", "cumin", "paprika", "curcuma", "coriandre", "sel", "poivre",
}


def clean(text):
    return normalize_name(text).replace("œ", "oe")


def food_words(text):
    words = set(re.findall(r"[a-z]+", text))
    return FOODS & (words | {word.removesuffix("s") for word in words})


# Une suggestion de service explicite ne fait pas partie du lot préparé.
# Ne jamais masquer les aliments d'une étape de cuisson ou d'une autre phrase.
SIDE = re.compile(
    r"\b(?:(?:facultatif|optionnel|si desire|si vous le souhaitez)\s*[:,]\s*)?"
    r"(?:servir|servez|accompagner|accompagnez)\s+"
    r"(?:(?:facultativement|eventuellement|si desire)\s+)?(?:avec|de|du)\s+"
    r"(?:du |de la |des |un peu de )?(?:riz|quinoa|pates|couscous)"
    r"(?:\s+ou\s+(?:du |des |de la )?(?:riz|quinoa|pates|couscous))?"
    r"(?:\s*,?\s*(?:selon (?:vos|tes) preferences|si (?:desire|vous le souhaitez|tu veux)|"
    r"au choix|facultatif|optionnel))?(?=\s*[.!?;]|$)"
)


def required_steps(steps):
    def keep_required(match):
        optional = re.search(r"facultatif|eventuellement|si |preferences|au choix|optionnel", match[0])
        return "" if optional else match[0]

    return SIDE.sub(keep_required, steps)


def quality_errors(recipe, weekly=False):
    errors = []
    if weekly and recipe.servings != 6:
        errors.append("Prévoir exactement 6 portions.")
    if not recipe.name.strip() or not recipe.ingredients or not any(map(str.strip, recipe.instructions)):
        errors.append("Fournir un nom, des ingrédients et des étapes.")

    names = [clean(item.name) for item in recipe.ingredients]
    steps = ". ".join(clean(step) for step in recipe.instructions)
    if "cuissot" in steps and "poulet" in steps:
        errors.append("Corriger la coupe de poulet dans les étapes.")
    for name, count in Counter(names).items():
        if count > 1:
            errors.append(f"Regrouper les lignes en double pour {name}.")
    chicken = 0
    meat = 0
    total = 0
    for item, name in zip(recipe.ingredients, names):
        if not name:
            errors.append("Un ingrédient est sans nom.")
        if re.search(r"\b(?:melange d.epices|epices\s*\()", name):
            errors.append(f"Séparer les épices de {name}.")
        total += item.quantity_g
        if OTHER.search(name):
            continue
        if CHICKEN.search(name):
            chicken += 1
            if "cuissot" in name or not CUT.search(name):
                errors.append(f"Coupe de poulet imprécise ou inconnue « {item.name} ».")
            if item.state != "raw":
                errors.append("Peser le poulet cru (raw).")
        if MEAT.search(name):
            meat += item.quantity_g
    if chicken > 1:
        errors.append("Utiliser une seule coupe de poulet et une seule quantité totale.")

    # Seuils de détection d'erreurs de lots, pas des objectifs nutritionnels.
    if weekly and not 100 <= total / recipe.servings <= 1500:
        errors.append("Vérifier le poids total par portion (100 à 1 500 g avant cuisson).")
    if weekly and meat / recipe.servings > 350:
        errors.append("Vérifier les viandes cumulées (plus de 350 g par portion).")

    listed = food_words(" ".join(names))
    used = food_words(required_steps(steps))
    if listed - used:
        errors.append("À intégrer aux étapes : " + ", ".join(sorted(listed - used)))
    if used - listed:
        errors.append("À quantifier ou à retirer des étapes : " + ", ".join(sorted(used - listed)))
    return errors
