import { useRef, useState } from "react";
import { UserRound, UserRoundPlus, X } from "lucide-react";

const goals = {
  fat_loss_and_muscle_growth: "Perte de gras et muscle",
  muscle_growth: "Prise de muscle",
  fat_loss: "Perte de gras",
  maintenance: "Maintien du poids"
};

export function GoalLabel({ value }) {
  return goals[value] || "À préciser";
}

const choices = {
  sex: ["Sexe", { female: "Femme", male: "Homme", other: "Autre" }],
  goal: ["Objectif principal", goals],
  work_activity: ["Activité au travail", {
    sedentary: "Surtout assis", light: "Debout ou en marche", active: "Actif", physical: "Travail physique intense"
  }],
  meal_prep_day: ["Jour de préparation", {
    monday: "Lundi", tuesday: "Mardi", wednesday: "Mercredi", thursday: "Jeudi",
    friday: "Vendredi", saturday: "Samedi", sunday: "Dimanche"
  }]
};

const numbers = [
  ["age", "Âge (ans)", 1, 1], ["height_cm", "Taille (cm)", 0.1, 0.1],
  ["current_weight_lbs", "Poids actuel (lb)", 0.1, 0.1], ["target_weight_lbs", "Poids visé (lb)", 0.1, 0.1],
  ["workouts_per_week", "Entraînements par semaine", 0, 1], ["prep_time_minutes", "Temps de préparation disponible (min)", 1, 1]
];

export function ProfileMenu({ profiles, active, select, profile, onSave, busy, api }) {
  const dialog = useRef(null);
  const [creating, setCreating] = useState(false);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const current = creating ? {} : profile || {};
  const name = profiles.find(item => item.id === active)?.name;

  function open(create) {
    setCreating(create);
    setRevision(value => value + 1);
    setError("");
    dialog.current.showModal();
  }

  async function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    for (const [key] of numbers) fields[key] = fields[key] === "" ? null : Number(fields[key]);
    for (const key of Object.keys(choices)) fields[key] ||= null;
    setSaving(true);
    setError("");
    try {
      const response = await api(creating ? "/api/profiles" : "/api/profile", {
        method: creating ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.detail === "string" ? result.detail : "Vérifie les champs du profil.");
      dialog.current.close();
      onSave(result, creating);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <header className="topbar profile-bar">
      <select aria-label="Profil actif" value={active} disabled={busy || saving}
        onChange={event => select(event.target.value)}>
        {profiles.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <button className="refresh-button" disabled={busy || !profile} onClick={() => open(false)}>
        <UserRound size={16} /> Mon profil
      </button>
      <button className="refresh-button" disabled={busy} onClick={() => open(true)}>
        <UserRoundPlus size={16} /> Nouveau profil
      </button>
    </header>
    <dialog className="profile-editor" ref={dialog} aria-labelledby="profile-title"
      onCancel={event => { if (saving) event.preventDefault(); }}>
      <form key={revision} onSubmit={submit}>
        <div className="section-heading">
          <h2 id="profile-title">{creating ? "Créer un profil" : "Mon profil"}</h2>
          <button type="button" aria-label="Fermer" className="refresh-button" disabled={saving}
            onClick={() => dialog.current.close()}><X size={16} /></button>
        </div>
        <p>Seul le nom est obligatoire. Les profils sont locaux et accessibles aux personnes qui utilisent cette application.</p>
        <fieldset disabled={saving}>
          <div className="personal-grid">
            <label>Nom du profil<input required maxLength={60} name="name" autoComplete="off"
              defaultValue={creating ? "" : name} /></label>
            {Object.entries(choices).map(([key, [label, options]]) => <label key={key}>{label}
              <select name={key} defaultValue={current[key] ?? ""}>
                <option value="">Non précisé</option>
                {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            </label>)}
            {numbers.map(([key, label, min, step]) => <label key={key}>{label}
              <input type="number" name={key} min={min} max={key === "age" ? 130 : undefined}
                step={step} defaultValue={current[key] ?? ""} />
            </label>)}
          </div>
          <label>Que manges-tu habituellement au déjeuner ?
            <textarea name="breakfast_notes" maxLength={500} rows={2} defaultValue={current.breakfast_notes || ""} />
          </label>
          <label>Et en soirée ?
            <textarea name="evening_notes" maxLength={500} rows={2} defaultValue={current.evening_notes || ""} />
          </label>
          <p>Ces notes ne calculent pas de calories. Renseigne tes apports dans « Mes macros » et tes exclusions dans « Mes goûts ».</p>
          {error && <p role="alert" className="validation-error">{error}</p>}
          <div className="week-controls">
            <button type="submit">{saving ? "Enregistrement…" : creating ? "Créer et utiliser ce profil" : "Enregistrer le profil"}</button>
            <button type="button" onClick={() => dialog.current.close()}>Annuler</button>
          </div>
        </fieldset>
      </form>
    </dialog>
  </>;
}
