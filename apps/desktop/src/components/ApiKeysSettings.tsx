import { useCallback, useEffect, useState } from "react";
import { type ApiKeyCreated, type ApiKeyInfo, type ProviderApiStatus, core } from "../lib/core";
import { dateBreve } from "../lib/dates";
import { confirmer } from "../lib/dialog";
import { Copiable } from "./ProviderApiSettings";
import { LigneReglage } from "./reglages/Reglage";

const DUREES: { jours: number | null; libelle: string }[] = [
  { jours: 30, libelle: "30 jours" },
  { jours: 90, libelle: "90 jours" },
  { jours: null, libelle: "Sans expiration" },
];

function resume(c: ApiKeyInfo): string {
  const usage = c.last_used_at ? `utilisée le ${dateBreve(c.last_used_at)}` : "jamais utilisée";
  const fin = c.expires_at ? `expire le ${dateBreve(c.expires_at)}` : "sans expiration";
  return `${c.hint}… · ${usage} · ${fin}`;
}

/**
 * Les clés de l'API fournisseur, une par application (« Cursor du portable »,
 * « Claude Code »…). La clé n'est montrée qu'à sa création : seul son
 * empreinte est gardée. La révoquer coupe aussitôt l'application qui l'utilise.
 */
export function ApiKeysSettings() {
  const [etat, setEtat] = useState<ProviderApiStatus | null>(null);
  const [cles, setCles] = useState<ApiKeyInfo[]>([]);
  const [nom, setNom] = useState("");
  const [duree, setDuree] = useState<number | null>(90);
  const [creee, setCreee] = useState<ApiKeyCreated | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const lire = useCallback(async () => {
    try {
      const [e, c] = await Promise.all([core.providerApiStatus(), core.listApiKeys()]);
      setEtat(e);
      setCles(c);
    } catch (e) {
      setErreur(String(e));
    }
  }, []);

  useEffect(() => {
    void lire();
  }, [lire]);

  async function creer(e: React.FormEvent) {
    e.preventDefault();
    setOccupe(true);
    setErreur(null);
    try {
      const c = await core.createApiKey(nom.trim(), duree);
      setCreee(c);
      setNom("");
      await lire();
    } catch (err) {
      setErreur(String(err));
    } finally {
      setOccupe(false);
    }
  }

  async function revoquer(c: ApiKeyInfo) {
    const quoi = c.label ? `« ${c.label} »` : `${c.hint}…`;
    if (!(await confirmer(`Révoquer la clé ${quoi} ? L'application qui l'utilise perd l'accès.`))) {
      return;
    }
    try {
      await core.revokeApiKey(c.id);
      await lire();
    } catch (err) {
      setErreur(String(err));
    }
  }

  return (
    <>
      <p className="lo-regle-aide">
        {`Une clé par application. Elle ne donne accès qu'aux modèles.${etat?.admin ? ` Compte administrateur : ${etat.admin}.` : ""}`}
      </p>
      {etat && !etat.enabled && (
        <p className="lo-alerte">
          L'API fournisseur est désactivée : allumez-la dans la rubrique Serveur pour créer une clé.
        </p>
      )}

      {creee && (
        <div className="lo-alerte">
          <LigneReglage nom="Copiez cette clé maintenant : elle ne sera plus affichée.">
            <Copiable texte={creee.token} />
            <button type="button" className="locaryn-btn-ghost" onClick={() => setCreee(null)}>
              C'est fait
            </button>
          </LigneReglage>
        </div>
      )}

      {etat?.enabled && (
        <form className="lo-formulaire" onSubmit={(e) => void creer(e)}>
          <input
            className="locaryn-input"
            placeholder="Nom de l'application (ex : Cursor du portable)"
            aria-label="Nom de l'application"
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            maxLength={80}
          />
          <select
            className="locaryn-select"
            aria-label="Durée de la clé"
            value={duree ?? ""}
            onChange={(e) => setDuree(e.target.value ? Number(e.target.value) : null)}
          >
            {DUREES.map((d) => (
              <option key={d.libelle} value={d.jours ?? ""}>
                {d.libelle}
              </option>
            ))}
          </select>
          <button type="submit" className="locaryn-btn-primary" disabled={occupe}>
            {occupe ? "Création…" : "Créer une clé"}
          </button>
        </form>
      )}
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}

      {cles.length === 0 && <p className="lo-vide">Aucune clé pour l'instant.</p>}
      {cles.map((c) => (
        <LigneReglage
          key={c.id}
          nom={c.label ? <span data-no-translate>{c.label}</span> : "Clé sans nom"}
          aide={resume(c)}
        >
          <button type="button" className="locaryn-btn-ghost" onClick={() => void revoquer(c)}>
            Révoquer
          </button>
        </LigneReglage>
      ))}
    </>
  );
}
