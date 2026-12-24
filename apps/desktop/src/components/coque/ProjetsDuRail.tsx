import { Icon, type IconName } from "@locaryn/ui-core";
import { type MouseEvent, type ReactNode, useState } from "react";
import { type Project, type Session, core } from "../../lib/core";
import { confirmer, demanderTexte, informer, pickFolder } from "../../lib/dialog";
import { focusPremiereEntree, navigationMenu, useMenuUnique } from "../../lib/menuUnique";
import { echecVisible } from "../../lib/messages";
import { ecrirePressePapiers } from "../../lib/pressePapiers";
import { EntreesDeMenu } from "./MenuDeLaBarre";

type Actions = {
  onSelect: (p: Project) => void;
  onNewSession: (p: Project) => void;
  onAdd: (path: string, name: string) => void;
  onOpenSettings?: (p: Project) => void;
  onArchived?: (p: Project) => void;
};

type Props = Actions & {
  ouvert: boolean;
  onOuvrir: (ouvert: boolean) => void;
  projets: Project[];
  actif: Project | null;
  sessionsDe: (p: Project) => Session[];
  /** La ligne d'une conversation ; `ordre` sert à la sélection par Maj. */
  ligne: (s: Session, ordre: string[]) => ReactNode;
  /** Le projet qui recevrait la conversation en main. */
  cible: string | null;
};

async function ajouter(onAdd: Actions["onAdd"]): Promise<void> {
  const path = await pickFolder();
  if (!path) return;
  const dossier =
    path
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .pop() ?? "projet";
  // Annuler n'ajoute rien : `?? "projet"` créait le projet quand même.
  const saisi = await demanderTexte("Nom du projet", dossier);
  if (saisi !== null) onAdd(path, saisi.trim() || dossier);
}

async function archiver(p: Project, onArchived: Actions["onArchived"]): Promise<void> {
  const ok = await confirmer(
    `Archiver « ${p.name} » ?\n\nLe projet disparaît de la liste. Ses conversations restent sur le disque.`,
  );
  if (!ok) return;
  try {
    await core.archiveProject(p.id);
    onArchived?.(p);
  } catch (e) {
    void informer(String(e).replace(/^Error:\s*/, ""), "Archivage impossible");
  }
}

function actionsDe(p: Project, a: Actions): { nom: string; icone: IconName; faire: () => void }[] {
  const { onOpenSettings } = a;
  return [
    { nom: "Nouvelle conversation", icone: "plus", faire: () => a.onNewSession(p) },
    {
      nom: "Ouvrir le dossier",
      icone: "folder-open",
      faire: () => void core.openModelsFolder(p.path).catch(echecVisible("Ouverture du dossier")),
    },
    {
      nom: "Copier le chemin",
      icone: "copy",
      faire: () => void ecrirePressePapiers(p.path).catch(echecVisible("Copie du chemin")),
    },
    ...(onOpenSettings
      ? [
          {
            nom: "Paramètres du projet",
            icone: "settings" as const,
            faire: () => onOpenSettings(p),
          },
        ]
      : []),
    {
      nom: "Archiver le projet",
      icone: "archive",
      faire: () => void archiver(p, a.onArchived),
    },
  ];
}

type MenuPlace = ReturnType<typeof useMenuUnique<{ x: number; y: number }>>;

/** Le bouton « … » d'un projet et son menu, que le clic droit ouvre aussi. */
function MenuProjet({
  projet,
  actions,
  place,
}: { projet: Project; actions: Actions; place: MenuPlace }) {
  const { menu, ouvrir, fermer } = place;
  const basculer = (e: MouseEvent<HTMLButtonElement>) => {
    if (menu) return fermer();
    const r = e.currentTarget.getBoundingClientRect();
    ouvrir({ x: r.left, y: r.bottom + 4 });
  };
  return (
    <>
      <button
        type="button"
        className="lc-ligne-plus"
        aria-label={`Actions sur « ${projet.name} »`}
        title="Plus d'actions"
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        data-menu-trigger=""
        onClick={basculer}
      >
        <Icon name="dots-three" size={18} />
      </button>
      {menu && (
        <div
          ref={focusPremiereEntree}
          className="locaryn-ctx"
          role="menu"
          tabIndex={-1}
          style={{ top: menu.y, left: menu.x }}
          onKeyDown={navigationMenu}
        >
          <div className="locaryn-ctx-label lc-menu-chemin" data-no-translate title={projet.path}>
            {projet.path}
          </div>
          <EntreesDeMenu entrees={actionsDe(projet, actions)} fermer={fermer} />
        </div>
      )}
    </>
  );
}

