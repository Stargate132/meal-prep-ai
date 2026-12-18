
import { useEffect, useState, useMemo } from "react";
import {
  ChefHat, CalendarDays, Package, Tags, Brain, ShoppingCart, Download,
  Sparkles, Flame, Target, LoaderCircle, Utensils, ArrowUp, ArrowDown,
  CheckCircle2, AlertCircle, RefreshCw, PlusCircle, Sun, Moon
} from "lucide-react";

import { ProfileMenu, GoalLabel } from "./Profiles";
import "./App.css";
import Inventory from "./Inventory";
import { useInventory } from "./useInventory";
import { groceries, measure, displayName, byStore, copyText, locations, purchases, purchaseLocation } from "./groceries";
import { downloadGroceries } from "./groceryPdf";
import { withDeals } from "./deals";
import OfferPreview from "./OfferPreview";

function FoodSearch({ ingredient, disabled, onValidate }) {
  const [query, setQuery] = useState(ingredient.ingredient_name);
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState("");
  const [choice, setChoice] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/foods/search?strict=true&q=" + encodeURIComponent(term),
          { signal: controller.signal });
        if (!response.ok) throw new Error();
        const foods = await response.json();
        if (controller.signal.aborted) return;
        setChoice("");
        setResults(foods);
        setStatus(foods.length ? foods.length + " résultats reçus du CNF" : "Aucun résultat. Essaie un autre terme.");
      } catch {
        if (!controller.signal.aborted) setStatus("Recherche indisponible.");
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, retry]);

  const foods = results.length ? results :
    query === ingredient.ingredient_name ? ingredient.suggestions || [] : [];

  return (
    <fieldset className="cnf" disabled={disabled}>
      <label>Rechercher dans le CNF en français ou en anglais
        <input type="search" value={query} onChange={event => {
          setQuery(event.target.value);
          setResults([]);
          setChoice("");
          setStatus("");
        }} />
      </label>
      <small role="status">{query.trim().length < 2 ? "Entre au moins deux caractères." :
        status || "Recherche en cours…"}</small>
      {status === "Recherche indisponible." &&
        <button type="button" className="refresh-button" onClick={() => {
          setStatus("");
          setRetry(retry + 1);
        }}>Réessayer</button>}
      {!results.length && foods.length > 0 && <p>Suggestions initiales</p>}
      <div className="cnf-list" key={query}>
        {foods.map(food => (
          <label key={food.food_code}>
            <input type="radio" name={ingredient.ingredient_name + "-" + ingredient.state}
              checked={choice === String(food.food_code)}
              onChange={() => setChoice(String(food.food_code))} />
            <span>{food.description_fr}<small>{food.description_en} · CNF {food.food_code}</small></span>
          </label>
        ))}
      </div>
      {choice && <p>Code choisi · CNF {choice}</p>}
      <div className="validation-actions">
        <button type="button" disabled={disabled || !choice} onClick={() => onValidate(ingredient, choice)}>
          <CheckCircle2 size={17} /> Confirmer la correspondance
        </button>
        <button type="button" className="secondary-button" onClick={() => onValidate(ingredient, null)}>
          <PlusCircle size={17} /> Ajouter sans correspondance CNF
        </button>
      </div>
      <small>Sans code CNF, les macros restent incomplètes et l’ingrédient reste à valider.</small>
    </fieldset>
  );
}

function Source({ source }) {
  if (!source) return null;
  if (source.provider === "canada") return <p className="source-link">
    <a target="_blank" rel="noreferrer" href={"https://www.canada.ca/fr/sante-canada/services/guide-alimentaire/manger-favoriser/cuisine/recettes/" + source.id + ".html"}>
      Voir la recette originale · Guide alimentaire canadien
    </a>
  </p>;
  return <p className="source-link">Inspiration TheMealDB · <a target="_blank" rel="noreferrer"
    href={"https://www.themealdb.com/meal/" + source.id}>{source.title}</a></p>;
}

function WebNotice() {
  return <p className="web-notice">Recettes congelables du Guide alimentaire canadien, choisies selon tes exclusions. Les mots-clés favorisent certains plats sans garantir leur présence.</p>;
}

const localStores = [
  ["maxi-8939", "Maxi", "50, route du Président-Kennedy, local 190", "https://www.maxi.ca/fr/circulaire"],
  ["metro-190", "Metro Plus", "44, route du Président-Kennedy", "https://www.metro.ca/trouver-une-epicerie/190"],
  ["iga-veilleux", "IGA extra Veilleux & Filles", "53, route du Président-Kennedy", "https://commerce.iga.net/fr/circulaire"],
  ["superc-633", "Super C", "1400, boulevard Alphonse-Desjardins", "https://www.superc.ca/trouver-une-epicerie/633"],
  ["walmart-3148", "Walmart Supercentre", "1200, boulevard Alphonse-Desjardins", "https://www.walmart.ca/fr/store/3148-levis-qc"],
];

function useFlyers(api, profile, signature, active) {
  const [result, setResult] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const key = profile?.shopping?.store_ids?.length
    ? JSON.stringify([profile.shopping.store_ids, profile.disliked_foods, profile.avoid_spicy, signature]) : "";
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    api("/api/flyers" + (refresh ? "?refresh=true" : ""), { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then(data => { if (!controller.signal.aborted) setResult({ key, data: withDeals(data, active) }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, data: { error: true } }); });
    return () => controller.abort();
  }, [api, refresh, key, active]);
  return { data: result?.key === key ? result.data : null, reload() {
    setResult(null);
    setRefresh(value => value + 1);
  } };
}

