import { ChoixReglage } from "@locaryn/ui-core";
import { useMemo, useState } from "react";
import type { PhoneExtension } from "../lib/core";
import { Screen } from "./Screen";
import { DynamicPluginWidget } from "./extensions/DynamicPluginWidget";
import { OutilExtension } from "./extensions/OutilExtension";
import { type ResolvedSlotContribution, getSlotContributions } from "./extensions/SlotRegistry";
import { Voix } from "./studio/Voix";

const VOIX = "audio";

/** L'atelier qu'une extension dessine, ou à défaut son outil. */
function Atelier({ apport }: { apport: ResolvedSlotContribution }) {
  if (apport.type === "custom-element" || apport.type === "script") {
    return <DynamicPluginWidget contribution={apport} panneau />;
  }
  const { id, label, icon, value, extensionName } = apport;
  return (
    <>
      <p className="lm-texte">Apporté par {extensionName}.</p>
      <OutilExtension key={id} outils={[{ id, label: label || id, icon, value: value || id }]} />
    </>
  );
}

type Props = { onBack: () => void; extensions: PhoneExtension[] };

/** Créer hors d'une conversation : la voix, et ce que les extensions ajoutent. */
export function Studio({ onBack, extensions }: Props) {
  const ateliers = useMemo(() => {
    const vus = new Set([VOIX]);
    return getSlotContributions(extensions, "studio.tabs").filter((c) => {
      const neuf = !vus.has(c.id);
      vus.add(c.id);
      return neuf;
    });
  }, [extensions]);
  const [choisi, setChoisi] = useState(VOIX);
  const apport = ateliers.find((a) => a.id === choisi);

  return (
    <Screen title="Studio" onBack={onBack}>
      {ateliers.length > 0 && (
        <div className="lm-onglets">
          <ChoixReglage
            label="Atelier"
            valeur={apport ? choisi : VOIX}
            options={[
              { value: VOIX, label: "Voix" },
              ...ateliers.map((a) => ({ value: a.id, label: a.label || a.id })),
            ]}
            onChange={setChoisi}
          />
        </div>
      )}
      {apport ? <Atelier apport={apport} /> : <Voix />}
    </Screen>
  );
}
