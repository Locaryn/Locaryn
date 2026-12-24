import { ModalShell } from "../ModalShell";

/** Pourquoi ce modèle-ci ne se lance pas avec AirLLM. */
export function InfoAirllm({ onFermer }: { onFermer: () => void }) {
  return (
    <ModalShell label="AirLLM" onClose={onFermer} style={{ width: 520 }}>
      <h3 className="lo-groupe-titre">Ce modèle n'est pas encore pris en charge par AirLLM</h3>
      <p className="lo-note">
        AirLLM charge les couches une par une : un modèle trop lourd tourne quand même, lentement,
        sur une carte de 4 Go. Il connaît pour l'instant Llama 2 et 3, Mistral, Mixtral et Qwen.
      </p>
      <p className="lo-note">
        Les modèles compatibles se téléchargent en pleine précision, environ deux fois la taille
        indiquée ici, puis se lancent d'un clic.
      </p>
      <div className="lo-fin">
        <button type="button" className="locaryn-btn-primary" onClick={onFermer}>
          Compris
        </button>
      </div>
    </ModalShell>
  );
}