function DealWatch({ data }) {
  if (!data?.rows) return null;
  const money = n => n.toFixed(2).replace(".", ",") + " $/kg";
  const alerts = data.rows.filter(row => row.exceptional);
  const best = data.rows.filter(row => row.comparison && !row.exceptional);
  function card(o) {
    return <div className="flyer-item" key={o.store_id + ":" + o.id}>
      <div>
        <strong>{o.name.toLocaleLowerCase("fr-CA")} · {o.store}</strong>
        <small>{o.price.toFixed(2).replace(".", ",")} ${o.unit} · {money(o.priceKg)} · jusqu’au {o.until}</small>
        {o.median ? <small>Médiane de {o.weeks} semaines chez {o.store} · {money(o.median)}</small> :
          <small>Historique · {o.weeks}/4 semaines antérieures</small>}
        {o.comparison && <small>{money(o.comparison.difference)} de moins que chez {o.comparison.store}</small>}
        {o.url && <OfferPreview offer={o}>Vérifier le format et les conditions</OfferPreview>}
      </div>
      {o.exceptional && <strong className="deal-saving">−{o.percent} %</strong>}
    </div>;
  }
  return <section className="deal-watch">
    <h3>Rabais exceptionnels</h3>
    {alerts.length ? alerts.map(card) : <p>{!data.rows.length ? "Aucun prix au poids comparable." :
      data.rows.some(o => o.median) ? "Aucun rabais exceptionnel confirmé cette semaine." :
        "Historique en construction. Les prix sont relevés à chaque lecture des circulaires."}</p>}
    {best.length > 0 && <><h4>Meilleurs prix observés entre tes épiceries</h4>{best.map(card)}</>}
    <details>
      <summary>Prix suivis ({data.rows.length}) et méthode</summary>
      <p>Un prix est exceptionnel à partir de 25 % sous la médiane des meilleurs prix hebdomadaires du même produit dans ce magasin. Il faut au moins 4 semaines observées sur les 12 précédentes. Seules les circulaires consultées avec un tarif à la livre, au kilo ou aux 100 g comptent.</p>
      <p>Les écarts entre magasins comparent uniquement les annonces disponibles. Vérifie la coupe et le format avant d’acheter en quantité.</p>
      {data.rows.map(card)}
    </details>
    {data.localOnly && <p role="status">{data.failed ? "Historique impossible à enregistrer sur cet appareil." :
      "Historique conservé dans ce navigateur pour ce profil. La synchronisation avec le PC est indisponible."}</p>}
  </section>;
}

function Flyers({ data, reload, plan }) {
  const offers = (data?.offers ?? []).map(offer => ({
    ...offer,
    meals: ["lunch", "dinner"].flatMap((key, i) =>
      plan?.[key]?.recipe.ingredients.some(item => offer.codes.includes(item.cnf_code)) ? [i + 1] : [])
  })).sort((a, b) => b.meals.length - a.meals.length);
  return <div className="flyers">
    <DealWatch data={data} />
    <div className="section-heading">
      <h3>Offres de la semaine</h3>
      <button type="button" disabled={!data} onClick={reload}>Actualiser</button>
    </div>
    <p>La prochaine recherche favorisera les ingrédients en circulaire, en respectant tes goûts et tes objectifs.</p>
    <div role="status">
      {!data && "Lecture des circulaires…"}
      {data?.error && "Lecture impossible. Réessaie plus tard."}
      {!!data?.unavailable?.length && <p>Lecture incomplète pour {data.unavailable.join(", ")}. La recherche reste disponible.</p>}
      {data && !data.error && !offers.length && "Aucune offre compatible repérée."}
    </div>
    {!!offers.length && <div className="weekly-offers">
      <strong>{offers.length} offres repérées · {offers.filter(o => o.meals.length).length} associées au plan par code CNF</strong>
      <p>Source Flipp · Vérifie la coupe, le format et les conditions dans l’annonce. Le prix affiché peut être à la livre ou pour plusieurs articles.</p>
      {offers.map(o => <div className="flyer-item" key={o.store + o.id}>
        <div><strong>{o.name.toLocaleLowerCase("fr-CA")}</strong>
          <small>{o.store} · jusqu’au {o.until}{o.meals.length ? " · Repas " + o.meals.join(" et ") : ""}</small>
        </div>
        <span>{o.price.toFixed(2).replace(".", ",")} $ {o.unit}</span>
        {o.url ? <OfferPreview offer={o}>
          <img src={o.url} loading="lazy" alt="" referrerPolicy="no-referrer"
            onError={event => { event.currentTarget.hidden = true; }} />
          <span>Voir la circulaire</span>
        </OfferPreview> : <small>Image indisponible</small>}
      </div>)}
    </div>}
  </div>;
}

function StoreSelection({ api, profile, setProfile, busy, setBusy, plan, flyers }) {
  const selected = profile?.shopping?.store_ids ?? [];
  const [status, setStatus] = useState("");
  async function toggle(id) {
    const next = selected.includes(id) ? selected.filter(key => key !== id) : [...selected, id];
    if (busy) return;
    setBusy(true);
    setStatus("Enregistrement…");
    try {
      const response = await api("/api/profile/stores", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ store_ids: next })
      });
      if (!response.ok) throw new Error();
      setProfile(await response.json());
      setStatus("Choix enregistrés dans ton profil.");
    } catch {
      setStatus("Enregistrement impossible. Tes choix précédents sont conservés.");
    } finally {
      setBusy(false);
    }
  }
  return <section className="section pending-card" id="magasins">
    <div className="section-heading">
      <div>
        <h2>Mes épiceries · Lévis (G6V)</h2>
        <p>Coche toutes les épiceries dont tu veux comparer les circulaires.</p>
      </div>
      <strong>{selected.length} {selected.length > 1 ? "sélectionnées" : "sélectionnée"}</strong>
    </div>
    <div className="store-grid">
      {localStores.map(([id, name, address, url]) => {
        const checked = selected.includes(id);
        return <div key={id} className="store-choice">
          <label>
            <input type="checkbox" checked={checked} onChange={() => toggle(id)}
              disabled={!profile || busy} />
            <span>{name}<small>{address}</small></span>
          </label>
          <a href={url} rel="noreferrer" target="_blank">
            {id === "maxi-8939" || id === "iga-veilleux" ? "Voir la circulaire" : "Voir la succursale"} ↗
          </a>
        </div>;
      })}
    </div>
    <small role="status">{status}</small>
    {!!selected.length && <Flyers key={selected.join(",")} {...flyers} plan={plan} />}
  </section>;
}

function Tastes({ api, profile, setProfile, busy, setBusy }) {
  const [input, setInput] = useState("");
  const [message, setMessage] = useState("");
  const foods = profile?.disliked_foods || [];
  async function save(next, adding, mild = profile.avoid_spicy ?? true) {
    setBusy(true);
    setMessage("Enregistrement…");
    try {
      const response = await api("/api/profile/disliked-foods", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disliked_foods: next, avoid_spicy: mild })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Vérifie la liste des aliments.");
      setProfile(data);
      if (adding) setInput("");
      setMessage("Préférences enregistrées pour tes prochaines recettes.");
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }
  const additions = input.split(",").map(food => food.trim()).filter(Boolean);
  return <section className="section pending-card" id="gouts">
    <h2>Mes goûts</h2>
    <label className="mild-choice">
      <input type="checkbox" checked={profile?.avoid_spicy ?? true} disabled={busy || !profile}
        onChange={event => save(foods, false, event.target.checked)} />
      Éviter les plats épicés ou piquants
    </label>
    <p>Filtre les piments forts, les sauces piquantes et les mélanges potentiellement forts comme le cari. Les herbes et les épices douces restent permises.</p>
    <p>Quels aliments veux-tu éviter ? Ajoute un ou plusieurs noms séparés par des virgules.</p>
    <form className="week-controls" onSubmit={event => {
      event.preventDefault();
      if (additions.length && !busy && profile) save([...foods, ...additions], true);
    }}>
      <label>Aliments que je n’aime pas
        <input value={input} disabled={busy || !profile} onChange={event => setInput(event.target.value)}
          placeholder="Ex. Champignons, olives noires" />
      </label>
      <button disabled={busy || !profile || !additions.length}>Ajouter</button>
    </form>
    <div className="dislikes">
      {foods.map(food => <button key={food} type="button" disabled={busy}
        aria-label={"Retirer " + food} onClick={() => save(foods.filter(item => item !== food), false)}>
        {food} ×
      </button>)}
    </div>
    <small role="status">{message}</small>
    <p>Ces préférences s’appliquent aux prochaines recherches. Elles ne garantissent pas l’absence d’allergènes.</p>
  </section>;
}

