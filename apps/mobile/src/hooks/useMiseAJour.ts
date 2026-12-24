import { echecJournalise, texteErreur } from "@locaryn/ui-core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useRef, useState } from "react";
import { type ProgressionTelechargement, type UpdateStatus, api, coreMode } from "../lib/core";

export type PhaseMiseAJour = "repos" | "verifie" | "telecharge" | "installe";

/**
 * Rejouer un geste quand l'application revient au premier plan. La vue web
 * d'Android ne le signale pas toujours ; la fenêtre, elle, reçoit le focus.
 */
function useRetourAuPremierPlan(geste: () => void): void {
  const gesteRef = useRef(geste);
  gesteRef.current = geste;
  useEffect(() => {
    if (coreMode !== "tauri") return;
    const jouer = () => {
      if (document.visibilityState === "visible") gesteRef.current();
    };
    document.addEventListener("visibilitychange", jouer);
    const ecoute = getCurrentWindow()
      .onFocusChanged(({ payload }) => payload && jouer())
      .catch(echecJournalise("focus de la fenêtre non suivi"));
    return () => {
      document.removeEventListener("visibilitychange", jouer);
      void ecoute.then((arreter) => arreter?.());
    };
  }, []);
}

/**
 * La version installée et la suivante. Un seul geste suffit : si le droit
 * d'installer manque, son écran s'ouvre, et le retour ici relance
 * l'installation sans retélécharger.
 */
export function useMiseAJour() {
  const [etat, setEtat] = useState<UpdateStatus | null>(null);
  const [phase, setPhase] = useState<PhaseMiseAJour>("repos");
  const [erreur, setErreur] = useState<string | null>(null);
  const [avancement, setAvancement] = useState<ProgressionTelechargement | null>(null);
  /** Vrai dès qu'une installation a été demandée ici. */
  const demandee = useRef(false);

  const verifier = useCallback(async () => {
    setPhase("verifie");
    setErreur(null);
    try {
      setEtat(await api.checkUpdate());
    } catch (e) {
      setErreur(texteErreur(e));
    } finally {
      setPhase("repos");
    }
  }, []);
  useEffect(() => {
    void verifier();
  }, [verifier]);

  const installer = async (vers: UpdateStatus) => {
    const { download_url: adresse, downloaded, size } = vers;
    if (!adresse) return;
    demandee.current = true;
    setErreur(null);
    setAvancement(null);
    setPhase(downloaded ? "installe" : "telecharge");
    try {
      // Le paquet déjà là se relance sans reprendre ses trente mégaoctets.
      if (downloaded) await api.resumeInstall(adresse);
      else await api.installUpdate(adresse, size, setAvancement);
      setEtat({ ...vers, downloaded: true });
    } catch (e) {
      setErreur(texteErreur(e));
      // Le téléchargement a pu réussir et le seul lancement échouer : on relit
      // le disque, pour proposer de reprendre et non de tout refaire.
      const relu = await api.checkUpdate().catch(echecJournalise("mise à jour non relue"));
      if (relu) setEtat(relu);
    } finally {
      setPhase("repos");
    }
  };

  useRetourAuPremierPlan(() => {
    if (!demandee.current || phase !== "repos") return;
    void api
      .checkUpdate()
      .catch(echecJournalise("mise à jour non relue"))
      .then((frais) => {
        if (frais?.available && frais.downloaded) return installer(frais);
      });
  });

  return { etat, phase, erreur, avancement, verifier, installer };
}
