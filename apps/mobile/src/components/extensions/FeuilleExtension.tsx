import {
  GroupeReglages,
  LigneBascule,
  LigneReglage,
  LoSpinner,
  capabilityLabel,
} from "@locaryn/ui-core";
import { useState } from "react";
import { type PermissionDemandee, type PhoneExtension, api } from "../../lib/core";
import { ecosysteme } from "../../lib/ecosystemes";
import { Confirmation } from "../Confirmation";
import { Feuille } from "../Feuille";
import { LigneMenu } from "../Lignes";

/** Les permissions, dites comme une personne les comprend. */
const PERMISSIONS: Record<string, string> = {
  shell: "Lancer des programmes",
  files_read: "Lire des fichiers",
  files_write: "Écrire des fichiers",
  network: "Accéder au réseau",
  extensions: "Gérer les morphs",
  mcp: "Démarrer ses connecteurs (MCP)",
  preview: "Ouvrir des aperçus",
  lsp: "Analyser le code (LSP)",
  env: "Lire les variables d'environnement",
};

function Permissions({ liste, active }: { liste: PermissionDemandee[]; active: boolean }) {
  return (
    <GroupeReglages titre={active ? "Ce qu'elle peut faire" : "Ce qu'elle demande"}>
      {liste.length === 0 && <p className="lo-vide">Aucune permission particulière.</p>}
      {liste.map((p) => (
        <LigneReglage
          key={p.permission}
          nom={PERMISSIONS[p.permission] ?? p.permission}
          aide={p.reason}
        >
          {active && (
            <span className="lo-regle-aide">{p.granted ? "Accordée" : "Non accordée"}</span>
          )}
        </LigneReglage>
      ))}
    </GroupeReglages>
  );
}

type Props = {
  extension: PhoneExtension;
  occupe: boolean;
  /** Appliquer un changement, puis relire la liste. */
  onAgir: (geste: () => Promise<unknown>) => Promise<void>;
  onFermer: () => void;
};

/** Une extension : ce qu'elle apporte, ce qu'elle peut faire, l'éteindre. */
export function FeuilleExtension({ extension, occupe, onAgir, onFermer }: Props) {
  const [retirer, setRetirer] = useState(false);
  const { name, enabled, description, capabilities, version } = extension;
  const nom = extension.display_name || name;

  if (retirer) {
    return (
      <Confirmation
        titre={`Supprimer ${nom} ?`}
        texte="Ses outils et ses écrans disparaissent de tous vos appareils, avec ses réglages."
        action="Supprimer"
        onConfirmer={() => onAgir(() => api.removeExtension(name))}
        onFermer={onFermer}
        onRetour={() => setRetirer(false)}
      />
    );
  }
  return (
    <Feuille
      titre={nom}
      precision={[`Version ${version}`, ecosysteme(extension.ecosystem)].filter(Boolean).join(", ")}
      onFermer={onFermer}
      pied={
        !enabled && (
          <button
            type="button"
            className="locaryn-btn-primary"
            disabled={occupe}
            onClick={() => void onAgir(() => api.activateExtension(name))}
          >
            {occupe && <LoSpinner size="sm" />}
            Autoriser et activer
          </button>
        )
      }
    >
      {description && <p className="lm-texte">{description}</p>}
      {capabilities.length > 0 && (
        <p className="lm-texte">Apporte : {capabilities.map(capabilityLabel).join(", ")}.</p>
      )}
      {enabled && (
        <LigneBascule
          nom="Actif"
          aide="Éteint, il garde ses réglages."
          actif
          disabled={occupe}
          onChange={() => void onAgir(() => api.setExtensionEnabled(name, false))}
        />
      )}
      <Permissions liste={extension.permissions ?? []} active={enabled} />
      <LigneMenu icone="trash" nom="Supprimer" ton="danger" onClick={() => setRetirer(true)} />
    </Feuille>
  );
}
