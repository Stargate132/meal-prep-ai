import { useEffect, useEffectEvent, useRef } from "react";
import { validCode } from "./barcode";
import { readPixels } from "./readPhoto";

export default function LiveCamera({ onRead, onStop, previous }) {
  const video = useRef(null);
  const read = useEffectEvent(onRead);
  const stop = useEffectEvent(onStop);

  useEffect(() => {
    const player = video.current;
    let stream, timer, detector, closed = false, last = previous;
    function close() {
      closed = true;
      clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      player.srcObject = null;
    }
    function exit(reason) {
      if (closed) return;
      close();
      stop(reason);
    }
    function hide() {
      if (document.hidden) exit("Caméra arrêtée.");
    }
    async function scan() {
      if (closed) return;
      if (!stream.active) return exit("Caméra interrompue. Relance le scanner.");
      if (player.readyState >= 2) {
        let code;
        try {
          if (detector) {
            const results = await detector.detect(player);
            code = results.find(item => validCode(item.rawValue))?.rawValue;
          } else {
            code = readPixels(player);
          }
        } catch {
          if (!detector) return exit("Lecture impossible. Essaie une photo.");
          detector = null;
        }
        if (closed) return;
        if (code && code !== last) {
          close();
          navigator.vibrate?.(80);
          read(code);
          return;
        }
        if (!code) last = "";
      }
      timer = setTimeout(scan, detector ? 180 : 350);
    }
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (closed) return close();
        player.srcObject = stream;
        await player.play();
        if ("BarcodeDetector" in window) {
          try {
            detector = new window.BarcodeDetector({ formats: ["ean_8", "ean_13", "upc_a"] });
          } catch { detector = null; }
        }
        scan();
      } catch (error) {
        exit(error.name === "NotAllowedError" ? "Autorise la caméra dans les paramètres du site, puis réessaie." :
          "Caméra indisponible. Ferme les autres applications qui l’utilisent ou prends une photo.");
      }
    }
    player.scrollIntoView({ block: "center" });
    document.addEventListener("visibilitychange", hide);
    start();
    return () => {
      document.removeEventListener("visibilitychange", hide);
      close();
    };
  }, [previous]);

  return <div className="live-camera">
    <div><video ref={video} muted playsInline aria-label="Aperçu du code-barres" /></div>
    <p>Centre le code entier dans le cadre, barres verticales. Éloigne le produit entre deux scans.</p>
    <button type="button" className="refresh-button" onClick={() => onStop("Caméra arrêtée.")}>Arrêter la caméra</button>
  </div>;
}
