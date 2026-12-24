import { afficherMessage, echecVisible } from "@locaryn/ui-core";
import { fermerInvitation, installation, installer } from "../lib/installation";
import { useMagasin } from "../lib/magasin";

const MARCHE_A_SUIVRE = "Touchez Partager, puis « Sur l'écran d'accueil ».";

/** `proposer` manque quand le navigateur ne sait pas installer la page. */
export function useInstallation(): { proposer?: () => void } {
  const { moyen } = useMagasin(installation);
  if (!moyen) return {};
  return {
    proposer:
      moyen === "natif"
        ? () => void installer().catch(echecVisible("Installation"))
        : () => afficherMessage(MARCHE_A_SUIVRE),
  };
}

/** L'invitation à poser Locaryn sur l'écran d'accueil, à la suite des idées : par-dessus la page,
 *  elle cachait le message qu'on venait d'envoyer. */
export function Installation() {
  const { moyen, ouverte } = useMagasin(installation);
  if (!ouverte || !moyen) return null;
  const natif = moyen === "natif";
  return (
    <section className="web-installer" aria-label="Installer Locaryn">
      <div>
        <strong>Installer Locaryn</strong>
        <p>{natif ? "Il s'ouvre alors en plein écran, comme une application." : MARCHE_A_SUIVRE}</p>
      </div>
      <button type="button" className="locaryn-btn-ghost" onClick={fermerInvitation}>
        {natif ? "Pas maintenant" : "Compris"}
      </button>
      {natif && (
        <button
          type="button"
          className="locaryn-btn-ghost"
          onClick={() => void installer().catch(echecVisible("Installation"))}
        >
          Installer
        </button>
      )}
    </section>
  );
}
