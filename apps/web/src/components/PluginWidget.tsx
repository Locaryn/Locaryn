import { LoProgress, texteErreur } from "@locaryn/ui-core";
import { useEffect, useRef, useState } from "react";
import type { ContributionWeb } from "../lib/extensions";
import { lancerInterface } from "../lib/pont";

/** L'interface qu'une extension apporte, dessinée par elle. */
export function PluginWidget({ contribution }: { contribution: ContributionWeb }) {
  const cadre = useRef<HTMLDivElement>(null);
  const [etat, setEtat] = useState<"lecture" | "pret" | { erreur: string }>("lecture");
  const { extensionId, entry, label, id } = contribution;
  const balise = contribution.tag?.toLowerCase();

  useEffect(() => {
    let parti = false;
    const poser = async () => {
      if (!balise || !entry) throw new Error("elle ne déclare pas de composant.");
      await lancerInterface(extensionId, entry);
      if (!customElements.get(balise)) throw new Error("elle n'a pas créé son composant.");
      if (parti || !cadre.current) return;
      const element = document.createElement(balise);
      // Lisible depuis CSS : `mon-panneau[data-locaryn-surface="web"] { … }`.
      element.setAttribute("data-locaryn-surface", "web");
      cadre.current.replaceChildren(element);
      setEtat("pret");
    };
    setEtat("lecture");
    poser().catch((e: unknown) => {
      if (!parti) setEtat({ erreur: texteErreur(e) });
    });
    return () => {
      parti = true;
      cadre.current?.replaceChildren();
    };
  }, [extensionId, entry, balise]);

  return (
    <>
      {etat === "lecture" && <LoProgress value={null} label="Ouverture de l'extension" />}
      {typeof etat === "object" && (
        <p className="lo-erreur">Interface de l'extension indisponible : {etat.erreur}</p>
      )}
      <div ref={cadre} className="web-extension" aria-label={label ?? id} />
    </>
  );
}
