import {
  Icon,
  LoSpinner,
  afficherMessage,
  echecVisible,
  isIconName,
  texteErreur,
} from "@locaryn/ui-core";
import { useState } from "react";
import { type ComposerAction, api } from "../../lib/core";
import { copierTexte } from "../../lib/presse-papiers";
import { Champ } from "../Champ";
import { Echec } from "../Lignes";

type Props = {
  /** Les outils à qui remettre la consigne. */
  outils: Pick<ComposerAction, "id" | "label" | "icon" | "value">[];
  /** Porter le résultat dans la conversation. */
  onOpenChat?: (texte: string) => void;
};

/** Remettre une consigne à un outil d'extension, et lire ce qu'il rend. */
export function OutilExtension({ outils, onOpenChat }: Props) {
  const [consigne, setConsigne] = useState("");
  const [lance, setLance] = useState<string | null>(null);
  const [rendu, setRendu] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  async function lancer(outil: string) {
    setLance(outil);
    setErreur(null);
    setRendu(null);
    try {
      setRendu(await api.runComposerTool(outil, consigne.trim()));
    } catch (e) {
      setErreur(texteErreur(e));
    } finally {
      setLance(null);
    }
  }
  const copier = (texte: string) =>
    void copierTexte(texte)
      .then(() => afficherMessage("Résultat copié", "success"))
      .catch(echecVisible("Copie impossible"));

  return (
    <div className="lm-champs">
      <Champ nom="Consigne" lignes={4} value={consigne} onChange={setConsigne} />
      <div className="lm-rangee">
        {outils.map((o) => (
          <button
            key={o.id}
            type="button"
            className={outils.length === 1 ? "locaryn-btn-primary" : "locaryn-btn-ghost"}
            disabled={lance !== null || !consigne.trim()}
            onClick={() => void lancer(o.value)}
          >
            {lance === o.value ? (
              <LoSpinner size="sm" />
            ) : (
              <Icon name={isIconName(o.icon) ? o.icon : "extensions"} size={17} />
            )}
            {o.label}
          </button>
        ))}
      </div>
      {erreur && <Echec texte={erreur} />}
      {rendu !== null && (
        <>
          <pre className="lo-bloc">{rendu || "Terminé, sans rien rendre."}</pre>
          <div className="lm-rangee">
            <button type="button" className="locaryn-btn-ghost" onClick={() => copier(rendu)}>
              Copier
            </button>
            {onOpenChat && (
              <button type="button" className="locaryn-btn-ghost" onClick={() => onOpenChat(rendu)}>
                Porter dans la conversation
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
