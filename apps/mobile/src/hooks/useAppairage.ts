import { afficherMessage, texteErreur } from "@locaryn/ui-core";
import { useCallback, useState } from "react";
import { REUSSITE_MS, patienter } from "../components/connexion/Reussite";
import { type ApercuServeur, lireApercu } from "../lib/apercu";
import { type MobileStatus, type PairingResult, api } from "../lib/core";
import { scan } from "../lib/scanner";
import { useLiens } from "./useLiens";

/** Où en est un appairage. Une seule étape à la fois. */
type Etape =
  | { nom: "visee" }
  | { nom: "confirmer"; brut: string; apercu: ApercuServeur; occupe: boolean; reussi: boolean }
  /** Le code à six chiffres que l'ordinateur affiche sous son image. */
  | { nom: "code"; occupe: boolean; erreur: string | null }
  | { nom: "arrivee"; resultat: PairingResult };

type Options = {
  relire: () => Promise<void>;
  setStatus: (s: MobileStatus) => void;
};

const dire = (e: unknown) => afficherMessage(texteErreur(e), "error");

/**
 * Un code a été lu, par la caméra ou par un lien. Deux sortes se photographient
 * de la même façon : celui d'un serveur porte sa configuration, en lien
 * `locaryn://connect` ou, dans les anciens, en JSON ; celui du mode voyage est
 * un lien signé. La vérification est entièrement en Rust.
 */
export function useAppairage({ relire, setStatus }: Options) {
  const [etape, setEtape] = useState<Etape | null>(null);
  /** Le code scanné ouvrait un compte : la connexion attend son secret. */
  const [parCode, setParCode] = useState(false);
  /** Avance à chaque serveur scanné : la connexion ouverte derrière repart de
   *  son premier écran, au lieu de garder la liste d'avant le scan. */
  const [arrivees, setArrivees] = useState(0);
  const fermer = useCallback(() => setEtape(null), []);

  const lire = useCallback(
    async (lien: string) => {
      try {
        const brut = lien.trimStart().startsWith("{") ? lien : await api.readConnectLink(lien);
        if (brut === null) {
          const resultat = await api.applyPairingLink(lien);
          // L'état d'abord : le relire repart d'un écran neuf, ce qui refermait
          // l'arrivée à peine affichée.
          setArrivees((n) => n + 1);
          await relire();
          setEtape({ nom: "arrivee", resultat });
          return;
        }
        const apercu = lireApercu(brut);
        if (!apercu) throw new Error("Ce code ne contient pas une configuration lisible.");
        setEtape({ nom: "confirmer", brut, apercu, occupe: false, reussi: false });
      } catch (e) {
        dire(e);
      }
    },
    [relire],
  );
  useLiens((lien) => void lire(lien));

  const viser = useCallback(async () => {
    try {
      const lien = await scan((ouverte) =>
        setEtape((avant) => (ouverte ? { nom: "visee" } : avant?.nom === "visee" ? null : avant)),
      );
      if (lien) await lire(lien);
    } catch (e) {
      dire(e);
    }
  }, [lire]);

  /** « Je suis là » : l'hôte affiche alors le code à recopier. Un hôte plus
   *  ancien ne connaît pas l'annonce et l'affiche d'emblée : on le demande. */
  async function demanderCode() {
    const erreur = await api
      .announcePairing()
      .then(() => null)
      .catch(texteErreur);
    // Sans relire l'état ici : cela repartait d'un écran neuf, ce qui refermait
    // la saisie du code à peine ouverte. `registerServer` l'a déjà rendu.
    setEtape({ nom: "code", occupe: false, erreur });
  }

  async function confirmer() {
    if (etape?.nom !== "confirmer") return;
    setEtape({ ...etape, occupe: true });
    try {
      const status = await api.registerServer(etape.brut);
      setEtape({ ...etape, reussi: true });
      await patienter(REUSSITE_MS);
      const { connexionParCode } = etape.apercu;
      setParCode(connexionParCode);
      setArrivees((n) => n + 1);
      setStatus(status);
      if (connexionParCode) setEtape(null);
      else await demanderCode();
    } catch (e) {
      dire(e);
      setEtape(null);
    }
  }

  async function validerCode(code: string) {
    setEtape({ nom: "code", occupe: true, erreur: null });
    try {
      await api.confirmPairing(code);
      setEtape(null);
      await relire();
    } catch (e) {
      setEtape({ nom: "code", occupe: false, erreur: texteErreur(e) });
    }
  }

  return { etape, fermer, viser, confirmer, validerCode, parCode, setParCode, arrivees };
}

export type Appairage = ReturnType<typeof useAppairage>;
