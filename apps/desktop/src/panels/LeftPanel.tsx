import { Icon } from "@locaryn/ui-core";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ModelResidency } from "../components/ModelResidency";
import { type EtatSession, SessionRow, titreSession } from "../components/SessionRow";
import { Destinations } from "../components/coque/Destinations";
import { ProjetsDuRail } from "../components/coque/ProjetsDuRail";
import { TeteDuRail } from "../components/coque/TeteDuRail";
import type { InstalledExtension, Project, Session } from "../lib/core";
import { confirmer } from "../lib/dialog";
import { focusPremiereEntree, navigationMenu, useMenuUnique } from "../lib/menuUnique";
import {
  type CibleDepot,
  SESSION_DRAG_CANCEL,
  SESSION_DRAG_END,
  SESSION_DRAG_MOVE,
  SESSION_DRAG_START,
  type SessionDragPoint,
  type SessionDragStart,
  cibleSous,
  memeCible,
} from "../lib/sessionDrag";

type Props = {
  projects: Project[];
  /** Conversations du projet actif, conservées pour le chat et le repli. */
  sessions: Session[];
  /** Toutes les conversations, indexées par projet, pour l'arbre historique. */
  sessionsByProject?: Record<string, Session[]>;
  standaloneSessions: Session[];
  activeProject: Project | null;
  activeSession: Session | null;
  /**
   * Les conversations en pause, et celles en erreur, par identifiant.
   *
   * L'état vit au-dessus : une conversation peut attendre une réponse alors
   * qu'on regarde ailleurs, et c'est justement le cas où la pastille sert.
   */
  sessionsEnAttente?: ReadonlySet<string>;
  sessionsEnErreur?: ReadonlySet<string>;
  /** Une réponse y a fini pendant qu'on regardait ailleurs. */
  sessionsTerminees?: ReadonlySet<string>;
  /** Conversations dont le modèle travaille en ce moment. */
  sessionsEnCours?: ReadonlySet<string>;
  /** Son titre se génère en fond : la ligne montre « Nommage… ». */
  sessionsEnNommage?: ReadonlySet<string>;
  onSelectProject: (p: Project | null) => void;
  onSelectSession: (s: Session) => void;
  onNewSession: (p: Project) => void;
  onNewStandaloneChat: () => void;
  onAddProject: (path: string, name: string) => void;
  onOpenProjectSettings?: (p: Project) => void;
  /** Rangée aux archives — la liste doit la retirer. */
  onSessionArchived?: (s: Session) => void;
  /** Déplacée dans un projet — les deux listes bougent. */
  onSessionMoved?: (s: Session, projectId: string) => void;
  /** Renommée à la main. */
  onSessionRenamed?: (s: Session, title: string) => void;
  /** Renommer avec le modèle chargé, d'après le contenu de la conversation. */
  onSessionRenamedByAi?: (s: Session) => Promise<void>;
  /** Called after a project is archived so the app can refresh its list. */
  onProjectArchived?: (p: Project) => void;
  /** Une conversation a été déposée sur une autre : les réunir. */
  onSessionsMerged?: (accueil: Session, sourceId: string) => void;
  /** Replier la colonne. */
  onReplier: () => void;
  /** L'écran affiché, pour marquer la destination courante en pied de rail. */
  activeView?: string;
  /** Aller à une destination depuis le pied du rail. */
  onSelectView?: (view: string) => void;
  /** Ce que les extensions actives apportent, pour les destinations du pied. */
  activeCapabilities?: string[];
  installedExtensions?: InstalledExtension[];
};

/** L'état d'une conversation : l'erreur, puis l'attente, puis le travail. */
function etatDe(
  id: string,
  attente?: ReadonlySet<string>,
  erreur?: ReadonlySet<string>,
  terminee?: ReadonlySet<string>,
  enCours?: ReadonlySet<string>,
): EtatSession {
  if (erreur?.has(id)) return "erreur";
  if (attente?.has(id)) return "attente";
  if (enCours?.has(id)) return "en_cours";
  if (terminee?.has(id)) return "terminee";
  return null;
}

