import { useEffect, useState } from "react";
import { type SystemPrompt, core } from "../lib/core";
import { LigneReglage, Precision } from "./reglages/Reglage";

/**
 * Le caractère que vous donnez au modèle, si vous lui en donnez un.
 *
 * L'application n'en pose aucun. Une version antérieure ouvrait chaque
 * conversation par « You are Locaryn, an AI coding assistant » : le modèle se
 * présentait alors comme conçu pour la programmation et refusait le reste,
 * là où le même modèle lancé hors de l'application répondait. Ce qu'un modèle
 * installé accepte de faire regarde son auteur et la personne qui l'a choisi ;
 * le logiciel qui le lance n'a pas à trancher à leur place.
 *
 * Reste, quand des outils sont offerts, ce qui explique comment s'en servir —
 * lire un fichier plutôt qu'en deviner le contenu. C'est de la mécanique, pas
 * un caractère, et sans elle l'assistant invente le contenu des fichiers.
 */
export function SystemPromptSetting() {
  const [state, setState] = useState<SystemPrompt | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    core
      .systemPrompt()
      .then((s) => {
        setState(s);
        setDraft(s.texte ?? "");
      })
      .catch((e) => setError(String(e)));
  }, []);

  async function enregistrer(texte: string | null) {
    setBusy(true);
    setError(null);
    try {
      const suivant = await core.setSystemPrompt(texte);
      setState(suivant);
      setDraft(suivant.texte ?? "");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  const donne = state?.texte != null;

  return (
    <>
      <LigneReglage
        nom="Caractère du modèle"
        pour="reglage-caractere"
        large
        aide={
          donne
            ? "Ce texte ouvre chaque conversation, sauf les éphémères."
            : "Rien n'est posé : le modèle répond avec son propre caractère. Écrivez ce que vous voulez qu'il soit."
        }
      >
        <textarea
          id="reglage-caractere"
          className="locaryn-input"
          rows={4}
          value={draft}
          disabled={busy || !state}
          placeholder="Tu es… (laissez vide pour ne rien poser devant le modèle)"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft.trim() !== (state?.texte ?? "")) void enregistrer(draft.trim() || null);
          }}
        />
        {donne && (
          <button
            type="button"
            className="locaryn-btn-ghost"
            disabled={busy}
            onClick={() => void enregistrer(null)}
          >
            Ne rien poser
          </button>
        )}
        <Precision titre="Voir ce qui est envoyé au modèle">
          <pre className="lo-bloc">
            {state?.envoye?.trim() ? state.envoye : "(rien — aucun message système n'est envoyé)"}
          </pre>
          <p>
            C'est le texte exact d'une conversation où des outils sont offerts. S'il est vide ou ne
            contient que les règles d'outillage, alors un refus vient du modèle lui-même : c'est son
            entraînement qui parle, et seul un autre modèle y changera quelque chose.
          </p>
        </Precision>
      </LigneReglage>
      {error && <div className="locaryn-vp-error">{error}</div>}
    </>
  );
}
