import { LigneReglage, LoSpinner } from "@locaryn/ui-core";
import type { ApercuServeur } from "../../lib/apercu";
import { Porte } from "./Porte";
import { Reussite } from "./Reussite";

const CHEMINS: Record<string, { nom: string; aide: string }> = {
  local: {
    nom: "Réseau local",
    aide: "Cette adresse ne vaut que sur le même Wi-Fi que l'ordinateur.",
  },
  public: {
    nom: "Accès direct",
    aide: "L'ordinateur est joignable depuis n'importe où.",
  },
  tunnel: {
    nom: "Relais sortant",
    aide: "L'adresse passe par un relais et peut expirer. Un nouveau code suffira alors.",
  },
};

type Props = {
  apercu: ApercuServeur;
  occupe: boolean;
  reussi: boolean;
  onConfirmer: () => void;
  onAnnuler: () => void;
};

/**
 * Ce que le code contient, avant qu'il change quoi que ce soit : à quel
 * serveur, et par quel chemin. Rien n'est enregistré sans un geste.
 */
export function ConfirmerServeur({ apercu, occupe, reussi, onConfirmer, onAnnuler }: Props) {
  const chemin = CHEMINS[apercu.accessMode ?? ""];
  const inactif = occupe || reussi;
  return (
    <>
      <Porte
        titre="Se connecter à ce serveur ?"
        texte="Le code vient d'être lu. Rien n'est encore enregistré."
        onRetour={inactif ? undefined : onAnnuler}
      >
        <div className="lm-lignes">
          <LigneReglage nom={apercu.organisation || "Serveur Locaryn"} aide={apercu.serverUrl} />
          {chemin && <LigneReglage nom={chemin.nom} aide={chemin.aide} />}
        </div>
        <button
          type="button"
          className="locaryn-btn-primary"
          disabled={inactif}
          onClick={onConfirmer}
        >
          {occupe && <LoSpinner size="sm" />}
          Se connecter
        </button>
        <button type="button" className="lm-lien" disabled={inactif} onClick={onAnnuler}>
          Annuler
        </button>
      </Porte>
      {reussi && (
        <Reussite titre="Serveur enregistré" precision={apercu.organisation || undefined} />
      )}
    </>
  );
}
