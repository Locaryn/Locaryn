import { useEffect, useState } from "react";
import { getHfToken, setHfToken } from "../lib/core";
import { LigneReglage } from "./reglages/Reglage";

/**
 * HuggingFace access token, used when downloading model repositories.
 * Gated repos (kyutai/pocket-tts, Qwen3-TTS, …) answer HTTP 401 without it.
 * The token is sent only to huggingface.co, as an Authorization: Bearer
 * header, during model downloads — never anywhere else.
 */
export function HuggingFaceSettings() {
  const [token, setToken] = useState("");
  const [show, setShow] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setToken(getHfToken());
  }, []);

  function save(valeur: string) {
    setToken(valeur);
    setHfToken(valeur);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  }

  return (
    <LigneReglage
      nom="Jeton HuggingFace"
      pour="hf-token"
      large
      aide={saved ? "Enregistré." : "Pour télécharger les modèles à accès restreint."}
      plus={
        <>
          Créez-le sur huggingface.co, dans Settings puis Access Tokens, avec le type{" "}
          <code>read</code>. Il part uniquement vers huggingface.co, pendant un téléchargement, et
          reste sur cette machine : aucun fichier de projet ne le contient.
        </>
      }
    >
      <input
        id="hf-token"
        type={show ? "text" : "password"}
        className="locaryn-input"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="hf_…"
        autoComplete="off"
        spellCheck={false}
      />
      <button type="button" className="locaryn-btn-ghost" onClick={() => setShow((s) => !s)}>
        {show ? "Masquer" : "Afficher"}
      </button>
      {token && (
        <button type="button" className="locaryn-btn-ghost" onClick={() => save("")}>
          Effacer
        </button>
      )}
      <button type="button" className="locaryn-btn-ghost" onClick={() => save(token)}>
        Enregistrer
      </button>
    </LigneReglage>
  );
}