const macroFields = [
  ["calories", "Calories", "kcal"], ["protein_g", "Protéines", "g"],
  ["fat_g", "Lipides", "g"], ["carbs_g", "Glucides", "g"]
];

function MacroTargets({ api, profile, setProfile, plan, busy, setBusy }) {
  const goals = profile?.macro_targets;
  const budget = profile?.daily_budget;
  const [dailyMode, setDailyMode] = useState(null);
  const daily = dailyMode ?? Boolean(budget);
  const rows = [["daily", "Journée entière"], ["breakfast", "Déjeuner"], ["evening", "Soirée"]];
  const [message, setMessage] = useState("");
  const complete = plan && [plan.lunch, plan.dinner].every(meal =>
    meal.nutrition.is_complete && !meal.nutrition.unresolved_ingredients.length);
  const number = value => value.toLocaleString("fr-CA", { maximumFractionDigits: 2 });
  async function save(values) {
    setBusy(true);
    setMessage("");
    try {
      const response = await api(values && daily ? "/api/profile/daily-budget" : "/api/profile/macro-targets", {
        method: values ? "PUT" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: values ? JSON.stringify(values) : undefined
      });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Vérifie les quantités.");
      setProfile(data);
      setDailyMode(null);
      setMessage(values ? "Objectifs enregistrés. Clique sur « Trouver mes deux recettes » pour les appliquer." :
        "Objectifs retirés. Le plan actuel est conservé.");
    } catch (err) {
      setMessage("Enregistrement impossible. " + err.message);
    } finally {
      setBusy(false);
    }
  }
  return <section className="section pending-card" id="macros">
    <h2>Mes macros</h2>
    <div className="macro-mode">
      {[[false, "Deux repas"], [true, "Journée complète"]].map(([mode, text]) =>
        <button type="button" key={text} aria-pressed={daily === mode} disabled={busy}
          onClick={() => { setDailyMode(mode); setMessage(""); }}>{text}</button>)}
    </div>
    <p>{daily ? "Entre tes objectifs journaliers, puis les quantités à réserver pour le déjeuner et la soirée. Le reste servira pour les deux repas."
      : "Entre le total visé pour une portion de chaque recette."} La marge de ±10 % s’applique à chaque cible des deux repas.</p>
    {!daily && budget && <p>Enregistrer ici remplacera ton budget journalier par les objectifs des deux repas.</p>}
    <form key={JSON.stringify([daily, goals, budget])} onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const read = prefix => Object.fromEntries(macroFields.map(([key]) => [key, Number(data.get(prefix + key))]));
      save(daily ? Object.fromEntries(rows.map(([id]) => [id, read(id)])) : read(""));
    }}>
      {daily && rows.map(([id, title]) => <fieldset key={id} className="budget-line">
        <legend>{title}</legend>
        <div className="target-grid">
          {macroFields.map(([key, label, unit]) => <label key={key}>{label} ({unit})
            <input type="number" name={id + key} min={id === "daily" && key === "calories" ? 1 : 0}
              required step="0.01" disabled={busy || !profile} defaultValue={budget?.[id]?.[key] ?? (id === "daily" ? "" : 0)}
              onChange={() => setMessage("Modifications non enregistrées.")} />
          </label>)}
        </div>
      </fieldset>)}
      {daily && <h3>Objectifs enregistrés pour les deux repas</h3>}
      <div className="target-grid">
        {macroFields.map(([key, label, unit]) => {
          const goal = goals?.[key];
          const total = complete ? Math.round((plan.lunch.nutrition.per_serving[key] +
            plan.dinner.nutrition.per_serving[key]) * 100) / 100 : null;
          const ok = goal != null && total != null && Math.abs(total - goal) <= goal * .1 + 1e-9;
          return <label key={key}>{label} ({unit})
            {daily ? <strong>{goal != null ? number(goal) + " " + unit : "—"}</strong> :
              <input type="number" name={key} required min={key === "calories" ? 1 : 0} step="0.01"
                defaultValue={goal ?? ""} disabled={busy || !profile} onChange={() => setMessage("Modifications non enregistrées.")} />}
            {goal != null && <small>Plage enregistrée · {number(goal * .9)} à {number(goal * 1.1)} {unit}</small>}
            {total != null && <small className={goal == null ? "" : ok ? "within" : "outside"}>
              Plan actuel · {number(total)} {unit} {goal != null && (ok ? "✓" : "hors cible")}
            </small>}
            {daily && budget && total != null && <small>Après les deux repas · {number(budget.daily[key] - total)} {unit} disponibles</small>}
          </label>;
        })}
      </div>
      <div className="week-controls">
        <button disabled={busy || !profile}>Enregistrer mes objectifs</button>
        {goals && <button type="button" disabled={busy} onClick={() => save(null)}>Retirer les objectifs</button>}
      </div>
    </form>
    {goals && <p>Le calcul CNF compare les recettes du Guide avec différents accompagnements, dont des légumes à la place des féculents. Si aucune paire ne convient, ton plan reste intact.</p>}
    {plan && !complete && <p>Le plan actuel a des macros incomplètes. Son total ne peut pas être vérifié.</p>}
    <strong role="status">{message}</strong>
  </section>;
}

