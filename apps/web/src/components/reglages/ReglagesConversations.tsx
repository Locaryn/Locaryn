import { GroupeReglages, LigneLien, TRUST_LEVELS, echecVisible } from "@locaryn/ui-core";
import { useState } from "react";
import { api } from "../../lib/api";
import { useLecture } from "../../lib/lecture";

/** Ce que le modèle peut faire dans une conversation neuve, et les archives. */
export function ReglagesConversations({ onArchives }: { onArchives: () => void }) {
  const { donnees, erreur, relire } = useLecture(api.defaultTrust);
  const [occupe, setOccupe] = useState(false);
  return (
    <>
      <GroupeReglages
        titre="Autorisations de départ"
        aide="Pour les nouvelles conversations. Chacune garde ensuite les siennes, sous le champ de saisie."
      >
        {erreur && <p className="lo-erreur">{erreur}</p>}
        <div role="radiogroup" aria-label="Autorisations de départ">
          {TRUST_LEVELS.map(({ value, label, hint }) => (
            <label
              key={value}
              className="lo-regle lo-version"
              data-choisie={donnees === value || undefined}
            >
              <input
                type="radio"
                name="autorisation"
                checked={donnees === value}
                disabled={donnees === null || occupe}
                onChange={() => {
                  setOccupe(true);
                  void api
                    .setDefaultTrust(value)
                    .then(relire, echecVisible("Changement des autorisations"))
                    .then(() => setOccupe(false));
                }}
              />
              <span className="lo-regle-texte">
                <span className="lo-regle-nom">{label}</span>
                <span className="lo-regle-aide">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </GroupeReglages>
      <GroupeReglages titre="Rangement">
        <LigneLien
          nom="Conversations archivées"
          aide="Les relire, les remettre en place ou les supprimer."
          onClick={onArchives}
        />
      </GroupeReglages>
    </>
  );
}
