import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { lookupProduct, validCode, productDraft } from "./barcode";
import { readPhoto } from "./readPhoto";
import LiveCamera from "./LiveCamera";

const privateHost = import.meta.env.VITE_TAILSCALE_HOST;

export default function Scanner({ onChoose, disabled, onStart, onFinish, active, previous, setPrevious }) {
  const [live, setLive] = useState(Boolean(previous) && active && !document.hidden);
  const canFilm = window.isSecureContext && navigator.mediaDevices?.getUserMedia;
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const photo = useRef(null);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    function leave() {
      if (location.hash !== "#inventaire" || document.hidden) {
        setLive(false);
        setPrevious("");
      }
    }
    window.addEventListener("hashchange", leave);
    document.addEventListener("visibilitychange", leave);
    return () => {
      window.removeEventListener("hashchange", leave);
      document.removeEventListener("visibilitychange", leave);
    };
  }, [setPrevious]);

  function stop(reason) {
    setLive(false);
    setPrevious("");
    setMessage(reason);
  }

  async function search(file, detected) {
    setLive(false);
    if (busy || !onStart()) {
      setPrevious("");
      return;
    }
    setPrevious(detected || "");
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage("Lecture du code…");
    let timeout;
    try {
      const digits = detected || (file ? await readPhoto(file) : code.replace(/[\s-]/g, ""));
      if (controller.signal.aborted) return;
      if (!validCode(digits)) {
        setMessage(file ? "Code illisible. Cadre toutes les barres bien droites ou saisis les chiffres." :
          "Vérifie les chiffres du code-barres, y compris les zéros au début.");
        return;
      }
      setCode(digits);
      setMessage("Recherche du produit…");
      timeout = setTimeout(() => controller.abort(), 9000);
      const product = await lookupProduct(digits, controller.signal);
      if (!product) {
        setMessage("Produit inconnu. Tu peux remplir le formulaire à la main.");
        return;
      }
      const draft = productDraft(product);
      if (!draft.name) {
        setMessage("Nom introuvable. Remplis le formulaire à la main.");
        return;
      }
      onChoose(draft);
      setMessage([product.brands, product.quantity, "Vérifie le nom, la quantité et l’emplacement avant d’ajouter."].filter(Boolean).join(" · "));
    } catch {
      setMessage(timeout ? "Recherche indisponible. Réessaie ou ajoute l’aliment à la main." :
        "Photo illisible. Reprends la photo ou saisis les chiffres.");
    } finally {
      clearTimeout(timeout);
      setBusy(false);
      onFinish();
    }
  }

  if (live && active) return <LiveCamera previous={previous} onRead={digits => search(null, digits)} onStop={stop} />;

  return <form className="scanner" onSubmit={event => { event.preventDefault(); search(); }}>
    <fieldset disabled={disabled || busy}>
      <legend>Code-barres</legend>
      <input hidden ref={photo} type="file" accept="image/*" capture="environment"
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) search(file);
        }} />
      <div className="week-controls">
        {canFilm ? <button type="button" onClick={() => setLive(true)}><Camera size={18} /> Scanner en direct</button> :
          privateHost && [privateHost, privateHost.split(".")[0]].includes(location.hostname) ?
            <a className="source-link" href={"https://" + privateHost + "/#inventaire"}>Ouvrir en HTTPS pour scanner en direct</a> :
            <small>La vidéo nécessite HTTPS et un navigateur avec accès caméra.</small>}
        <button type="button" onClick={() => photo.current.click()}>Prendre une photo</button>
        <label>Ou saisir le numéro
          <input inputMode="numeric" value={code} maxLength={24} onChange={event => {
            setCode(event.target.value);
            setMessage("");
          }} />
        </label>
        <button disabled={!code.trim()}>Rechercher</button>
      </div>
      <p>Les images restent sur ton appareil. Le numéro est envoyé à <a className="source-link" href="https://world.openfoodfacts.org/" target="_blank" rel="noreferrer">Open Food Facts</a> pour préremplir le formulaire.</p>
      {!!previous && <p>La caméra repartira après l’ajout. <button type="button" className="refresh-button" onClick={() => setPrevious("")}>Terminer la série</button></p>}
      <strong role="status">{message}</strong>
    </fieldset>
  </form>;
}
