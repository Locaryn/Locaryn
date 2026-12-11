import { useCallback, useEffect, useState } from "react";
import { type CoffreEntree, core } from "../lib/core";
import { ecrirePressePapiers } from "../lib/pressePapiers";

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
      .catch(() => setEntrees([]));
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
    await ecrirePressePapiers(v);
    setNote("Copié.");
    window.setTimeout(() => setNote(null), 1500);
  }

  async function oublier(id: string) {
    await core.coffreOublier(id).catch((e) => setNote(`${e}`));
    charger();
  }

  return (
    <div className="locaryn-field">
      <div className="locaryn-field-label">Repérés dans la conversation</div>
      <p className="locaryn-field-hint">
        Les secrets repérés dans vos messages. Afficher ou copier demande Windows Hello.
      </p>
      {note && <p className="locaryn-field-hint">{note}</p>}
      {entrees === null ? null : entrees.length === 0 ? (
        <p className="locaryn-field-hint">Aucun secret pour l'instant.</p>
      ) : (
        <ul className="coffre-liste">
          {entrees.map((e) => (
            <li key={e.id} className="coffre-entree">
              <span className="coffre-nature">{e.nature}</span>
              <code className="coffre-valeur">
                {vues[e.id] ?? `${e.debut}${"•".repeat(Math.min(12, Math.max(4, e.longueur - 4)))}`}
              </code>
              <span className="coffre-date">{date(e.ajoute)}</span>
              <span className="coffre-actions">
                <button type="button" className="locaryn-msg-action" onClick={() => afficher(e.id)}>
                  {vues[e.id] ? "Masquer" : "Afficher"}
                </button>
                <button type="button" className="locaryn-msg-action" onClick={() => copier(e.id)}>
                  Copier
                </button>
                <button type="button" className="locaryn-msg-action" onClick={() => oublier(e.id)}>
                  Oublier
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
