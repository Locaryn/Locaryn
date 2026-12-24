import { Icon } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type ProviderApiStatus, core } from "../lib/core";
import { afficherMessage } from "../lib/messages";
import { ecrirePressePapiers } from "../lib/pressePapiers";
import { GroupeReglages, LigneBascule, LigneReglage, RepliReglages } from "./reglages/Reglage";

/** Prévenir les autres écrans (la liste « Compte & Profil ») que l'API a
 *  changé d'état. */
export const API_FOURNISSEUR_EVENT = "locaryn:api-fournisseur";
/** Demander l'ouverture du volet des clés d'API. */
export const OUVRIR_CLES_API_EVENT = "locaryn:ouvrir-cles-api";

/** Une valeur à recopier ailleurs, avec son bouton. */
export function Copiable({ texte }: { texte: string }) {
  const [copie, setCopie] = useState(false);
  async function copier() {
    try {
      await ecrirePressePapiers(texte);
      setCopie(true);
      window.setTimeout(() => setCopie(false), 1500);
    } catch (e) {
      console.warn("[Presse-papiers] copie impossible :", e);
      afficherMessage("Presse-papiers indisponible.", "error");
    }
  }
  return (
    <>
      <code className="lo-valeur" data-no-translate>
        {texte}
      </code>
      <button
        type="button"
        className="lo-icone"
        title="Copier"
        aria-label="Copier"
        onClick={() => void copier()}
      >
        <Icon name={copie ? "check" : "copy"} size={16} />
      </button>
    </>
  );
}

/**
 * L'API fournisseur : les modèles de cette machine servis aux autres
 * applications (Cursor, VS Code, Claude Code, OpenCode…), chacune avec sa clé
 * d'API. Rien d'autre que les modèles n'est ouvert à ces clés.
 */
export function ProviderApiSettings() {
  const [etat, setEtat] = useState<ProviderApiStatus | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const lire = useCallback(() => {
    core
      .providerApiStatus()
      .then(setEtat)
      .catch((e) => setErreur(String(e)));
  }, []);

  useEffect(() => {
    lire();
    // Le mode serveur s'allume ou s'éteint juste au-dessus.
    const t = window.setInterval(lire, 5000);
    return () => window.clearInterval(t);
  }, [lire]);

  async function basculer(actif: boolean) {
    setOccupe(true);
    setErreur(null);
    try {
      setEtat(await core.setProviderApi(actif));
      window.dispatchEvent(new CustomEvent(API_FOURNISSEUR_EVENT));
    } catch (e) {
      setErreur(String(e));
    } finally {
      setOccupe(false);
    }
  }

  if (!etat) return null;
  return (
    <GroupeReglages titre="API fournisseur">
      <LigneBascule
        nom="Prêter les modèles à d'autres applications"
        aide={etat.blocker ?? "Cursor, VS Code, scripts : chacune avec sa clé, et rien d'autre."}
        actif={etat.enabled}
        disabled={occupe || (!etat.enabled && Boolean(etat.blocker))}
        onChange={(v) => void basculer(v)}
      />
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      {etat.enabled && <AccesApi etat={etat} />}
    </GroupeReglages>
  );
}

function AccesApi({ etat }: { etat: ProviderApiStatus }) {
  // L'adresse d'Anthropic se donne sans « /v1 » : Claude Code l'ajoute.
  const racineLocale = etat.local_url.replace(/\/v1$/, "");
  return (
    <>
      <LigneReglage nom="Sur cette machine" aide="La plus simple : aucun certificat à accepter.">
        <Copiable texte={etat.local_url} />
      </LigneReglage>
      <LigneReglage nom="Depuis le réseau">
        <Copiable texte={etat.network_url} />
      </LigneReglage>
      <LigneReglage nom="Clés d'API" aide="Une par application, révocable à tout moment.">
        <button
          type="button"
          className="locaryn-btn-ghost"
          onClick={() => window.dispatchEvent(new CustomEvent(OUVRIR_CLES_API_EVENT))}
        >
          Gérer les clés
        </button>
      </LigneReglage>
      <RepliReglages titre="Configurer une application" aide="Cursor, Claude Code, OpenCode.">
        <LigneReglage
          nom="Cursor, VS Code, tout client OpenAI"
          aide={
            <>
              Fournisseur « OpenAI compatible » : l'adresse ci-dessus, votre clé, et le nom d'un
              modèle installé. La liste est sur <code>{`${etat.local_url}/models`}</code>.
            </>
          }
        />
        <LigneReglage nom="Claude Code" large>
          <pre className="lo-bloc">{`ANTHROPIC_BASE_URL=${racineLocale}\nANTHROPIC_AUTH_TOKEN=<votre clé d'API>\nANTHROPIC_MODEL=<nom du modèle>`}</pre>
        </LigneReglage>
        <LigneReglage nom="OpenCode (opencode.json)" large>
          <pre className="lo-bloc">{exempleOpenCode(etat.local_url)}</pre>
        </LigneReglage>
      </RepliReglages>
    </>
  );
}

function exempleOpenCode(baseURL: string): string {
  const locaryn = {
    npm: "@ai-sdk/openai-compatible",
    name: "Locaryn",
    options: { baseURL, apiKey: "<votre clé d'API>" },
    models: { "<nom du modèle>": {} },
  };
  return JSON.stringify({ provider: { locaryn } }, null, 2);
}