/** Sans accents ni majuscules : « ecole » trouve « École ». */
function aplati(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * La barre d'actions du mode sélection : combien sont cochées, et quoi en faire.
 *
 * Le menu « Ranger dans » est un menu du thème, pas un `<select>` natif : le
 * menu déroulant du système s'ouvre en blanc sur le thème sombre.
 */
function SelectionBar({
  count,
  total,
  projects,
  moveMenu,
  onToggleMoveMenu,
  onSelectAll,
  onNone,
  onArchive,
  onMove,
  onFinir,
}: {
  count: number;
  total: number;
  projects: { id: string; name: string }[];
  moveMenu: boolean;
  onToggleMoveMenu: () => void;
  onSelectAll: () => void;
  onNone: () => void;
  onArchive: () => void;
  onMove: (projectId: string) => void;
  onFinir: () => void;
}) {
  const none = count === 0;
  return (
    <div className="locaryn-selection-bar" role="toolbar" aria-label="Actions sur la sélection">
      <span className="locaryn-selection-count" aria-live="polite">
        {count === 0 ? "Cochez des conversations" : `${count} sélectionnée${count > 1 ? "s" : ""}`}
      </span>
      <div className="locaryn-selection-actions">
        <button
          type="button"
          className="locaryn-selection-btn"
          onClick={count === total && total > 0 ? onNone : onSelectAll}
        >
          {count === total && total > 0 ? "Aucune" : "Toutes"}
        </button>
        {projects.length > 0 && (
          <span className="locaryn-selection-move">
            <button
              type="button"
              className="locaryn-selection-btn"
              disabled={none}
              aria-haspopup="menu"
              aria-expanded={moveMenu}
              data-menu-trigger=""
              onClick={onToggleMoveMenu}
            >
              Ranger dans
            </button>
            {moveMenu && !none && (
              <div
                ref={focusPremiereEntree}
                className="locaryn-selection-menu"
                role="menu"
                tabIndex={-1}
                onKeyDown={navigationMenu}
              >
                {projects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="menuitem"
                    className="locaryn-ctx-item"
                    onClick={() => onMove(p.id)}
                  >
                    <Icon name="project" size={13} />
                    <span className="locaryn-selection-menu-label">{p.name}</span>
                  </button>
                ))}
              </div>
            )}
          </span>
        )}
        <button
          type="button"
          className="locaryn-selection-btn locaryn-selection-btn-danger"
          disabled={none}
          onClick={onArchive}
        >
          Archiver
        </button>
        <button type="button" className="locaryn-selection-btn" onClick={onFinir}>
          Terminer
        </button>
      </div>
    </div>
  );
}

