import { Icon } from "@locaryn/ui-core";
import { useEffect, useMemo, useState } from "react";
import type { InstalledExtension } from "../../lib/core";
import { useSimpleUi } from "../../lib/profile";
import { visibleNavItems } from "../NavDrawer";

/** Les libellés courts : la colonne est étroite. Ce qui n'est pas ici garde
 *  celui de sa destination. */
const COURTS: Record<string, string> = {
  studio: "Studio",
  installed: "Modèles",
  extensions: "Morphs",
  settings: "Réglages",
};

/**
 * Ce que la colonne ne montre pas : le compte vit dans les réglages, le chat
 * s'ouvre par ses conversations, et le catalogue de modèles par l'écran
 * « Modèles », qui porte déjà son bouton.
 */
const ABSENTES = new Set(["account", "chat", "models"]);

/** En interface simplifiée, ces écrans passent dans les paramètres avancés. */
const ABSENTES_SIMPLE = new Set(["installed", "extensions"]);

const CLE_VUES = "locaryn.rail.seen.v1";
const ECLAT_MS = 1800;

function lireVues(): Set<string> | null {
  try {
    const brut = localStorage.getItem(CLE_VUES);
    return brut ? new Set(JSON.parse(brut) as string[]) : null;
  } catch (e) {
    console.warn("[Colonne] destinations déjà vues illisibles :", e);
    return null;
  }
}

function ecrireVues(ids: Set<string>): void {
  try {
    localStorage.setItem(CLE_VUES, JSON.stringify([...ids]));
  } catch (e) {
    console.warn("[Colonne] destinations vues non enregistrées :", e);
  }
}

/**
 * Les destinations qui viennent d'apparaître.
 *
 * Une extension installée depuis une conversation ajoute un écran sans que la
 * personne regarde la colonne : la nouvelle entrée éclate une fois pour se
 * faire remarquer. Au tout premier lancement, rien n'éclate.
 */
function useNouvelles(ids: string[]): ReadonlySet<string> {
  const [eclat, setEclat] = useState<ReadonlySet<string>>(new Set());
  const cle = ids.join("|");
  useEffect(() => {
    const presentes = cle ? cle.split("|") : [];
    const vues = lireVues();
    if (!vues) {
      ecrireVues(new Set(presentes));
      return;
    }
    const neuves = presentes.filter((id) => !vues.has(id));
    if (neuves.length === 0) return;
    ecrireVues(new Set([...vues, ...neuves]));
    setEclat(new Set(neuves));
    const t = window.setTimeout(() => setEclat(new Set()), ECLAT_MS);
    return () => window.clearTimeout(t);
  }, [cle]);
  return eclat;
}

type Props = {
  activeView?: string;
  onSelectView: (view: string) => void;
  activeCapabilities: string[];
  extensions: InstalledExtension[];
};

/** Les autres écrans, au pied de la colonne : les natifs, puis ceux qu'une
 *  extension déclare. */
export function Destinations({ activeView, onSelectView, activeCapabilities, extensions }: Props) {
  const simple = useSimpleUi();
  const destinations = useMemo(
    () => visibleNavItems(activeCapabilities, extensions),
    [activeCapabilities, extensions],
  );
  const eclat = useNouvelles(destinations.map((d) => d.id));
  // Le catalogue s'ouvre depuis « Modèles », qui reste donc la page courante.
  const courante = activeView === "models" ? "installed" : activeView;
  return (
    <nav className="lc-destinations" aria-label="Destinations">
      {destinations
        .filter((d) => !ABSENTES.has(d.id) && !(simple && ABSENTES_SIMPLE.has(d.id)))
        .map((d) => (
          <button
            key={d.id}
            type="button"
            className={`lc-ligne${courante === d.id ? " is-actif" : ""}${
              eclat.has(d.id) ? " lc-eclat" : ""
            }`}
            aria-current={courante === d.id ? "page" : undefined}
            title={d.desc}
            onClick={() => onSelectView(d.id)}
          >
            <Icon name={d.icon} size={18} />
            <span className="lc-ligne-nom">{COURTS[d.id] ?? d.label}</span>
          </button>
        ))}
    </nav>
  );
}