function WeeklyRecipes({ plan, busy, onRestore, generate }) {
  if (!plan) return null;
  return <div className="macro-grid">
    {["lunch", "dinner"].map(key => {
      const { recipe, nutrition } = plan[key];
      const values = nutrition.per_serving;
      const { fridge_days, freezer_months } = recipe.storage || {};
      const original = plan[key].source?.servings;
      const missing = nutrition.unresolved_ingredients.filter(item => item.quantity_g == null).length;
      return <article className="pending-card meal" key={key + recipe.name}>
        <strong>Repas {key === "lunch" ? "1" : "2"} · {recipe.servings} portions</strong>
        <h3>{recipe.name}</h3>
        <Source source={plan[key].source} />
        {recipe.description && <p>{recipe.description}</p>}
        <p className="meal-time">{[
          recipe.preparation_minutes != null && "Préparation " + recipe.preparation_minutes + " min",
          recipe.cooking_minutes != null && "Cuisson " + recipe.cooking_minutes + " min"
        ].filter(Boolean).join(" · ")}</p>
        {original && original !== 6 && <p>Quantités adaptées de {original} à 6 portions. Les étapes originales peuvent indiquer des quantités pour {original} portions.</p>}
        {missing > 0 && <p>{missing} ingrédients sans poids cru ou sec exploitable. Ils figurent dans l’épicerie et sont exclus des macros.</p>}
        {nutrition.calculated_ingredients.length > 0 ? <>
        <b>{nutrition.is_complete ? "Macros par portion" : "Macros incomplètes par portion"}</b>
        <p>{values.calories} kcal · Protéines {values.protein_g} g · Glucides {values.carbs_g} g · Lipides {values.fat_g} g</p>
        </> : <b>Macros indisponibles</b>}
        {nutrition.unresolved_ingredients.filter(item => item.quantity_g != null).map((item, index) => (
          <div className="excluded-food" key={index}>
            <small>{item.ignored ? "Ignoré" : "À valider"} · {item.name} ({item.quantity_g} g, {item.state === "dry" ? "sec" : "cru"})</small>
            {item.ignored && <button className="refresh-button" type="button" disabled={busy}
              onClick={() => onRestore(item)}>Remettre à valider</button>}
          </div>
        ))}
        <details>
          <summary>Ingrédients pour {recipe.servings} portions</summary>
          <ul>{recipe.ingredients.map((item, i) => (
            <li key={i}><b>{measure(item.amount ?? item.quantity_g, item.unit)}</b> · {displayName(item)}
              {item.notes && <small>{item.notes}</small>}
            </li>
          ))}</ul>
        </details>
        <details>
          <summary>Préparation en {recipe.instructions.length} étapes</summary>
          <ol>{recipe.instructions.map((step, i) => <li key={i}>{step}</li>)}</ol>
        </details>
        <details>
          <summary>Conservation et réchauffage</summary>
          <p>Répartis les portions dans des contenants propres et peu profonds. Réfrigère dès que la vapeur se dissipe, dans les deux heures suivant la cuisson.</p>
          {recipe.storage ? <p>{fridge_days ? "Au réfrigérateur à 4 °C ou moins, consomme les portions dans les " + fridge_days + " jours." : "Aucune conservation au réfrigérateur prévue."}
            {" "}{freezer_months ? "Congèle rapidement les portions suivantes. Durée proposée par la recette au congélateur · " + freezer_months + " mois." : "La recette ne prévoit pas de congélation. Vérifie la conservation avant de préparer toute la semaine."}</p> : <p>Congèle rapidement les portions destinées aux jours suivants. Consulte la fiche originale pour les consignes propres au plat.</p>}
          <p>Décongèle au réfrigérateur et réchauffe à cœur à 74 °C. Vérifie avec un thermomètre.</p>
          <a href="https://www.canada.ca/fr/sante-canada/services/conseils-generaux-salubrite/conseils-salubrite-restes-alimentaires.html" target="_blank" rel="noreferrer">Conseils de Santé Canada</a>
        </details>
        <button type="button" className="refresh-button" disabled={busy} onClick={() => generate(key)}>
          <RefreshCw size={16} /> Changer le repas {key === "lunch" ? "1" : "2"}
        </button>
      </article>;
    })}
  </div>;
}

function GroceryList({ stock, plan, signature, active, stores, data }) {
  const inventory = stock.data.items;
  const cartKey = "meal-prep-ai.groceries" + (active === "default" ? "" : "." + active);
  const rows = groceries(plan, inventory);
  const items = rows.filter(row => row.buy > 0);
  const covered = rows.filter(row => !row.buy);
  const [{ checked: marked, choices, amounts, storage = {} }, setCart] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(cartKey));
      if (saved?.signature === signature && Array.isArray(saved.checked))
        return { checked: saved.checked, amounts: saved.amounts, choices: saved.choices ?? {}, storage: saved.storage };
    } catch {
      // Stockage désactivé.
    }
    return { checked: [], choices: {} };
  });
  const checked = items.filter(item => marked.includes(item.id) &&
    (amounts ? amounts[item.id] === item.buy : !item.stock)).map(item => item.id);
  const groups = byStore(items, stores, data?.offers ?? [], choices);
  const loading = stores.length > 0 && !data;
  const [message, setMessage] = useState("");
  const remaining = items.filter(item => !checked.includes(item.id));

  function update(next, assignments = choices, destinations = storage, notice = "") {
    const cart = { checked: next, choices: assignments, storage: destinations,
      amounts: Object.fromEntries(items.map(item => [item.id, item.buy])) };
    setCart(cart);
    setMessage(notice);
    try {
      localStorage.setItem(cartKey, JSON.stringify({ signature, ...cart }));
    } catch {
      setMessage(notice + " Les coches ne seront pas conservées après le rechargement.");
    }
  }

  async function syncPurchases() {
    const added = purchases(items, checked, storage);
    if (!added.length || stock.busy) return;
    setMessage("");
    if (await stock.save([...inventory, ...added])) {
      update([], choices, {}, added.length === 1 ? "1 achat ajouté à l’inventaire." :
        added.length + " achats ajoutés à l’inventaire.");
    }
  }

  async function copyList() {
    const text = copyText(groups, checked);
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Articles restants copiés.");
    } catch {
      setMessage("Copie impossible. Vérifie les autorisations du navigateur.");
    }
  }

  return <div className="pending-card groceries">
    {!!covered.length && <p>Déjà en stock pour la semaine · {covered.map(displayName).join(", ")}</p>}
    <div className="cart-tools">
      <strong>{remaining.length ? remaining.length + " à acheter sur " + items.length : items.length ? "Tout est coché !" : "Aucun achat nécessaire"}</strong>
      <button type="button" className="refresh-button" disabled={loading || !items.length} onClick={() => {
        try {
          downloadGroceries(groups.flatMap(g => g.items.map(item => ({ ...item, store: g.name }))), checked);
          setMessage("PDF créé avec la liste complète et les cases cochées.");
        } catch {
          setMessage("Impossible de créer le PDF. Réessaie ou copie les achats restants.");
        }
      }}><Download size={15} /> Télécharger le PDF</button>
      <button type="button" className="refresh-button" disabled={loading || !remaining.length} onClick={copyList}>Copier les achats restants</button>
      <button type="button" className="refresh-button" disabled={stock.busy || !checked.length} onClick={() => update([])}>Tout décocher</button>
    </div>
    <div className="cart-tools purchase-tools">
      <button className="refresh-button" type="button" disabled={stock.busy || !checked.length} onClick={syncPurchases}>
        <Package size={16} /> Ajouter les achats cochés à l’inventaire ({checked.length})
      </button>
      <small>Seules les quantités cochées seront ajoutées, dans les emplacements choisis.</small>
    </div>
    {stock.error && <p role="alert">{stock.error}</p>}
    <div role="status">{message}</div>
    {loading && <p role="status">Répartition selon les circulaires…</p>}
    {data && stores.length > 1 && <p>Priorité aux offres au poids avec le prix par gramme le plus bas. Sans offre, priorité à {stores[0][1]}. Tu peux déplacer chaque article.</p>}
    {(data?.error || !!data?.unavailable?.length) && <p>Circulaires incomplètes. Vérifie les prix en magasin.</p>}
    {!loading && groups.map(group => <div key={group.name}>
      {group.name && <h3 className="cart-store">{group.name} · {group.items.filter(i => !checked.includes(i.id)).length} à acheter sur {group.items.length}</h3>}
      <div className="cart-items">
      {group.items.map(item => {
        const done = checked.includes(item.id);
        return <div key={item.id}><label>
          <input type="checkbox" disabled={stock.busy} checked={done} onChange={() =>
            update(done ? checked.filter(id => id !== item.id) : [...checked, item.id])} />
          <span>{displayName(item)}
            <small>{[item.lunch && "Repas 1 · " + measure(item.lunch, item.unit), item.dinner && "Repas 2 · " + measure(item.dinner, item.unit)].filter(Boolean).join(" / ")}</small>
            {!!item.stock && <small>En stock · {measure(item.stock, item.unit)}</small>}
          </span>
          <b>{measure(item.buy, item.unit)}</b>
        </label>
        <div className="cart-choice">
          {item.note && <span>{item.note}</span>}
          {item.offer?.url && <OfferPreview offer={item.offer}>Voir l’annonce · {item.offer.store}</OfferPreview>}
          {item.alternatives?.map(offer => <OfferPreview key={offer.store_id + ":" + offer.id} offer={offer}>
            Voir l’annonce · {offer.store} · {offer.price.toFixed(2).replace(".", ",")} ${offer.unit}
          </OfferPreview>)}
          {done && <select disabled={stock.busy} aria-label={"Rangement pour " + displayName(item)}
            value={purchaseLocation(item, storage)}
            onChange={event => update(checked, choices, { ...storage, [item.id]: event.target.value })}>
            {locations.map(location => <option key={location}>{location}</option>)}
          </select>}
          {stores.length > 1 && <select disabled={stock.busy} aria-label={"Épicerie pour " + displayName(item)}
            value={item.manual ?? ""} onChange={event => update(checked, { ...choices, [item.id]: event.target.value })}>
            <option value="">Auto · {stores.find(([id]) => id === item.auto)[1]}</option>
            {stores.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>}
        </div></div>;
      })}
      </div>
    </div>)}
  </div>;
}

