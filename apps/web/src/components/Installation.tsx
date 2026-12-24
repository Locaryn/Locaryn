import { echecVisible } from "@locaryn/ui-core";
import { fermerInvitation, installation, installer, ouvrirInvitation } from "../lib/installation";
import { useMagasin } from "../lib/magasin";

/** `proposer` manque quand le navigateur ne sait pas installer la page. */
export function useInstallation(): { proposer?: () => void } {
  return useMagasin(installation).moyen ? { proposer: ouvrirInvitation } : {};
}

/** L'invitation à poser Locaryn sur l'écran d'accueil : en haut, sans couvrir la saisie. */
export function Installation() {
  const { moyen, ouverte } = useMagasin(installation);
  if (!ouverte || !moyen) return null;
  const natif = moyen === "natif";
  return (
    <section className="web-installer" aria-label="Installer Locaryn">
      <div>
        <strong>Installer Locaryn</strong>
        <p>
          {natif
            ? "Il s'ouvre alors en plein écran, comme une application."
            : "Touchez Partager, puis « Sur l'écran d'accueil »."}
        </p>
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
