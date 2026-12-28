import { LoProgress } from "@locaryn/ui-core";
import { useState } from "react";
import { type ServeurTrouve, core } from "../lib/core";
import { LigneLien } from "./reglages/Reglage";

type Props = {
  disabled: boolean;
  /** L'adresse du PC choisi, à mettre dans le formulaire. */
  onChoisir: (adresse: string) => void;
};

type Recherche =
  | { etat: "repos" }
  | { etat: "cherche" }
  | { etat: "fini"; serveurs: ServeurTrouve[] }
  | { etat: "echec"; raison: string };

/** Les autres PC Locaryn du réseau, pour ne pas recopier une adresse. */
export function ServeursDuReseau({ disabled, onChoisir }: Props) {
  const [recherche, setRecherche] = useState<Recherche>({ etat: "repos" });

  async function chercher() {
    setRecherche({ etat: "cherche" });
    try {
      setRecherche({ etat: "fini", serveurs: await core.chercherServeurs() });
    } catch (e) {
      console.warn("[Connexion] recherche sur le réseau :", e);
      setRecherche({ etat: "echec", raison: String(e) });
    }
  }

  function choisir(serveur: ServeurTrouve) {
    onChoisir(serveur.url);
    setRecherche({ etat: "repos" });
  }

  const cherche = recherche.etat === "cherche";
  return (
    <div className="lo-reseau">
      {cherche && <LoProgress value={null} label="Recherche sur le réseau" />}
      {recherche.etat === "fini" &&
        recherche.serveurs.map((s) => (
          <LigneLien
            key={s.url}
            nom={s.name ? <span data-no-translate>{s.name}</span> : "Serveur Locaryn"}
            aide={<span data-no-translate>{`${s.ip}:${s.port}`}</span>}
            valeur={s.version ? `v${s.version}` : undefined}
            disabled={disabled}
            onClick={() => choisir(s)}
          />
        ))}
      {recherche.etat === "fini" && recherche.serveurs.length === 0 && (
        <p className="lo-regle-aide" aria-live="polite">
          Aucun PC n'a répondu. Sur l'autre PC, vérifiez que le mode serveur est activé et que le
          pare-feu autorise Locaryn.
        </p>
      )}
      {recherche.etat === "echec" && (
        <div className="locaryn-vp-error" role="alert">
          {recherche.raison}
        </div>
      )}
      <button
        type="button"
        className="locaryn-btn-ghost"
        disabled={disabled || cherche}
        onClick={() => void chercher()}
      >
        {recherche.etat === "repos" || cherche ? "Chercher sur le réseau" : "Relancer la recherche"}
      </button>
    </div>
  );
}
