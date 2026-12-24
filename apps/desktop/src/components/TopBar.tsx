import { Icon } from "@locaryn/ui-core";
import { useState } from "react";
import { useBranche } from "../hooks/useBranche";
import type { ConnectionMode, ProviderSummary } from "../lib/core";
import { useSimpleUi } from "../lib/profile";
import { openTab } from "../lib/workspace";
import { SignalerProbleme } from "./SignalerProbleme";
import { TaskCenter } from "./TaskCenter";
import { type EntreeDeMenu, MenuDeLaBarre } from "./coque/MenuDeLaBarre";
import { ExtensionSlot } from "./extensions/ExtensionSlot";

type Props = {
  /** Le chat est affiché ; les actions de conversation n'existent que là. */
  chat: boolean;
  /** Le titre de la conversation ou de l'écran ouvert. */
  titre: string;
  sessionId: string | null;
  /** Une conversation libre a son propre dépôt, que personne n'a demandé. */
  dansUnProjet: boolean;
  mode: ConnectionMode;
  demo: boolean;
  provider: ProviderSummary | null;
  ephemere: boolean;
  /** La colonne est repliée : la barre porte de quoi la rouvrir. */
  replie: boolean;
  espaceOuvert: boolean;
  terminalOuvert: boolean;
  onDeplier: () => void;
  onEspace: () => void;
  onTerminal: () => void;
  onParametresModele: () => void;
  /** Les réglages propres au chat : performance, permissions. */
  onReglagesDuChat: () => void;
  /** Ouvrir une conversation éphémère, ou en sortir. */
  onEphemere: () => void;
  onAnnulerTelechargement: () => void;
};

/** Ce que le menu propose pour la conversation affichée. */
function actionsDuChat(p: Props, simple: boolean): EntreeDeMenu[] {
  const expert: EntreeDeMenu[] = [
    {
      nom: p.terminalOuvert ? "Masquer le terminal" : "Terminal et journaux",
      icone: "terminal-window",
      faire: p.onTerminal,
    },
    { nom: "Paramètres de génération", icone: "sliders", faire: p.onParametresModele },
  ];
  return [
    ...(simple
      ? [{ nom: "Espace de travail", icone: "sidebar-simple" as const, faire: p.onEspace }]
      : expert),
    { nom: "Réglages de la conversation", icone: "shield-check", faire: p.onReglagesDuChat },
    {
      nom: p.ephemere ? "Quitter la conversation éphémère" : "Conversation éphémère",
      icone: "private",
      faire: p.onEphemere,
    },
  ];
}

/** Travailler sur un autre ordinateur se rappelle ; sur le sien, rien à dire. */
function ServeurDistant({ provider }: { provider: ProviderSummary | null }) {
  return (
    <span className="lc-distant" title={provider?.endpoint ?? "Serveur distant"}>
      <i className="la-pt" data-etat={provider ? "fini" : "attente"} aria-hidden="true" />
      <span className="lc-large">Serveur distant</span>
    </span>
  );
}

/** La branche du dossier : un clic montre ce qui a changé. */
function Branche({ nom }: { nom: string }) {
  return (
    <button
      type="button"
      className="lc-branche"
      title="Voir les modifications"
      onClick={() => openTab("changes")}
    >
      <Icon name="git-branch" size={14} />
      <span className="lc-large" data-no-translate>
        {nom}
      </span>
    </button>
  );
}

function BoutonEspace({ ouvert, onClick }: { ouvert: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`lw-icon-btn lc-espace${ouvert ? " lw-icon-btn-active" : ""}`}
      title="Espace de travail"
      aria-label="Ouvrir l'espace de travail : navigateur, fichiers, terminal, modifications"
      aria-pressed={ouvert}
      onClick={onClick}
    >
      <Icon name="sidebar-simple" size={18} />
    </button>
  );
}

/**
 * La barre du haut : le titre à gauche ; à droite, la branche, l'activité en
 * cours, le panneau de travail et un menu pour le reste.
 */
export function TopBar(props: Props) {
  const { chat, titre, demo, mode, provider, replie, espaceOuvert } = props;
  const simple = useSimpleUi();
  const branche = useBranche(props.sessionId, chat && !simple && props.dansUnProjet);
  const [activite, setActivite] = useState(false);
  const [probleme, setProbleme] = useState(false);

  return (
    <header className="lc-barre">
      {replie && (
        <button
          type="button"
          className="lw-icon-btn"
          title="Afficher la colonne"
          aria-label="Afficher la colonne"
          onClick={props.onDeplier}
        >
          <Icon name="sidebar-simple" size={18} />
        </button>
      )}
      <h1 className="lc-titre" title={titre}>
        {titre}
      </h1>
      {demo && <span className="lc-demo lc-large">Démo</span>}

      <div className="lc-actions">
        {chat && mode === "remote" && <ServeurDistant provider={provider} />}
        {branche && <Branche nom={branche} />}
        {/* Les actions ajoutées par les extensions. */}
        {chat && <ExtensionSlot name="topbar.actions" />}
        <TaskCenter
          ouvert={activite}
          onOuvrir={setActivite}
          onAnnulerTelechargement={props.onAnnulerTelechargement}
        />
        {chat && !simple && <BoutonEspace ouvert={espaceOuvert} onClick={props.onEspace} />}
        <MenuDeLaBarre
          groupes={[
            chat ? actionsDuChat(props, simple) : [],
            [
              { nom: "Activité", icone: "bell", faire: () => setActivite(true) },
              { nom: "J'ai un problème", icone: "question", faire: () => setProbleme(true) },
            ],
          ]}
        />
      </div>
      <SignalerProbleme ouvert={probleme} onFermer={() => setProbleme(false)} />
    </header>
  );
}
