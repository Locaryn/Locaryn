import { GroupeReglages, LigneReglage, echecVisible } from "@locaryn/ui-core";
import { useState } from "react";
import { api } from "../lib/api";
import { rechargerColonne } from "../lib/conversations";
import { useLecture } from "../lib/lecture";
import { jour } from "../lib/temps";
import type { Conversation } from "../lib/types";
import { Confirmation } from "./Fenetre";
import { MenuActions, Page } from "./Page";

/** Les conversations rangées : les relire, les remettre en place, les supprimer. */
export function Archives({ onOuvrir }: { onOuvrir: (id: string) => void }) {
  const { donnees, erreur, relire } = useLecture(api.listArchived);
  const [aSupprimer, setASupprimer] = useState<Conversation | null>(null);

  const agir = async (quoi: string, action: () => Promise<void>) => {
    await action().catch(echecVisible(quoi));
    await Promise.all([relire(), rechargerColonne()]);
  };
  return (
    <Page titre="Conversations archivées" aide="Elles ne sont plus dans la colonne.">
      {erreur && <p className="lo-erreur">{erreur}</p>}
      {donnees?.length === 0 && <p className="lo-vide">Aucune conversation archivée.</p>}
      <GroupeReglages>
        {donnees?.map((c) => (
          <LigneReglage
            key={c.id}
            nom={c.title}
            aide={`Dernier message : ${jour(c.last_message_at)}`}
          >
            <button
              type="button"
              className="locaryn-btn-ghost"
              onClick={() =>
                void agir("Restauration", () => api.archiveConversation(c.id, false)).then(() =>
                  onOuvrir(c.id),
                )
              }
            >
              Restaurer
            </button>
            <MenuActions
              label={`Actions sur « ${c.title} »`}
              actions={[
                { icon: "eye", label: "Lire sans restaurer", onClick: () => onOuvrir(c.id) },
                {
                  icon: "trash",
                  label: "Supprimer",
                  danger: true,
                  onClick: () => setASupprimer(c),
                },
              ]}
            />
          </LigneReglage>
        ))}
      </GroupeReglages>
      {aSupprimer && (
        <Confirmation
          titre="Supprimer la conversation ?"
          message={`« ${aSupprimer.title} » et tout ce qu'elle contient disparaissent du service.`}
          action="Supprimer"
          onConfirmer={() => agir("Suppression", () => api.deleteConversation(aSupprimer.id))}
          onFermer={() => setASupprimer(null)}
        />
      )}
    </Page>
  );
}
