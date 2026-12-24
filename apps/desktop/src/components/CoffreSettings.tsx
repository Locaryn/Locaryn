import { useCallback, useEffect, useState } from "react";
import { type CoffreEntree, core } from "../lib/core";
import { ecrirePressePapiers } from "../lib/pressePapiers";
import { MenuActions } from "./reglages/MenuActions";
import { GroupeReglages, LigneReglage } from "./reglages/Reglage";

/**
 * Le coffre : les jetons, mots de passe et clés repérés dans vos messages.
 *
 * Les valeurs vivent dans le trousseau du système, jamais dans un fichier de
 * l'application. Afficher ou copier l'une d'elles demande Windows Hello.
 */

const VISIBLE_MS = 30_000;

function date(s: number): string {
  return s ? new Date(s * 1000).toLocaleDateString() : "";
}

export function CoffreSettings() {
  const [entrees, setEntrees] = useState<CoffreEntree[] | null>(null);
  const [vues, setVues] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string | null>(null);

  const charger = useCallback(() => {
    core
      .coffreListe()
      .then(setEntrees)
      .catch((e) => {
        setEntrees([]);
        setNote(`Trousseau indisponible : ${e}`);
      });
  }, []);
  useEffect(charger, []);

  async function valeur(id: string): Promise<string | null> {
    if (vues[id]) return vues[id];
    try {
      const v = await core.coffreReveler(id);
      if (v === null) setNote("Vérification refusée.");
      return v;
    } catch (e) {
      setNote(`Trousseau indisponible : ${e}`);
      return null;
    }
  }

  async function afficher(id: string) {
    if (vues[id]) {
      setVues(({ [id]: _, ...reste }) => reste);
      return;
    }
    const v = await valeur(id);
    if (v === null) return;
    setVues((p) => ({ ...p, [id]: v }));
    window.setTimeout(() => setVues(({ [id]: _, ...reste }) => reste), VISIBLE_MS);
  }

  async function copier(id: string) {
    const v = await valeur(id);
    if (v === null) return;
    try {
      await ecrirePressePapiers(v);
      setNote("Copié.");
    } catch (e) {
      setNote(`Presse-papiers indisponible : ${e}`);
    }
    window.setTimeout(() => setNote(null), 1500);
  }

  async function oublier(id: string) {
    await core.coffreOublier(id).catch((e) => setNote(`${e}`));
    charger();
  }

  return (
    <GroupeReglages
      titre="Repérés dans la conversation"
      aide="Les secrets trouvés dans vos messages, gardés dans le trousseau du système. Afficher ou copier demande de prouver que c'est vous."
    >
      {entrees?.length === 0 && <p className="lo-vide">Aucun secret pour l'instant.</p>}
      {entrees?.map((e) => (
        <LigneReglage
          key={e.id}
          nom={e.nature}
          aide={
            <code data-no-translate>
              {vues[e.id] ?? `${e.debut}${"•".repeat(Math.min(12, Math.max(4, e.longueur - 4)))}`}
            </code>
          }
        >
          <span className="lo-valeur">{date(e.ajoute)}</span>
          <button type="button" className="locaryn-btn-ghost" onClick={() => void afficher(e.id)}>
            {vues[e.id] ? "Masquer" : "Afficher"}
          </button>
          <MenuActions
            label={`Autres actions pour ${e.nature}`}
            actions={[
              { icon: "copy", label: "Copier", onClick: () => void copier(e.id) },
              {
                icon: "trash",
                label: "Oublier",
                danger: true,
                onClick: () => void oublier(e.id),
              },
            ]}
          />
        </LigneReglage>
      ))}
      {note && (
        <p className="lo-regle-aide" aria-live="polite">
          {note}
        </p>
      )}
    </GroupeReglages>
  );
}
