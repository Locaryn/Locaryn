import { afficherMessage, echecVisible } from "@locaryn/ui-core";
import { useCallback, useState } from "react";
import { type MarketplaceDownload, type ModelPullProgress, api } from "../lib/core";
import { notifyModelDownloaded } from "../lib/notifications";

/** Un modèle qui descend sur le serveur. */
export type EnDescente = { source: string; nom: string; avancement: ModelPullProgress | null };

/** Télécharger un modèle à la fois sur le serveur, et suivre où il en est. */
export function useTelechargement(apres: () => Promise<void>) {
  const [encours, setEncours] = useState<EnDescente | null>(null);

  const telecharger = useCallback(
    async (source: string, nom: string, compagnons?: MarketplaceDownload[]) => {
      setEncours({ source, nom, avancement: null });
      try {
        await api.pullModel(
          source,
          (avancement) => setEncours({ source, nom, avancement }),
          compagnons,
        );
        afficherMessage(`${nom} est installé`, "success");
        notifyModelDownloaded(nom);
        await apres();
      } catch (e) {
        echecVisible(`Téléchargement de ${nom}`)(e);
      } finally {
        setEncours(null);
      }
    },
    [apres],
  );
  return { encours, telecharger };
}

export type Telechargement = ReturnType<typeof useTelechargement>;
