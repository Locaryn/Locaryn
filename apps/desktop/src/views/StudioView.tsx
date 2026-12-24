import { type IconName, isIconName } from "@locaryn/ui-core";
import { useEffect, useMemo, useState } from "react";
import { DynamicPluginWidget } from "../components/extensions/DynamicPluginWidget";
import {
  type ResolvedSlotContribution,
  getSlotContributions,
} from "../components/extensions/SlotRegistry";
import { ChoixReglage } from "../components/reglages/Reglage";
import type { InstalledExtension } from "../lib/core";

type Props = {
  extensions?: InstalledExtension[];
};

/**
 * Pure dynamic Studio View.
 * The host supplies only the generic Studio container and tab switcher.
 * All functional modules (Image, 3D, Music, Video, Voice, Translation, etc.)
 * are contributed dynamically by extensions via the `studio.tabs` slot.
 */
export function StudioView({ extensions = [] }: Props) {
  const [active, setActive] = useState<string>("");

  const tabs = useMemo(() => {
    const slotContributions = getSlotContributions(extensions, "studio.tabs");
    const used = new Set<string>();

    return slotContributions.flatMap((contribution) => {
      if (used.has(contribution.id)) return [];
      used.add(contribution.id);
      return [
        {
          id: contribution.id,
          label: contribution.label || contribution.id,
          icon: (isIconName(contribution.icon) ? contribution.icon : "extensions") as IconName,
          source: contribution.extensionName,
          contribution,
        },
      ];
    }) as Array<{
      id: string;
      label: string;
      icon: IconName;
      source?: string;
      contribution: ResolvedSlotContribution;
    }>;
  }, [extensions]);

  useEffect(() => {
    setActive((current) =>
      tabs.some((tab) => tab.id === current) ? current : (tabs[0]?.id ?? ""),
    );
  }, [tabs]);

  function placeholder(title: string, description: string) {
    return (
      <div className="lo-vide">
        <strong>{title}</strong>
        <p>{description}</p>
      </div>
    );
  }

  function renderContent() {
    const tab = tabs.find((candidate) => candidate.id === active);
    if (!tab) {
      return placeholder("Module introuvable", "Choisissez un module dans la liste ci-dessus.");
    }

    const providesCustomElement =
      tab.contribution.type === "custom-element" && !!tab.contribution.entry;

    if (providesCustomElement) {
      return (
        <div style={{ width: "100%" }}>
          <DynamicPluginWidget contribution={tab.contribution} />
        </div>
      );
    }

    return placeholder(
      tab.label,
      tab.source
        ? `${tab.source} déclare cet onglet mais ne fournit pas d'interface custom-element.`
        : "Module sans interface personnalisée.",
    );
  }

  if (tabs.length === 0) {
    return (
      <div className="locaryn-view-container">
        <div className="lo-page">
          <header className="lo-page-tete">
            <h2>Studio</h2>
          </header>
          <p className="lo-vide">
            Rien ici pour l'instant. Chaque extension de création installée y ajoute son atelier.
          </p>
        </div>
      </div>
    );
  }

  // Un seul module : il s'ouvre directement, sous son propre nom. Une rangée
  // d'onglets à une seule entrée n'offre aucun choix et repousse l'outil.
  const seul = tabs.length === 1;
  return (
    <div className="locaryn-view-container">
      <header className="lo-page-tete">
        <h2>{seul ? tabs[0].label : "Studio"}</h2>
        {!seul && (
          <ChoixReglage
            label="Studio"
            valeur={active}
            options={tabs.map((t) => ({ value: t.id, label: t.label, icon: t.icon }))}
            onChange={setActive}
          />
        )}
      </header>
      {renderContent()}
    </div>
  );
}
