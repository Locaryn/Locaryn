import { type ChoixDeLigne, ContextDetails, MenuDeLigne } from "@locaryn/ui-chat";
import {
  Icon,
  TRUST_LEVELS,
  type TrustLevel,
  echecVisible,
  formatTokens,
  nomCourt,
} from "@locaryn/ui-core";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { ErreurService } from "../lib/http";
import type { MesureContexte } from "../lib/types";

const NIVEAUX: ChoixDeLigne<TrustLevel>[] = TRUST_LEVELS.map((n) => ({
  id: n.value,
  label: n.label,
  hint: n.hint,
  danger: n.value === "unrestricted",
}));

/** Le service ne connaît pas cette conversation, ou son adresse est abîmée. */
const inconnue = (e: unknown) =>
  e instanceof ErreurService && (e.statut === 404 || e.statut === 400);

/** Ce que le modèle peut faire ici. Avant le premier message, le choix attend
 *  la conversation qu'il réglera. */
export function useAutorisation(id: string | null, onAbsente: () => void) {
  const absente = useRef(onAbsente);
  absente.current = onAbsente;
  const [niveau, setNiveau] = useState<TrustLevel | null>(null);
  const [choisi, setChoisi] = useState<TrustLevel | null>(null);
  useEffect(() => {
    let actuel = true;
    const lecture = id ? api.sessionTrust(id).then((t) => t.effective) : api.defaultTrust();
    const echouer = (e: unknown) => {
      if (!actuel) return;
      if (id && inconnue(e)) absente.current();
      else echecVisible("Lecture des autorisations")(e);
    };
    lecture.then((n) => actuel && setNiveau(n), echouer);
    return () => {
      actuel = false;
    };
  }, [id]);

  async function changer(suivant: TrustLevel) {
    if (!id) {
      setChoisi(suivant);
      return;
    }
    const pose = await api
      .setSessionTrust(id, suivant)
      .catch(echecVisible("Changement des autorisations"));
    if (pose) setNiveau(pose.effective);
  }
  /** Pose sur une conversation toute neuve ce qui a été choisi avant elle. */
  async function reporter(neuve: string) {
    if (choisi) await api.setSessionTrust(neuve, choisi);
    setChoisi(null);
  }
  return { niveau: choisi ?? niveau, changer, reporter };
}

interface Props {
  /** `null` : aucun ; `undefined` : pas encore lu. */
  modele: string | null | undefined;
  onModele: () => void;
  niveau: TrustLevel | null;
  onNiveau: (n: TrustLevel) => void;
  contexte: MesureContexte | null;
  onCompresser: () => void;
}

/** Sous le champ : le modèle, ce qu'il peut faire, la place qui reste. */
export function LigneSaisie(props: Props) {
  const { modele, onModele, niveau, onNiveau, contexte, onCompresser } = props;
  return (
    <>
      <button
        type="button"
        className="locaryn-reglage-bouton locaryn-reglage-modele"
        onClick={onModele}
        title={modele ? `Modèle en service : ${modele}` : "Choisir un modèle"}
      >
        <Icon name="cpu" size={15} />
        <span className="locaryn-reglage-valeur">
          {modele ? nomCourt(modele) : modele === null ? "Aucun modèle" : "Modèle"}
        </span>
      </button>
      {niveau && (
        <MenuDeLigne
          icone="shield"
          titre="Autorisation"
          valeur={niveau}
          choix={NIVEAUX}
          onChange={onNiveau}
          alerte={niveau === "unrestricted"}
          toujoursLisible
        />
      )}
      <span className="locaryn-composer-ligne-espace" />
      {contexte && <Contexte mesure={contexte} onCompresser={onCompresser} />}
    </>
  );
}

function Contexte({ mesure, onCompresser }: { mesure: MesureContexte; onCompresser: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const { used, window: fenetre, compressible } = mesure;
  const libelle = fenetre
    ? `Contexte ${Math.round((used / fenetre) * 100)} %`
    : `${formatTokens(used)} jetons`;
  const note = compressible ? (
    <button
      type="button"
      className="locaryn-btn-ghost"
      onClick={() => {
        setOuvert(false);
        onCompresser();
      }}
    >
      Résumer les anciens échanges
    </button>
  ) : (
    "La conversation est encore trop courte pour être résumée."
  );
  return (
    <div
      className="locaryn-ctx-gauge-zone"
      onKeyDown={(e) => {
        if (e.key === "Escape") setOuvert(false);
      }}
    >
      {ouvert && (
        <>
          <button
            type="button"
            className="locaryn-ctx-details-voile"
            aria-label="Fermer le détail du contexte"
            onClick={() => setOuvert(false)}
          />
          <ContextDetails
            usage={{
              window: fenetre ?? 0,
              parts: mesure.parts,
              deferredTokens: mesure.deferred_tokens,
              deferredCount: mesure.deferred_count,
            }}
            fenetre={fenetre}
            estimeMessages={used}
            note={note}
          />
        </>
      )}
      <button
        type="button"
        className="locaryn-reglage-bouton web-contexte"
        aria-expanded={ouvert}
        title="Ce que la conversation occupe de la mémoire du modèle"
        onClick={() => setOuvert((v) => !v)}
      >
        {libelle}
      </button>
    </div>
  );
}