async function requestGeneration(api, url, payload, onProgress) {
  const id = crypto.randomUUID?.();
  const controller = new AbortController();
  let timer;
  async function poll() {
    try {
      const response = await api("/api/generation-progress/" + id, {
        signal: controller.signal, cache: "no-store"
      });
      if (response.ok) {
        const { message } = await response.json();
        if (!controller.signal.aborted && message) onProgress(message);
      }
    } catch {
      // Une interruption du suivi ne doit pas interrompre la génération.
    }
    if (!controller.signal.aborted) timer = setTimeout(poll, 1200);
  }
  if (id) timer = setTimeout(poll, 500);
  try {
    const response = await api(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, generation_id: id })
    });
    const data = await response.json();
    if (response.status === 404 && url === "/api/meal-plan/choices")
      throw new Error("Le serveur doit être redémarré pour activer les nouveaux duos. Ton plan reste inchangé.");
    if (!response.ok) throw new Error(data.detail || "Impossible de générer la recette.");
    return data;
  } finally {
    controller.abort();
    clearTimeout(timer);
  }
}

const profileKey = "meal-prep-ai.activeProfile";

function App() {
  const [profiles, setProfiles] = useState([]);
  const [active, setActive] = useState("");
  const [error, setError] = useState(false);

  function select(id) {
    setActive(id);
    try {
      localStorage.setItem(profileKey, id);
    } catch {
      // Le profil reste actif dans cet onglet si le stockage est désactivé.
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/profiles", { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const list = await response.json();
      if (controller.signal.aborted) return;
      let saved;
      try { saved = localStorage.getItem(profileKey); } catch { saved = null; }
      setProfiles(list);
      setActive(list.some(item => item.id === saved) ? saved : list[0]?.id || "default");
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);

  if (error) return <p role="alert">Profils indisponibles. <button onClick={() => window.location.reload()}>Réessayer</button></p>;
  if (!active) return <p role="status">Chargement des profils…</p>;
  return <Dashboard key={active} active={active} profiles={profiles} select={select} setProfiles={setProfiles} />;
}

function ShoppingEstimate({ summary }) {
  const money = value => value.toLocaleString("fr-CA", { style: "currency", currency: "CAD" });
  const { used, deals, missing, priced, cost } = summary;
  return <div className="shopping-estimate">
    <strong>{missing ? missing + " article" + (missing > 1 ? "s" : "") + " à acheter" : "Tout est en stock"}</strong>
    {used.length > 0 && <small>Réserves utilisées en tout ou en partie · {used.join(", ")}</small>}
    {deals.length > 0 && <small>En circulaire · {deals.join(", ")}</small>}
    {missing > 0 && (cost === null ? <small>Prix au poids indisponibles</small> :
      <details>
        <summary>{priced.length < missing ? "Sous-total partiel" : "Coût estimé"} · {money(cost)} pour {priced.length} sur {missing}</summary>
        {priced.map((row, i) => <small key={i}>{row.name} · {measure(row.grams)} · {row.store} · {money(row.cost)}</small>)}
        <small>Calcul au poids manquant, sans arrondi au format du paquet.</small>
      </details>)}
  </div>;
}

function MealChoices({ choices, choose, disabled }) {
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(6);
  const names = [...new Set(choices.flatMap(pair => pair.titles))].sort((a,b) => a.localeCompare(b, "fr"));
  const visible = choices.filter(pair => !filter || pair.titles.includes(filter));
  return <div className="pending-card meal-choices">
    <h3>{names.length} recettes · {visible.length} duo{visible.length > 1 ? "s" : ""}</h3>
    <label>Inclure une recette
      <select value={filter} onChange={event => { setFilter(event.target.value); setLimit(6); }}>
        <option value="">Toutes les recettes</option>
        {names.map(name => <option key={name}>{name}</option>)}
      </select>
    </label>
    <p>Valeurs pour une portion de chaque plat. Comparer ne change pas ta semaine.</p>
    {choices[0]?.shopping && <p>Les mots-clés passent en premier. Pour varier ta semaine, les nouveaux duos sont classés selon tes réserves, le nombre d’achats et les rabais.</p>}
    {visible.slice(0, limit).map(({ titles, totals, shopping }) =>
      <div className="flyer-item" key={titles.join("|")}>
        <div>{titles.map(name => <strong key={name}>{name}</strong>)}
          <small>{Math.round(totals.calories)} kcal · Protéines {measure(totals.protein_g)} · Glucides {measure(totals.carbs_g)} · Lipides {measure(totals.fat_g)}</small>
          {shopping && <ShoppingEstimate summary={shopping} />}
        </div>
        <button className="refresh-button" disabled={disabled} onClick={() => choose(titles)}>Choisir ce duo</button>
      </div>)}
    {visible.length > limit && <button className="refresh-button" onClick={() => setLimit(limit + 6)}>Voir plus de duos</button>}
  </div>;
}

function Dashboard({ active, profiles, select, setProfiles }) {
  const api = useMemo(() => (url, options = {}) => fetch(url, {
    ...options, headers: { ...options.headers, "X-Profile-Id": active }
  }), [active]);

  const stock = useInventory(api);

  function savedProfile(data, creating) {
    if (creating) {
      setProfiles(items => [...items, data]);
      select(data.id);
      window.scrollTo(0, 0);
    } else {
      setProfile(data);
      setProfiles(items => items.map(item => item.id === active ? { ...item, name: data.name } : item));
    }
  }

  const [profile, setProfile] = useState(null);
  const [prompt, setPrompt] = useState(
    "Poulet"
  );
  const [recipe, setRecipe] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [pendingIngredients, setPendingIngredients] = useState([]);
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [preferences, setPreferences] = useState("");
  const [singleSource, setSingleSource] = useState(null);
  const [generation, setGeneration] = useState("");
  const [singleProgress, setSingleProgress] = useState("");
  const [planError, setPlanError] = useState("");

  const [duos, setDuos] = useState(null);
  const choiceKey = JSON.stringify([profile, preferences, stock.data?.revision, plan?.lunch?.source, plan?.dinner?.source]);

  async function generateWeek(slot = null, preview = false, titles = null) {
    const target = slot === "lunch" ? "le repas 1" : slot === "dinner" ? "le repas 2" : "les deux recettes";
    if (!preview && plan && !window.confirm("Remplacer " + target + " du plan actuel ? Le changement sera enregistré automatiquement.")) return;
    setBusy(true);
    setGeneration("Préparation du plan en cours… Cela peut prendre quelques minutes.");
    setPlanError("");
    setNotice("");
    setProblem("");
    try {
      const url = preview ? "/api/meal-plan/choices" : "/api/meal-plan";
      const data = await requestGeneration(api, url, { preferences, replace_meal: slot, titles }, setGeneration);
      if (preview) {
        setDuos({ key: choiceKey, choices: data.choices });
        setGeneration("");
        return;
      }
      setDuos(null);
      setPlan(data);
      setPendingIngredients(data.pending_ingredients);
      setGeneration("Plan enregistré. La liste d’épicerie est à jour.");
    } catch (err) {
      setGeneration("");
      setPlanError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const loadPendingIngredients = useMemo(() => function loadWeekly(signal) {
    return Promise.all([
      api("/api/pending-ingredients", { signal }), api("/api/meal-plan", { signal })
    ]).then(async ([pending, weekly]) => {
      if (!pending.ok || (!weekly.ok && weekly.status !== 404)) throw new Error();
      const ingredients = await pending.json();
      const currentPlan = weekly.ok ? await weekly.json() : null;
      if (signal?.aborted) return;
      setPendingIngredients(ingredients);
      setPlan(currentPlan);
    }).catch(() => {
      if (!signal?.aborted) setProblem("Impossible de charger le plan ou les ingrédients. Clique sur Actualiser.");
    }).finally(() => {
      if (!signal?.aborted) setBusy(false);
    });
  }, [api]);

  useEffect(() => {
    api("/api/profile")
      .then((res) => {
        if (!res.ok) throw new Error("Profil indisponible");
        return res.json();
      })
      .then(setProfile)
      .catch(() => setError("Impossible de charger ton profil."));

    const controller = new AbortController();
    loadPendingIngredients(controller.signal);
    return () => controller.abort();
  }, [api, loadPendingIngredients]);

  async function generateRecipe() {
    setLoading(true);
    setSingleProgress("Recherche d’une recette Web…");
    setError("");

    try {
      const data = await requestGeneration(api, "/api/generate", { prompt }, setSingleProgress);
      setRecipe(data.recipe_data);
      setSingleSource(data.source);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function validateIngredient(ingredient, code, ignored) {
    const toggle = typeof ignored === "boolean";
    const name = ingredient.ingredient_name ?? ingredient.name;
    setBusy(true);
    setProblem("");
    setNotice(toggle ? "Enregistrement…" : "Enregistrement et recalcul en cours…");
    try {
      const response = await api(toggle ? "/api/meal-plan/ignore-ingredient" : "/api/validate-ingredient", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ingredient_name: name,
          state: ingredient.state,
          ...(toggle ? { ignored } : { food_code: code })
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Échec de la validation.");
      setPendingIngredients(data.remaining_pending);
      setPlan(data.plan);
      if (toggle) {
        setNotice(name + (ignored ? " · Ignoré pour ce plan. Les macros restent partielles." : " · De nouveau à valider."));
        return;
      }
      setNotice(code ? ingredient.ingredient_name + " · CNF " + code + " enregistré." :
        "Aliment ajouté sans code CNF. Les macros restent incomplètes.");
    } catch (err) {
      setNotice("");
      setProblem(err.message);
    } finally {
      setBusy(false);
    }
  }

  const signature = plan && JSON.stringify([plan.lunch.recipe, plan.dinner.recipe]);
  const flyers = useFlyers(api, profile, signature, active);
  const stores = (profile?.shopping?.store_ids ?? []).map(id => localStores.find(s => s[0] === id)).filter(Boolean);
  const sections = [
    { icon: Target, title: "Mes macros", description: "Objectifs pour les deux repas", tag: "Ouvrir", href: "#macros" },
    { icon: Tags, title: "Mes épiceries", description: "Choisir mes magasins à Lévis", tag: "Ouvrir", href: "#magasins" },
    { icon: ShoppingCart, title: "Liste d’épicerie", description: "Cocher mes achats", tag: "Ouvrir", href: "#epicerie" },
    { icon: CalendarDays, title: "Ma semaine", description: "Voir mes deux recettes", tag: "Ouvrir", href: "#semaine" },
    { icon: Package, title: "Inventaire", description: "Gère tes aliments", tag: stock.data?.items.length || "Ouvrir", href: "#inventaire" },
    { icon: Brain, title: "Mes goûts", description: "Gérer les aliments à éviter", tag: "Ouvrir", href: "#gouts" },
    { icon: CheckCircle2, title: "Ingrédients à valider", description: "Vérifier les correspondances CNF", tag: pendingIngredients.length || "Ouvrir", href: "#validation" },
    { icon: Sparkles, title: "Trouver une recette", description: "Explorer une idée de repas", tag: "Ouvrir", href: "#recette" },
  ];
  const defaults = [{ icon: ChefHat, title: "Tableau de bord", href: "#accueil" }, ...sections];
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  function toggleTheme() {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    setDark(!dark);
    try {
      localStorage.setItem("meal-prep-ai.theme", theme);
    } catch {
      // Le thème reste actif jusqu'au rechargement.
    }
  }
  const menuKey = "meal-prep-ai.menu." + active;
  const [editing, setEditing] = useState(false);
  const [menuError, setMenuError] = useState(false);
  const [order, setOrder] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(menuKey));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const position = item => order.includes(item.href) ? order.indexOf(item.href) : order.length;
  const menu = [...defaults].sort((a, b) => position(a) - position(b));
  function saveOrder(next) {
    setOrder(next);
    try {
      localStorage.setItem(menuKey, JSON.stringify(next));
      setMenuError(false);
    } catch {
      setMenuError(true);
    }
  }
  function moveItem(index, direction) {
    const next = menu.map(item => item.href);
    const [moved] = next.splice(index, 1);
    next.splice(index + direction, 0, moved);
    saveOrder(next);
  }
  const [hash, setHash] = useState(() => window.location.hash);
  const tab = menu.find(item => item.href === hash) ?? defaults[0];
  useEffect(() => {
    function navigate() {
      setHash(window.location.hash);
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon"><ChefHat size={25} /></div>
          <div>
            <strong>MEAL PREP AI</strong>
            <span>Ton assistant culinaire</span>
          </div>
        </div>

        <div className="menu-tools">
          <button type="button" className="theme-toggle" onClick={toggleTheme}
            title={dark ? "Passer au mode clair" : "Passer au mode sombre"}
            aria-label={dark ? "Passer au mode clair" : "Passer au mode sombre"}>
            {dark ? <Sun size={16} /> : <Moon size={16} />}
            <span>{dark ? "Mode clair" : "Mode sombre"}</span>
          </button>
          <button type="button" aria-expanded={editing} onClick={() => setEditing(!editing)}>
            {editing ? "Terminé" : "Réordonner"}
          </button>
        </div>
        {menuError && <small role="alert">L’ordre sera perdu au rechargement.</small>}
        {editing ? <div className="menu-editor">
          {menu.map(({ title, href }, index) => <div key={href}>
            <span>{title}</span>
            <button type="button" aria-label={"Monter " + title} disabled={!index}
              onClick={() => moveItem(index, -1)}><ArrowUp size={17} /></button>
            <button type="button" aria-label={"Descendre " + title} disabled={index === menu.length - 1}
              onClick={() => moveItem(index, 1)}><ArrowDown size={17} /></button>
          </div>)}
          <button type="button" onClick={() => saveOrder([])}>Rétablir l’ordre initial</button>
        </div> : <>
        <nav aria-label="Menu principal">
          {menu.map(({ icon: Icon, title, href }) => (
            <a className={"nav-item" + (tab.href === href ? " active" : "")} key={title} href={href}
              aria-current={tab.href === href ? "page" : undefined}>
              <Icon size={19} /> {title}
              {href === "#validation" && pendingIngredients.length > 0 && <b>{pendingIngredients.length}</b>}
            </a>
          ))}
        </nav>
        <select className="mobile-menu" aria-label="Menu principal" value={tab.href}
          onChange={event => { window.location.hash = event.target.value; }}>
          {menu.map(({ href, title }) => <option key={href} value={href}>{title}</option>)}
        </select>
        </>}

        <div className="sidebar-bottom">
          <div className="ai-status">
            <span className="status-dot" />
            <div>
              <strong>Recettes Web</strong>
              <small>Guide alimentaire canadien</small>
            </div>
          </div>
        </div>
      </aside>

      <main className="main">
        <ProfileMenu active={active} profiles={profiles} profile={profile} api={api}
          select={select} onSave={savedProfile} busy={busy || loading} />

        <div hidden={tab.href !== "#accueil"}>
        <section className="welcome">
          <div>
            <div className="eyebrow">
              <Sparkles size={15} /> TON ASSISTANT PERSONNEL
            </div>
            <h1>Salut{profile?.name ? " " + profile.name : ""} ! Prêt à bien manger ?</h1>
            <p>Organise tes repas, économise sur l'épicerie et atteins tes objectifs.</p>
          </div>
          <div className="welcome-icon"><ChefHat size={55} /></div>
        </section>

        <section className="stats">
          <div className="stat-card">
            <div className="stat-icon purple"><Target /></div>
            <span>Poids actuel</span>
            <strong>{profile?.current_weight_lbs ? `${profile.current_weight_lbs} lb` : "À préciser"}</strong>
            <small>Objectif : {profile?.target_weight_lbs ? `${profile.target_weight_lbs} lb` : "à préciser"}</small>
          </div>

          <div className="stat-card">
            <div className="stat-icon orange"><Flame /></div>
            <span>Objectif principal</span>
            <strong><GoalLabel value={profile?.goal} /></strong>
            <small>{profile?.workouts_per_week != null ? profile.workouts_per_week + " entraînements par semaine" : "Modifiable dans Mon profil"}</small>
          </div>

          <div className="stat-card">
            <div className="stat-icon green"><Utensils /></div>
            <span>Repas à préparer</span>
            <strong>12</strong>
            <small>2 recettes de 6 portions</small>
          </div>
        </section>

        </div>
        <div hidden={tab.href !== "#macros"}>
          <MacroTargets api={api} plan={plan} profile={profile} setProfile={setProfile} busy={busy || loading} setBusy={setBusy} />
        </div>
        <section className="section" id="semaine" hidden={tab.href !== "#semaine"}>
          <div className="section-heading">
            <div>
              <h2>Ma semaine</h2>
              <p>Deux plats différents, six portions chacun. Mange-les dans l’ordre que tu veux.</p>
            </div>
          </div>
          <div className="week-controls">
            <label>Mots-clés de la semaine (facultatif)
              <input value={preferences} disabled={busy} placeholder="Ex. Poulet, lentilles"
                onChange={event => setPreferences(event.target.value)} />
            </label>
            <button disabled={busy || loading} type="button" onClick={() => generateWeek()}>
              <Sparkles size={17} /> Trouver mes deux recettes
            </button>
            {profile?.macro_targets && <button disabled={busy || loading} type="button" onClick={() => generateWeek(null, true)}>
              Comparer les duos
            </button>}
          </div>
          {profile?.macro_targets ? <p className="web-notice">Objectifs actifs · ±10 % par valeur sur les deux repas combinés.</p> : <WebNotice />}
          <a className="source-link" href="#gouts">Mes goûts · {profile?.disliked_foods?.length ?? 0} exclusions{profile?.avoid_spicy !== false && " · Sans piquant"}</a>
          <p role="status">{generation}</p>
          {planError && <p role="alert" className="validation-error">{planError}</p>}
          {duos?.key === choiceKey && <MealChoices choices={duos.choices} disabled={busy || loading}
            choose={titles => generateWeek(null, false, titles)} />}
          <WeeklyRecipes plan={plan} busy={busy || loading} generate={generateWeek}
            onRestore={item => validateIngredient(item, null, false)} />
          {pendingIngredients.length > 0 && <a className="source-link" href="#validation">Ingrédients à valider ({pendingIngredients.length})</a>}
          {plan && <a className="source-link" href="#epicerie">Voir ma liste d’épicerie →</a>}
        </section>
        <div hidden={tab.href !== "#gouts"}>
          <Tastes api={api} profile={profile} setProfile={setProfile} busy={busy || loading} setBusy={setBusy} />
        </div>
        <div hidden={tab.href !== "#magasins"}>
          <StoreSelection api={api} profile={profile} setProfile={setProfile} busy={busy || loading} setBusy={setBusy} plan={plan} flyers={flyers} />
        </div>
        <section className="section" id="epicerie" hidden={tab.href !== "#epicerie"}>
          <div className="section-heading">
            <div>
              <h2>Liste d’épicerie</h2>
              <p>{plan ? "Quantités restantes après déduction du stock pour les 12 portions, y compris les ingrédients exclus des macros. Les coches restent dans ce navigateur." : "Choisis ta semaine pour obtenir ta liste."}</p>
            </div>
          </div>
          {plan && !stock.data && <p role="status">{stock.error || "Chargement de l’inventaire…"}</p>}
          {plan && stock.data && <GroceryList stock={stock} active={active} key={signature} signature={signature} plan={plan} stores={stores} data={flyers.data} />}
        </section>
        <section className="section pending-card" hidden={tab.href !== "#inventaire"}>
          <h2>Inventaire</h2>
          <Inventory stock={stock} plan={plan} active={tab.href === "#inventaire"} />
          <a className="source-link" href="#epicerie">Voir ma liste d’épicerie →</a>
        </section>
        <section className="section" hidden={tab.href !== "#accueil"}>
          <div className="section-heading">
            <div>
              <h2>Ton espace de travail</h2>
              <p>Tous tes outils au même endroit.</p>
            </div>
          </div>

          <div className="feature-grid">
            {sections.map(({ icon: Icon, title, description, tag, href }) => (
              <a className="feature-card" key={title} href={href}>
                <div className="feature-icon"><Icon size={22} /></div>
                <span className="coming-soon">{tag}</span>
                <h3>{title}</h3>
                <p>{description}</p>
              </a>
            ))}
          </div>
        </section>

        <section className="section" hidden={tab.href !== "#validation"}>
          <div className="section-heading">
            <div>
              <div className="eyebrow">
                <Brain size={15} /> BASE DE DONNÉES NUTRITIONNELLE
              </div>
              <h2>Ingrédients à valider</h2>
              <p>Confirme les aliments pour améliorer les calculs nutritionnels futurs.</p>
            </div>

            <button
              className="refresh-button"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                setProblem("");
                setNotice("");
                loadPendingIngredients();
              }}
              type="button"
            >
              <RefreshCw size={16} /> Actualiser
            </button>
          </div>

          <div role="status">{notice && <p className="validation-success">{notice}</p>}</div>
          {problem && <p role="alert" className="validation-error">{problem}</p>}
          {pendingIngredients.length === 0 ? (busy || problem ? null :
            <div className="empty-state">
              <CheckCircle2 size={30} />
              <h3>Validation terminée pour ce plan</h3>
              <p>Aucun ingrédient en attente de validation.</p>
            </div>
          ) : (
            <div className="pending-list">
              {pendingIngredients.map((ingredient) => {
                const name = ingredient.ingredient_name;
                return (
                  <div className="pending-card" key={`${name}-${ingredient.state}`}>
                    <div className="pending-card-header">
                      <div>
                        <h3>{name}</h3>
                        <span className="ingredient-state">
                          État : {ingredient.state === "dry" ? "Sec" : "Cru"}
                        </span>
                      </div>
                      <span className="pending-badge">
                        <AlertCircle size={14} /> À valider
                      </span>
                    </div>

                    <p className="pending-reason">{ingredient.reason}</p>
                    {plan && <div className="ignore-action">
                      <button type="button" className="refresh-button" disabled={busy}
                        onClick={() => validateIngredient(ingredient, null, true)}>
                        Ignorer pour ce plan
                      </button>
                      <small>Garder dans les recettes sans compter ses macros. Tu peux annuler ce choix dans le résumé.</small>
                    </div>}

                    <FoodSearch ingredient={ingredient} disabled={busy} onValidate={validateIngredient} />
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="section generator" hidden={tab.href !== "#recette"}>
          <div className="section-heading">
            <div>
              <div className="eyebrow">
                <Sparkles size={15} /> GUIDE ALIMENTAIRE CANADIEN
              </div>
              <h2>Trouver une recette</h2>
              <p>Consulte une idée de repas sans changer ta semaine.</p>
            </div>
          </div>

          <WebNotice />
          <label htmlFor="recipe-prompt">
            Qu'est-ce qu'on cuisine aujourd'hui ?
          </label>

          <textarea
            id="recipe-prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ex. Un repas avec du poulet, du riz et des légumes..."
          />

          <button
            onClick={generateRecipe}
            disabled={busy || loading || !prompt.trim()}
            type="button"
          >
            {loading
              ? <LoaderCircle className="spin" size={18} />
              : <Sparkles size={18} />}
            {loading ? "Recherche…" : "Trouver une recette"}
          </button>

          {loading && <p role="status">{singleProgress}</p>}
          {error && <div className="error-message">{error}</div>}

          {recipe && (
            <div className="recipe-result">
              <h3><ChefHat size={21} /> {recipe.name}</h3>
              <Source source={singleSource} />
              <p>Quantités pour six portions · Étapes originales pour {singleSource.servings} portions</p>
              <ul>{recipe.ingredients.map((item, i) => <li key={i}>{measure(item.amount, item.unit)} · {item.name}</li>)}</ul>
              <ol>{recipe.instructions.map((step, i) => <li key={i}>{step}</li>)}</ol>
            </div>
          )}
        </section>

        <footer>
          Meal Prep AI · Cuisine maison.
        </footer>
      </main>
    </div>
  );
}

export default App;