export function LeftPanel({
  projects,
  sessions,
  sessionsByProject,
  standaloneSessions,
  activeProject,
  activeSession,
  sessionsEnAttente,
  sessionsEnErreur,
  sessionsTerminees,
  sessionsEnCours,
  sessionsEnNommage,
  onSelectProject,
  onSelectSession,
  onNewSession,
  onNewStandaloneChat,
  onAddProject,
  onOpenProjectSettings,
  onProjectArchived,
  onSessionsMerged,
  onSessionArchived,
  onSessionMoved,
  onSessionRenamed,
  onSessionRenamedByAi,
  activeView,
  onSelectView,
  onReplier,
  activeCapabilities = [],
  installedExtensions = [],
}: Props) {
  /** Les projets sont-ils dépliés ? Retenu d'une session à l'autre. */
  const [projetsOuverts, setProjetsOuverts] = useState(() => {
    try {
      return localStorage.getItem("locaryn-history-mode") === "projects";
    } catch (e) {
      console.warn("[Colonne] projets dépliés non retrouvés :", e);
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("locaryn-history-mode", projetsOuverts ? "projects" : "chats");
    } catch (e) {
      console.warn("[Colonne] projets dépliés non retenus :", e);
    }
  }, [projetsOuverts]);
  /** Ce qu'on cherche dans les titres ; `null` quand la recherche est fermée. */
  const [recherche, setRecherche] = useState<string | null>(null);

  /**
   * La conversation qui s'en va, le temps de l'animation.
   *
   * Sans ce délai, une conversation archivée disparaît d'un coup et on ne sait
   * pas ce qui vient de partir. Deux cents millisecondes suffisent à voir le
   * mouvement sans avoir à l'attendre.
   */
  const [leaving, setLeaving] = useState<string | null>(null);
  /** La conversation en main, s'il y en a une : le bouton « Nouveau » devient
   *  alors la corbeille, et sa ligne se referme dans la liste. */
  const [drag, setDrag] = useState<{ id: string; label: string } | null>(null);
  /** Ce qui recevrait la conversation si on la lâchait maintenant. */
  const [target, setTarget] = useState<CibleDepot | null>(null);
  const targetRef = useRef<CibleDepot | null>(null);
  /** Le fantôme suit le curseur sans repasser par React à chaque mouvement. */
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const isDraggingSession = drag !== null;
  const overBin = target?.kind === "archive";
  const overProject = target?.kind === "project" ? target.id : null;

  // Les rappels du geste lisent les listes au moment du lâcher, pas celles du
  // départ : une conversation peut arriver entre-temps.
  const dropRef = useRef<(id: string, cible: CibleDepot) => void>(() => {});

  useEffect(() => {
    const placer = (x: number, y: number) => {
      const g = ghostRef.current;
      if (g) g.style.transform = `translate(${x + 14}px, ${y + 10}px)`;
    };
    const viser = (x: number, y: number) => {
      const cible = cibleSous(x, y);
      if (!memeCible(cible, targetRef.current)) {
        targetRef.current = cible;
        setTarget(cible);
      }
    };
    const fin = () => {
      targetRef.current = null;
      setTarget(null);
      setDrag(null);
    };
    const onStart = (e: Event) => {
      const { id, label, x, y } = (e as CustomEvent<SessionDragStart>).detail;
      setDrag({ id, label });
      // Le fantôme naît au rendu suivant : on le place dès qu'il existe.
      requestAnimationFrame(() => placer(x, y));
    };
    const onMove = (e: Event) => {
      const { x, y } = (e as CustomEvent<SessionDragPoint>).detail;
      placer(x, y);
      viser(x, y);
    };
    const onEnd = (e: Event) => {
      const { x, y } = (e as CustomEvent<SessionDragPoint>).detail;
      const cible = cibleSous(x, y);
      const id = draggedRef.current;
      fin();
      if (id && cible) dropRef.current(id, cible);
    };

    window.addEventListener(SESSION_DRAG_START, onStart);
    window.addEventListener(SESSION_DRAG_MOVE, onMove);
    window.addEventListener(SESSION_DRAG_END, onEnd);
    window.addEventListener(SESSION_DRAG_CANCEL, fin);
    return () => {
      window.removeEventListener(SESSION_DRAG_START, onStart);
      window.removeEventListener(SESSION_DRAG_MOVE, onMove);
      window.removeEventListener(SESSION_DRAG_END, onEnd);
      window.removeEventListener(SESSION_DRAG_CANCEL, fin);
    };
  }, []);
  const draggedRef = useRef<string | null>(null);
  draggedRef.current = drag?.id ?? null;

  /**
   * La sélection multiple : cocher plusieurs conversations pour les archiver ou
   * les ranger d'un coup. Les identifiants sont ceux de toutes les listes — une
   * conversation n'est jamais dans deux à la fois.
   */
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const {
    menu: moveMenu,
    ouvrir: ouvrirRangement,
    fermer: fermerRangement,
  } = useMenuUnique<true>();
  /** La dernière case touchée, point de départ d'une sélection par Maj+clic. */
  const anchorRef = useRef<string | null>(null);

  const exitSelection = useCallback(() => {
    setSelecting(false);
    setSelected(new Set());
    fermerRangement();
    anchorRef.current = null;
  }, [fermerRangement]);

  /** Coche ou décoche `id`, ou tout l'intervalle depuis la dernière case. */
  function toggleSelect(id: string, order: string[], range: boolean) {
    setSelecting(true);
    // Le point de départ se lit ici, pas dans la fonction de mise à jour : elle
    // s'exécute plus tard, quand l'ancre a déjà été remplacée par `id`, et
    // l'intervalle se réduirait à la seule case touchée.
    const anchor = anchorRef.current;
    setSelected((prev) => {
      const next = new Set(prev);
      const from = anchor ? order.indexOf(anchor) : -1;
      const to = order.indexOf(id);
      if (range && from >= 0 && to >= 0) {
        const [a, b] = from < to ? [from, to] : [to, from];
        for (const x of order.slice(a, b + 1)) next.add(x);
      } else if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    anchorRef.current = id;
  }

  useEffect(() => {
    if (!selecting) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      exitSelection();
    };
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [selecting, exitSelection]);

  function selectedSessions(): Session[] {
    return allKnownSessions.filter((s) => selected.has(s.id));
  }

  async function archiveSelected() {
    const list = selectedSessions();
    if (list.length === 0) return;
    if (
      list.length > 1 &&
      !(await confirmer(
        `Archiver ${list.length} conversations ?\n\nElles quittent la liste mais restent dans les archives.`,
      ))
    ) {
      return;
    }
    for (const s of list) onSessionArchived?.(s);
    exitSelection();
  }

  function moveSelected(projectId: string) {
    for (const s of selectedSessions()) {
      if (s.project_id !== projectId) onSessionMoved?.(s, projectId);
    }
    exitSelection();
  }

  function partirPuis(s: Session, action: () => void) {
    setLeaving(s.id);
    window.setTimeout(() => {
      setLeaving(null);
      action();
    }, 200);
  }

  /** La conversation `id` a été lâchée sur `cible`. Elle part en s'animant ;
   *  lâchée ailleurs, elle n'arrive jamais ici et reprend sa place. */
  dropRef.current = (id, cible) => {
    const s = allKnownSessions.find((x) => x.id === id);
    if (!s) return;
    if (cible.kind === "archive") {
      partirPuis(s, () => onSessionArchived?.(s));
    } else if (cible.kind === "project") {
      if (s.project_id !== cible.id) partirPuis(s, () => onSessionMoved?.(s, cible.id));
    } else if (cible.id !== s.id && onSessionsMerged) {
      const dest = allKnownSessions.find((x) => x.id === cible.id);
      if (dest) partirPuis(s, () => onSessionsMerged(dest, s.id));
    }
  };

  // Les menus de déplacement doivent voir les conversations de tous les
  // groupes, pas seulement celles du projet actuellement ouvert.
  const allKnownSessions = Array.from(
    new Map(
      [...standaloneSessions, ...Object.values(sessionsByProject ?? {}).flat(), ...sessions]
        .filter((s) => !s.ephemeral)
        .map((s) => [s.id, s]),
    ).values(),
  );

  const libres = standaloneSessions.filter((s) => !s.ephemeral);
  const sessionsDe = (p: Project): Session[] =>
    (sessionsByProject?.[p.id] ?? (p.id === activeProject?.id ? sessions : [])).filter(
      (s) => !s.ephemeral,
    );
  const cherche = aplati(recherche?.trim() ?? "");
  // Une recherche regarde partout : la conversation peut être dans un projet replié.
  const trouvees = cherche
    ? allKnownSessions.filter((s) => aplati(titreSession(s)).includes(cherche))
    : libres;
  const nomDuProjet = new Map(projects.map((p) => [p.id, p.name]));
  const rangements = projects.map((p) => ({ id: p.id, name: p.name }));

  const ligne = (s: Session, ordre: string[]) => (
    <SessionRow
      key={s.id}
      session={s}
      label={titreSession(s)}
      projet={cherche ? nomDuProjet.get(s.project_id) : undefined}
      active={activeView === "chat" && activeSession?.id === s.id}
      etat={etatDe(s.id, sessionsEnAttente, sessionsEnErreur, sessionsTerminees, sessionsEnCours)}
      nommageEnFond={sessionsEnNommage?.has(s.id) ?? false}
      leaving={leaving === s.id}
      projects={rangements}
      onSelect={() => onSelectSession(s)}
      onRename={(t) => onSessionRenamed?.(s, t)}
      onRenameAi={onSessionRenamedByAi ? () => onSessionRenamedByAi(s) : undefined}
      onArchive={() => partirPuis(s, () => onSessionArchived?.(s))}
      onMove={(pid) => partirPuis(s, () => onSessionMoved?.(s, pid))}
      acceptsMerge={Boolean(onSessionsMerged)}
      dragging={drag?.id === s.id}
      dropHot={target?.kind === "merge" && target.id === s.id}
      selecting={selecting}
      selected={selected.has(s.id)}
      onToggleSelect={(range) => toggleSelect(s.id, ordre, range)}
    />
  );
  const ordre = trouvees.map((s) => s.id);

  return (
    <aside className="lc-rail">
      <TeteDuRail
        recherche={recherche}
        onRecherche={setRecherche}
        onAccueil={() => onSelectView?.("chat")}
        onReplier={onReplier}
      />

      {/* Une conversation en main : la première ligne devient la corbeille. */}
      {isDraggingSession ? (
        <div className={`lc-ligne lc-corbeille${overBin ? " is-cible" : ""}`} data-drop="archive">
          <Icon name="archive" size={18} />
          <span className="lc-ligne-nom">Déposer ici pour archiver</span>
        </div>
      ) : (
        <button type="button" className="lc-ligne lc-nouvelle" onClick={onNewStandaloneChat}>
          <Icon name="plus" size={18} />
          <span className="lc-ligne-nom">Nouvelle conversation</span>
        </button>
      )}

      {selecting && (
        <SelectionBar
          count={selected.size}
          total={trouvees.length}
          projects={rangements}
          moveMenu={moveMenu !== null}
          onToggleMoveMenu={() => (moveMenu ? fermerRangement() : ouvrirRangement(true))}
          onSelectAll={() => setSelected(new Set(ordre))}
          onNone={() => setSelected(new Set())}
          onArchive={archiveSelected}
          onMove={moveSelected}
          onFinir={exitSelection}
        />
      )}

      <div className="lc-defile">
        {!cherche && (
          <ProjetsDuRail
            ouvert={projetsOuverts || isDraggingSession}
            onOuvrir={setProjetsOuverts}
            projets={projects}
            actif={activeProject}
            sessionsDe={sessionsDe}
            ligne={ligne}
            cible={overProject}
            onSelect={onSelectProject}
            onNewSession={onNewSession}
            onAdd={onAddProject}
            onOpenSettings={onOpenProjectSettings}
            onArchived={onProjectArchived}
          />
        )}
        <ul className="lc-liste" aria-label="Conversations">
          {trouvees.map((s) => ligne(s, ordre))}
        </ul>
        {trouvees.length === 0 && (
          <p className="lc-vide">
            {cherche ? "Aucun titre ne correspond." : "Aucune conversation"}
          </p>
        )}
      </div>

      {onSelectView && (
        <Destinations
          activeView={activeView}
          onSelectView={onSelectView}
          activeCapabilities={activeCapabilities}
          extensions={installedExtensions}
        />
      )}
      <ModelResidency />

      {/* Le fantôme de la conversation en main, sous le curseur. Rendu dans
          <body> : la colonne coupe ce qui dépasse d'elle. */}
      {drag &&
        createPortal(
          <div
            ref={ghostRef}
            className={`locaryn-drag-ghost${target ? " locaryn-drag-ghost-hot" : ""}`}
            aria-hidden="true"
          >
            <span className="locaryn-drag-ghost-label">{drag.label}</span>
          </div>,
          document.body,
        )}
    </aside>
  );
}
