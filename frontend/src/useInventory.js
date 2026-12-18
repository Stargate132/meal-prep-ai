import { useEffect, useState } from "react";

export function useInventory(api) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api("/api/inventory", { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error();
      return response.json();
    }).then(setData).catch(() => {
      if (!controller.signal.aborted) setError("Inventaire indisponible. Recharge la page.");
    });
    return () => controller.abort();
  }, [api]);

  async function save(items) {
    setBusy(true);
    setError("");
    try {
      const response = await api("/api/inventory", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: data.revision, items }),
      });
      if (response.status === 409) {
        setError("Inventaire modifié ailleurs. Recharge la page avant de continuer.");
        return false;
      }
      if (!response.ok) throw new Error();
      setData(await response.json());
      return true;
    } catch {
      setError("Enregistrement impossible. Vérifie les champs et la connexion.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { data, error, busy, save };
}