/** La dernière ligne d'une liste : en ajouter une. */
function Ajout({ nom, onClick }: { nom: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" className="lc-ligne lc-discrete" onClick={onClick}>
        <Icon name="plus" size={16} />
        <span className="lc-ligne-nom">{nom}</span>
      </button>
    </li>
  );
}

/** Le nom d'un projet : un clic le déplie, un clic droit ouvre son menu. */
function NomDuProjet({
  projet,
  deplie,
  vise,
  compte,
  onClick,
  onMenu,
}: {
  projet: Project;
  deplie: boolean;
  /** Il recevrait la conversation en main. */
  vise: boolean;
  compte: number;
  onClick: () => void;
  onMenu: MenuPlace["ouvrir"];
}) {
  return (
    <button
      type="button"
      className={`lc-ligne${vise ? " is-cible" : ""}`}
      title={projet.path}
      aria-expanded={deplie}
      data-drop="project"
      data-drop-id={projet.id}
      onClick={onClick}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      <Icon name={deplie ? "folder-open" : "folder-simple"} size={16} />
      <span className="lc-ligne-nom" data-no-translate>
        {projet.name}
      </span>
      {compte > 0 && (
        <span className="lc-compte" data-no-translate>
          {compte}
        </span>
      )}
    </button>
  );
}

/** Un projet ; le sien ouvert montre ses conversations en retrait. */
function LigneProjet({ projet, ...p }: Props & { projet: Project }) {
  const actif = projet.id === p.actif?.id;
  const [replie, setReplie] = useState(false);
  const place = useMenuUnique<{ x: number; y: number }>();
  const sessions = p.sessionsDe(projet);
  const deplie = actif && !replie;
  return (
    <li>
      <div className="lc-session">
        <NomDuProjet
          projet={projet}
          deplie={deplie}
          vise={p.cible === projet.id}
          compte={sessions.length}
          onMenu={place.ouvrir}
          onClick={() => {
            setReplie(deplie);
            if (!actif) p.onSelect(projet);
          }}
        />
        <MenuProjet projet={projet} actions={p} place={place} />
      </div>
      {deplie && (
        <ul className="lc-liste lc-retrait">
          {sessions.map((s) =>
            p.ligne(
              s,
              sessions.map((x) => x.id),
            ),
          )}
          <Ajout nom="Nouvelle conversation" onClick={() => p.onNewSession(projet)} />
        </ul>
      )}
    </li>
  );
}

/** Les projets, repliés sous une ligne : toujours là, jamais encombrants. */
export function ProjetsDuRail(props: Props) {
  const { ouvert, onOuvrir, projets, onAdd } = props;
  return (
    <section className="lc-projets">
      <button
        type="button"
        className="lc-ligne"
        aria-expanded={ouvert}
        onClick={() => onOuvrir(!ouvert)}
      >
        <Icon name="folder-simple" size={18} />
        <span className="lc-ligne-nom">Projets</span>
        <span className="lc-chevron">
          <Icon name="caret-right" size={14} />
        </span>
      </button>
      {ouvert && (
        <ul className="lc-liste lc-retrait">
          {projets.map((p) => (
            <LigneProjet key={p.id} {...props} projet={p} />
          ))}
          <Ajout nom="Ajouter un projet" onClick={() => void ajouter(onAdd)} />
        </ul>
      )}
    </section>
  );
}
