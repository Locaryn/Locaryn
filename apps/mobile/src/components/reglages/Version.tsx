import { GroupeReglages, LigneReglage, LoProgress, LoSpinner } from "@locaryn/ui-core";
import { useMiseAJour } from "../../hooks/useMiseAJour";
import type { ProgressionTelechargement, UpdateStatus } from "../../lib/core";
import { Echec } from "../Lignes";

const enMo = (octets: number) => Math.round(octets / (1024 * 1024));

function resumer(etat: UpdateStatus | null, verifie: boolean): string {
  if (verifie && !etat) return "Vérification";
  if (!etat) return "Version inconnue";
  if (etat.error) return etat.error;
  if (etat.available) return `Version ${etat.latest} disponible`;
  return etat.latest ? "À jour" : "Le serveur des mises à jour ne répond pas";
}

function Avancement({ p }: { p: ProgressionTelechargement | null }) {
  return (
    <>
      <LoProgress
        value={p?.percentage == null ? null : p.percentage / 100}
        label="Téléchargement de la mise à jour"
      />
      {p?.total ? (
        <p className="lm-texte">
          {enMo(p.downloaded)} Mo sur {enMo(p.total)} Mo
        </p>
      ) : null}
    </>
  );
}

/**
 * La version installée, et la suivante quand il y en a une. Atteignable avant
 * toute connexion : si le serveur parle une version que ce téléphone ignore,
 * c'est la seule façon d'en sortir.
 */
export function Version() {
  const { etat, phase, erreur, avancement, verifier, installer } = useMiseAJour();
  const occupe = phase !== "repos";
  const proposee = etat?.available && etat.download_url ? etat : null;

  return (
    <>
      <LigneReglage
        nom={`Locaryn ${etat?.current ?? ""}`.trim()}
        aide={resumer(etat, phase === "verifie")}
      >
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={occupe}
          onClick={() => void verifier()}
        >
          {phase === "verifie" && <LoSpinner size="sm" />}
          Vérifier
        </button>
      </LigneReglage>
      {proposee && (
        <GroupeReglages
          titre={`De ${proposee.current} à ${proposee.latest}`}
          aide={proposee.size ? `${enMo(proposee.size)} Mo` : undefined}
        >
          {proposee.notes && <p className="lm-texte lo-lignes">{proposee.notes}</p>}
          {phase === "telecharge" && <Avancement p={avancement} />}
          <button
            type="button"
            className="locaryn-btn-primary lm-entier"
            disabled={occupe}
            onClick={() => void installer(proposee)}
          >
            {occupe && <LoSpinner size="sm" />}
            {proposee.downloaded ? "Reprendre l'installation" : "Installer"}
          </button>
          <p className="lm-texte">
            {proposee.downloaded
              ? "Le paquet est déjà là : rien ne sera téléchargé de nouveau."
              : "Android montrera son écran d'installation et vérifiera la signature."}
          </p>
        </GroupeReglages>
      )}
      {erreur && <Echec texte={erreur} />}
      <p className="lo-note">
        Les licences et les informations du système sont sur l'ordinateur, dans Réglages, À propos.
      </p>
    </>
  );
}
