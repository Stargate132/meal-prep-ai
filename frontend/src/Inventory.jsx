import { useState } from "react";
import Scanner from "./Scanner";
import { groceries, measure, displayName, locations } from "./groceries";

const empty = { name: "", amount: "", unit: "g", state: null, location: locations[0] };

export default function Inventory({ stock, plan, active }) {
  const [draft, setDraft] = useState(empty);
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState("");
  const [scanKey, setScanKey] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [previous, setPrevious] = useState("");
  if (!stock.data) return <p role="status">{stock.error || "Chargement…"}</p>;
  const { items } = stock.data;
  const week = plan ? groceries(plan) : [];
  const visible = items.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase()));

  function reset() {
    setScanKey(value => value + 1);
    setEditing(null);
    setDraft(empty);
  }
  async function submit(event) {
    event.preventDefault();
    const item = { ...draft, name: draft.name.trim(), amount: Number(draft.amount) };
    const next = [...items];
    next[editing ?? items.length] = item;
    if (await stock.save(next)) {
      reset();
      setQuery("");
    }
  }
  function field(key) {
    return { value: draft[key] ?? "", onChange: e => setDraft({ ...draft,
      [key]: key === "state" && !e.target.value ? null : e.target.value }) };
  }
  return <div className="stock">
    <p>La liste d’épicerie déduit les réserves de même nom, unité et état. Tu peux y ajouter tes achats cochés à l’inventaire. Ajuste tes quantités après la cuisine.</p>
    {editing === null && <Scanner key={scanKey} active={active} previous={previous} setPrevious={setPrevious} disabled={stock.busy} onStart={() => {
      if ((draft.name || draft.amount) && !window.confirm("Remplacer le formulaire en cours par une nouvelle recherche ?")) return false;
      setDraft({ ...empty, location: draft.location });
      setScanning(true);
      return true;
    }} onFinish={() => setScanning(false)} onChoose={product => {
      setDraft({ ...empty, ...product, location: draft.location });
    }} />}
    <form onSubmit={submit}>
      <fieldset disabled={stock.busy || scanning}>
        <legend>{editing === null ? "Ajouter une réserve" : "Modifier la réserve"}</legend>
        {!!week.length && <label>Ingrédient de la semaine
          <select value="" onChange={event => {
            const { name, state, unit } = week[event.target.value];
            setDraft({ ...draft, name, unit, state: state ?? null });
          }}>
            <option value="" disabled>Préremplir depuis le plan…</option>
            {week.map((row, index) => <option key={row.id} value={index}>{displayName(row)} · {measure(row.lunch + row.dinner, row.unit)}</option>)}
          </select>
        </label>}
        <div className="stock-fields">
          <label>Aliment<input id="stock-name" required maxLength={250} placeholder="Ex. Riz" {...field("name")} /></label>
          <label>Quantité disponible<input type="number" required min="0.0001" step="0.0001" {...field("amount")} /></label>
          <label>Unité<select {...field("unit")}><option>g</option><option>ml</option><option value="">Unité(s)</option></select></label>
          <label>État<select {...field("state")}><option value="">Non précisé</option><option value="raw">Cru</option><option value="dry">Sec</option></select></label>
          <label>Emplacement<select {...field("location")}>{locations.map(loc => <option key={loc}>{loc}</option>)}</select></label>
        </div>
        <div className="week-controls">
          <button disabled={!draft.name.trim() || stock.busy}>{stock.busy ? "Enregistrement…" : editing === null ? "Ajouter" : "Enregistrer"}</button>
          {editing !== null && <button type="button" onClick={reset}>Annuler</button>}
        </div>
      </fieldset>
    </form>
    {stock.error && <p role="alert">{stock.error}</p>}
    {!!items.length && <input type="search" aria-label="Filtrer les réserves" placeholder="Filtrer les réserves…" value={query} onChange={e => setQuery(e.target.value)} />}
    {!visible.length && <p>{items.length ? "Aucun résultat." : "Ton inventaire est vide."}</p>}
    {locations.map(loc => {
      const group = visible.filter(item => item.location === loc);
      return group.length > 0 && <div key={loc}>
        <h3 className="cart-store">{loc} · {group.length}</h3>
        {group.map(item => <div className="flyer-item" key={items.indexOf(item)}>
          <strong>{displayName(item)} · {measure(item.amount, item.unit || "unité(s)")}</strong>
          <div className="cart-tools">
            <button className="refresh-button" disabled={stock.busy || scanning || editing !== null} onClick={() => {
              setEditing(items.indexOf(item));
              setDraft(item);
              document.getElementById("stock-name").focus();
            }}>Modifier</button>
            <button className="refresh-button" disabled={stock.busy || editing !== null} onClick={() => {
              if (window.confirm("Retirer cette réserve de " + item.name + " ?"))
                stock.save(items.filter(other => other !== item));
            }}>Retirer</button>
          </div>
        </div>)}
      </div>;
    })}
  </div>;
}
