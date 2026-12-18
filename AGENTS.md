# Meal Prep AI — Instructions pour Codex

## Collaboration
- Répondre en français, avec des explications simples et concrètes. Le propriétaire débute en développement de cette application.
- Modifier directement les fichiers du projet plutôt que demander de copier-coller du code. Inspecter les fichiers réels avant toute modification : ce document est un état de référence, pas une garantie de leur contenu actuel.
- Avancer par petites étapes fonctionnelles, privilégier la simplicité, éviter les refactorisations inutiles. Tester les changements et résumer les fichiers modifiés, les résultats et les limites.
- Préserver les données utilisateur, les mappings validés et les fonctionnalités existantes. Ne pas effacer les fichiers JSON ni écraser les changements locaux. Demander avant une opération destructive, une nouvelle dépendance importante ou une migration.

## Vision du produit
Assistant personnel de meal prep, avec IA locale, accessible sur ordinateur et éventuellement téléphone. Il doit générer exactement deux recettes différentes par semaine : un lunch de 6 portions et un souper de 6 portions, soit 12 repas préparés. Un lunch et un souper restent libres. Pas de cuisine quotidienne. Préparation en lot le dimanche, idéalement 90 à 120 minutes pour les deux recettes ensemble.

Objectifs : recettes savoureuses, simples, économiques, riches en protéines, adaptées à la perte de gras et au développement musculaire. Budget flexible, priorité aux rabais. À terme : inventaire, circulaires Maxi, Super C, IGA, Walmart et Metro, détection des rabais exceptionnels, liste d'épicerie, recommandations de stockage, apprentissage des goûts via notes, commentaires, favoris et recettes rejetées. Ces fonctionnalités futures ne doivent pas être développées toutes en même temps.

## Environnement
- Windows 11, PowerShell, VS Code.
- Racine : `C:\Projects\meal-prep-ai`.
- Python 3.14, environnement virtuel `.venv`.
- Backend FastAPI/Uvicorn : `python -m uvicorn main:app --reload` depuis la racine.
- API : http://127.0.0.1:8000 ; documentation : http://127.0.0.1:8000/docs.
- Frontend React/Vite, dans `frontend` : `npm run dev` ; http://localhost:5173.
- Ollama local : `http://localhost:11434/api/chat`, modèle `qwen3:8b`.
- Stockage JSON pour le MVP. PostgreSQL éventuellement, sans migration prématurée.
- Accès téléphone via Tailscale envisagé plus tard ; ne pas exposer directement le backend sur Internet.
- Utiliser l'environnement virtuel existant et vérifier les dépendances avant d'en installer.

## Architecture connue
- `main.py` : routes FastAPI, génération Ollama, planification, validation manuelle, persistance.
- `recipe_models.py` : modèles Pydantic Ingredient, Storage, Recipe.
- `nutrition.py` : récupération des nutriments CNF et calcul par quantité.
- `food_search.py` : recherche bilingue dans le CNF.
- `ingredient_matcher.py` : classement et codes préférés.
- `ingredient_resolver.py` : résolution des ingrédients et mappings vérifiés.
- `catalog_manager.py` : normalisation, catalogue, alias et identifiants.
- `recipe_nutrition.py` : totaux, valeurs par portion, ingrédients non résolus.
- `catalog/food_catalog.json`, `catalog/food_mappings.json` : données persistantes, à préserver.
- `data/profile.json`, `data/meal_plan.json`, `data/pending_ingredients.json`.
- `frontend/src/App.jsx`, `App.css`, `index.css`, `main.jsx`, `frontend/vite.config.js`.
- Des scripts `test_*.py` existent ; vérifier leur contenu avant de les lancer.

## Règles métier et nutrition
- Quantités en grammes pour la recette complète, puis division par le nombre de portions.
- États actuellement autorisés : `raw` et `dry`. Respecter la convention existante des sauces, huiles et condiments ; ne pas confondre poids sec, cru et cuit.
- Chaque ingrédient doit être séparé, y compris les épices. Éviter les noms vagues, préciser les coupes de viande.
- Ne jamais inventer les macros avec le LLM. Utiliser le Fichier canadien sur les éléments nutritifs (CNF) de Santé Canada : `https://health-infobase.canada.ca/api/cnf/query`.
- Nutriments : calories, protein_g, carbs_g, fat_g. Les résultats incomplets doivent être clairement indiqués (`is_complete` et `unresolved_ingredients`), jamais présentés comme des totaux définitifs.
- Conserver `quantity_g` et `state` dans les ingrédients non résolus.
- Ne jamais accepter automatiquement une correspondance incertaine. Réutiliser les mappings vérifiés compatibles avec l'état. Les codes préférés existants sont des correspondances configurées, pas une preuve indépendante de leur exactitude ; vérifier leur description si nécessaire.
- Exemples d'erreurs à éviter : beurre associé au tahini, céleri associé au céleri-rave, tomates associées au ketchup, mélange d'épices associé à un seul aliment.
- Une validation manuelle doit sauvegarder l'aliment et le code CNF réel, puis recalculer le plan. Un aliment sans code CNF peut exister dans le catalogue mais doit rester nutritionnellement non résolu.
- Conservation : respecter les limites du modèle (maximum 4 jours au réfrigérateur), prévoir congélation des portions suivantes et instructions de refroidissement/réchauffage.
- Le profil JSON est la source de vérité pour les préférences ; vérifier sa cohérence avec les 6 portions par recette. Ne pas imposer de nouveaux objectifs caloriques sans demande.

