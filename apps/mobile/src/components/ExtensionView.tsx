import { capabilityLabel } from "@locaryn/ui-core";
import type { PhoneExtension } from "../lib/core";
import { Screen } from "./Screen";
import { DynamicPluginWidget } from "./extensions/DynamicPluginWidget";
import { OutilExtension } from "./extensions/OutilExtension";
import { getSlotContributions } from "./extensions/SlotRegistry";

type Props = {
  /** L'identifiant de l'écran, tel que l'extension le déclare. */
  ecran: string;
  extensions: PhoneExtension[];
  onBack: () => void;
  onNavigate: (destination: string) => void;
  onOpenChat: (texte: string) => void;
};

/** L'écran d'une extension : celui qu'elle dessine, sinon ses outils. */
export function ExtensionView({ ecran, extensions, onBack, onNavigate, onOpenChat }: Props) {
  const apport = getSlotContributions(extensions, "nav.drawer").find((c) => c.id === ecran);
  const extension = extensions.find((e) => e.name === (apport?.extensionId ?? ecran));
  const titre = apport?.label ?? extension?.display_name ?? ecran;

  if (!extension) {
    return (
      <Screen title={titre} onBack={onBack}>
        <p className="lo-vide">Cette extension n'est plus active sur le serveur.</p>
      </Screen>
    );
  }
  if (apport?.type === "custom-element" || apport?.type === "script") {
    return (
      <Screen title={titre} onBack={onBack}>
        <DynamicPluginWidget contribution={apport} context={{ onNavigate }} panneau />
      </Screen>
    );
  }
  const nom = extension.display_name || extension.name;
  const outils = (extension.ui?.composer_actions ?? []).filter((a) => a.action === "tool");
  return (
    <Screen title={titre} onBack={onBack}>
      {extension.description && <p className="lm-texte">{extension.description}</p>}
      <p className="lm-texte">
        {[`Version ${extension.version}`, ...extension.capabilities.map(capabilityLabel)].join(
          ", ",
        )}
      </p>
      {outils.length > 0 && <OutilExtension outils={outils} onOpenChat={onOpenChat} />}
      <button
        type="button"
        className="lm-lien"
        onClick={() => onOpenChat(`Utiliser l'extension ${nom} : `)}
      >
        Ouvrir dans la conversation
      </button>
    </Screen>
  );
}
