import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

function AdImage({ offer }) {
  const [status, setStatus] = useState("loading");
  return <>
    {status === "loading" && <span role="status">Chargement de l’annonce…</span>}
    {status === "error" ? <span role="alert">Image indisponible. Réessaie plus tard.</span> :
      <img src={offer.url} alt={offer.name + " · " + offer.store} referrerPolicy="no-referrer"
        onLoad={() => setStatus("ready")} onError={() => setStatus("error")} />}
  </>;
}

export default function OfferPreview({ offer, children }) {
  const dialog = useRef(null);
  const [position, setPosition] = useState(null);
  const [open, setOpen] = useState(false);

  function preview(event) {
    if (open || event.pointerType === "touch") return;
    const rect = event.currentTarget.getBoundingClientRect();
    const width = Math.min(400, window.innerWidth - 24);
    const below = window.innerHeight - rect.bottom;
    const height = Math.min(420, Math.max(below, rect.top) - 20);
    if (height < 90) return;
    setPosition({
      width, maxHeight: height,
      left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
      ...(below > rect.top ? { top: rect.bottom + 8 } : { bottom: window.innerHeight - rect.top + 8 }),
    });
  }

  useEffect(() => {
    if (!position) return;
    const hide = () => setPosition(null);
    const escape = event => { if (event.key === "Escape") hide(); };
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("keydown", escape);
    };
  }, [position]);

  return <>
    <a href={offer.url} target="_blank" rel="noreferrer" className="flyer-preview-link" aria-haspopup="dialog"
      onPointerEnter={preview} onPointerLeave={() => setPosition(null)}
      onFocus={event => { if (event.target.matches(":focus-visible")) preview(event); }}
      onBlur={() => setPosition(null)}
      onClick={event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setPosition(null);
        setOpen(true);
        dialog.current.showModal();
      }}>{children}</a>
    {position && createPortal(<div className="flyer-preview-hover" style={position} aria-hidden="true">
      <AdImage key={offer.url} offer={offer} />
    </div>, document.body)}
    <dialog ref={dialog} className="flyer-preview-modal" aria-label={"Annonce de " + offer.store}
      onClose={() => setOpen(false)}
      onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
      {open && <article>
        <header><strong>{offer.store} · {offer.name}</strong>
          <button type="button" className="refresh-button" onClick={() => dialog.current.close()}>Fermer</button>
        </header>
        <AdImage key={offer.url} offer={offer} />
        <a className="source-link" href={offer.url} target="_blank" rel="noreferrer">Ouvrir le fichier original ↗</a>
      </article>}
    </dialog>
  </>;
}