## État au 17 décembre 2026
- Backend et frontend démarrent. Génération de recettes Ollama et calcul nutritionnel testés avec succès sur des exemples.
- Plan hebdomadaire à deux recettes de six portions déjà implémenté.
- Interface de validation des ingrédients non reconnus déjà affichée, avec cinq suggestions et boutons de confirmation/ajout sans CNF. La validation de bout en bout n'a pas encore été confirmée.
- `food_search.py` vient d'être remplacé et son test interactif en terminal a réussi selon le propriétaire. Signature attendue : `search_food(food_name, limit=30, strict=False)`, avec `limit=None` pour tous les résultats retournés, `strict=True` pour combiner les mots, cache LRU et classement. Préserver la compatibilité du matcher existant. Le cache et les limites éventuelles de l'API doivent être pris en compte.
- Une version modifiée de `main.py` a été fournie dans ChatGPT, mais son installation et son fonctionnement local ne sont pas confirmés. Inspecter la version présente sur disque.
- Routes existantes connues : GET `/`, GET `/api/profile`, POST `/api/generate`, POST et GET `/api/meal-plan`, GET `/api/pending-ingredients`, POST `/api/validate-ingredient`.

## PRIORITÉ IMMÉDIATE : recherche CNF interactive
Le propriétaire ne veut plus être limité aux cinq suggestions. Il veut chercher lui-même dans le CNF en temps réel, sélectionner le véritable aliment et sauvegarder la correspondance sans éditer les JSON manuellement.

1. Inspecter `main.py`, `food_search.py`, `ingredient_resolver.py`, `nutrition.py`, les structures JSON et le frontend. Vérifier les changements déjà présents avant de coder.
2. Ajouter ou vérifier GET `/api/foods/search?q=...` : recherche bilingue, mode strict, résultats classés, codes et descriptions FR/EN, pas de limite arbitraire à cinq. Gérer requêtes courtes, erreurs réseau et éventuelle pagination/limite de l'API. Ne pas promettre plus que les résultats effectivement retournés.
3. Adapter POST `/api/validate-ingredient` pour accepter un code sélectionné via la recherche, même absent des suggestions initiales. Vérifier le code auprès du CNF côté serveur (recherche exacte par code numérique validé), ne pas faire confiance à la description envoyée par le client. Conserver la vérification que l'ingrédient est en attente. Sauvegarder sous l'identifiant canonique utilisé par le resolver, avec état et métadonnées de validation manuelle. Éviter d'écraser un mapping d'un autre état sans avertissement.
4. Dans `App.jsx`, remplacer ou compléter le sélecteur fixe par un champ prérempli avec le nom de l'ingrédient, modifiable en français/anglais. Recherche après environ 300 ms de debounce, annulation ou ignorance des réponses obsolètes, états chargement/erreur/aucun résultat, liste consultable, choix explicite et confirmation. Conserver les suggestions initiales si utiles, mais ne pas limiter le choix à celles-ci. Adapter `App.css` en conservant le style violet et responsive.
5. Après confirmation, actualiser les ingrédients en attente ET les macros du plan affiché. Vérifier qu'une validation persistante est réutilisée dans une recette ultérieure. Si ajout sans CNF, expliquer que les macros restent incomplètes.
6. Tester : recherche `tomate`, `poireaux`, `poulet haché`, `celeri` ; validation d'un résultat hors des cinq suggestions, rejet d'un code inexistant, persistance après redémarrage, recalcul des macros, absence de régression sur le plan 6+6. Utiliser des fixtures ou sauvegardes pour les tests qui écrivent des données ; ne pas modifier les données personnelles pour un test sans accord.

Critère de fin : depuis le navigateur, l'utilisateur peut rechercher et choisir un aliment CNF, le valider et constater le recalcul nutritionnel sans passer par PowerShell ni modifier un JSON.

## Après cette étape
Ne pas commencer avant validation de la recherche interactive. Priorités futures à confirmer avec le propriétaire : affichage complet du plan et liste d'épicerie, inventaire, circulaires et prix, préférences persistantes, automatisation et accès mobile.
