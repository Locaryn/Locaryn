import { Icon } from "@locaryn/ui-core";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Session } from "../lib/core";
import {
  focusPremiereEntree,
  garderDansLaFenetre,
  navigationMenu,
  useMenuUnique,
} from "../lib/menuUnique";
import { clicApresGlisser, suivreAppui } from "../lib/sessionDrag";

/** La pastille d'une conversation dans la liste. */
export type EtatSession = "attente" | "erreur" | "en_cours" | "terminee" | null;

const PASTILLES: Record<Exclude<EtatSession, null>, string> = {
  attente: "En pause : le modèle attend votre réponse",
  erreur: "Quelque chose est cassé dans cette conversation",
  en_cours: "Le modèle travaille dans cette conversation",
  terminee: "Une réponse est arrivée pendant que vous étiez ailleurs",
};

/** Le titre d'une conversation ; sans titre, le moment où elle a commencé. */
export function titreSession(s: Session): string {
  if (s.title) return s.title;
  const d = new Date(s.created_at);
  return `Conversation du ${d.toLocaleDateString()} à ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

type Props = {
  session: Session;
  label: string;
  active: boolean;
  /** Le projet où elle est rangée, quand la liste mélange les projets. */
  projet?: string;
  /**
   * Ce que cette conversation attend, s'il y a quelque chose.
   *
   * `attente` : le modèle est en pause, il attend une réponse — c'est la seule
   * chose qui débloque le travail, et c'est pour cela qu'on la voit depuis la
   * liste plutôt qu'en ouvrant la conversation. `erreur` : quelque chose est
   * cassé et demande une action, pas une réponse. `terminee` : une réponse a
   * fini pendant qu'on regardait une autre conversation.
   */
  etat?: EtatSession;
  onSelect: () => void;
  onRename: (title: string) => void;
  /** Renommer avec le modèle chargé. Absent : l'action ne s'affiche pas. */
  onRenameAi?: () => Promise<void>;
  /** Le titre se génère en fond après le premier message : « Nommage… » s'affiche. */
  nommageEnFond?: boolean;
  onArchive: () => void;
  /** Projets où la ranger. Vide : l'action ne s'affiche pas. */
  projects: { id: string; name: string }[];
  onMove: (projectId: string) => void;
  /** Vrai le temps de l'animation de départ, quand elle quitte la liste. */
  leaving: boolean;
  /** Elle est en main : sa place se referme, la liste se resserre, et elle
   *  revient si on la lâche dans le vide. */
  dragging?: boolean;
  /** Une conversation en main la survole, prête à y être versée. */
  dropHot?: boolean;
  /** Une autre conversation peut être déposée sur celle-ci pour les réunir
   *  (le dépôt est traité par la barre latérale). Faux : elle n'en accepte pas. */
  acceptsMerge?: boolean;
  /** Le mode sélection est ouvert : la ligne montre sa case et un clic la coche
   *  au lieu d'ouvrir la conversation. */
  selecting?: boolean;
  selected?: boolean;
  /** Cocher ou décocher. `range` : Maj enfoncée, tout ce qui sépare de la
   *  dernière case touchée. Un Ctrl+clic ou un Maj+clic ouvre aussi le mode. */
  onToggleSelect?: (range: boolean) => void;
};

/** Le temps laissé à la souris pour rejoindre le sous-menu, en diagonale ou par
 *  l'écart qui le sépare du menu. */
const TOLERANCE_MS = 300;

/** Un sous-menu : le survol l'ouvre sans toucher au focus ; Droite ou Entrée
 *  l'ouvre et y entre, Gauche en ressort. */
function useSousMenu() {
  const [ouvert, setOuvert] = useState(false);
  const boite = useRef<HTMLDivElement>(null);
  const parent = useRef<HTMLButtonElement>(null);
  const fermeture = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(fermeture.current), []);

  const ouvrir = () => {
    window.clearTimeout(fermeture.current);
    setOuvert(true);
  };
  const entrer = () => {
    flushSync(ouvrir);
    focusPremiereEntree(boite.current?.querySelector<HTMLElement>('[role="menu"]') ?? null);
  };
  const fermer = () => {
    window.clearTimeout(fermeture.current);
    if (boite.current?.contains(document.activeElement)) parent.current?.focus();
    setOuvert(false);
  };
  const quitter = () => {
    window.clearTimeout(fermeture.current);
    fermeture.current = window.setTimeout(fermer, TOLERANCE_MS);
  };
  const auClavier = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight" && e.target === parent.current) entrer();
    else if (e.key === "ArrowLeft" && ouvert) fermer();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return { ouvert, boite, parent, ouvrir, entrer, quitter, auClavier };
}

/** L'entrée « Ranger dans » et la liste des projets qu'elle ouvre à côté. */
function RangerDans({
  projects,
  aGauche,
  onChoisir,
}: {
  projects: { id: string; name: string }[];
  /** Pas la place à droite du menu. */
  aGauche: boolean;
  onChoisir: (projectId: string) => void;
}) {
  const s = useSousMenu();
  return (
    <div
      ref={s.boite}
      className="locaryn-ctx-submenu-parent"
      onMouseEnter={s.ouvrir}
      onMouseLeave={s.quitter}
      onKeyDown={s.auClavier}
    >
      <button
        ref={s.parent}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={s.ouvert}
        className={`locaryn-ctx-item lc-menu-item${s.ouvert ? " locaryn-active" : ""}`}
        // `detail` vaut 0 quand le clic vient d'Entrée ou d'Espace.
        onClick={(e) => (e.detail === 0 ? s.entrer() : s.ouvrir())}
      >
        <Icon name="project" size={16} />
        <span className="lc-ligne-nom">Ranger dans</span>
        <Icon name="caret-right" size={14} />
      </button>
      {s.ouvert && (
        <div
          ref={garderDansLaFenetre}
          className={`locaryn-ctx locaryn-ctx-sub${aGauche ? " locaryn-ctx-sub-left" : ""}`}
          role="menu"
          tabIndex={-1}
          aria-label="Ranger dans"
          onKeyDown={navigationMenu}
        >
          <div className="locaryn-ctx-label" style={{ paddingBottom: "4px" }}>
            Choisir un projet
          </div>
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              role="menuitem"
              className="locaryn-ctx-item lc-menu-item"
              onClick={() => onChoisir(p.id)}
            >
              <Icon name="project" size={16} />
              <span className="lc-ligne-nom" data-no-translate>
                {p.name}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Une conversation dans la barre latérale.
 *
 * Elle se prend et se dépose (voir `lib/sessionDrag`) : dans un projet pour la
 * ranger, sur la corbeille pour l'archiver, sur une autre pour les réunir. Le
 * bouton du survol et le clic droit ouvrent les mêmes choix pour qui préfère
 * un menu, et le renommage se fait sur place — un titre écrit ici est
 * définitif, aucun modèle n'y revient.
 */
export function SessionRow({
  session,
  label,
  active,
  projet,
  etat = null,
  onSelect,
  onRename,
  onRenameAi,
  nommageEnFond = false,
  onArchive,
  projects,
  onMove,
  leaving,
  dragging = false,
  dropHot = false,
  acceptsMerge = false,
  selecting = false,
  selected = false,
  onToggleSelect,
}: Props) {
  // Un seul menu ouvert dans toute l'application : voir `lib/menuUnique`.
  const { menu, ouvrir, fermer } = useMenuUnique<{ x: number; y: number }>();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(label);
  const [renommageIa, setRenommageIa] = useState(false);
  const nommage = renommageIa || nommageEnFond;
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  function commitRename() {
    const t = draft.trim();
    setEditing(false);
    if (t && t !== label) onRename(t);
    else setDraft(label);
  }

  return (
    <li
      className={`lc-session locaryn-drag-item${leaving ? " locaryn-leaving" : ""}${
        dragging ? " locaryn-drag-out" : ""
      }${dropHot ? " locaryn-session-merge" : ""}`}
      // Déposer une conversation sur une autre les réunit : on met l'une dans
      // l'autre, littéralement. Le survol se voit avant le lâcher, sinon on
      // découvre la fusion après coup.
      data-drop={acceptsMerge && !dragging ? "merge" : undefined}
      data-drop-id={acceptsMerge && !dragging ? session.id : undefined}
      onPointerDown={(e) => {
        if (e.button !== 0 || editing || selecting) return;
        suivreAppui(e, session.id, label);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (selecting) return;
        ouvrir({ x: e.clientX, y: e.clientY });
      }}
    >
      {selecting && (
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          aria-label={`Sélectionner « ${label} »`}
          className={`locaryn-session-check${selected ? " locaryn-session-check-on" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect?.(e.shiftKey);
          }}
        >
          {selected && <Icon name="check" size={12} />}
        </button>
      )}
      {editing ? (
        <input
          ref={inputRef}
          className="locaryn-input locaryn-session-rename"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitRename();
            if (e.key === "Escape") {
              e.preventDefault();
              setDraft(label);
              setEditing(false);
            }
          }}
        />
      ) : (
        <button
          type="button"
          className={`lc-ligne${active || selected ? " is-actif" : ""}`}
          aria-current={active ? "page" : undefined}
          onClick={(e) => {
            // Le clic qui termine un glisser n'ouvre rien.
            if (clicApresGlisser()) return;
            // Un clic ouvre la conversation, sauf en mode sélection ou avec Ctrl,
            // Cmd ou Maj : alors il la coche.
            if (onToggleSelect && (selecting || e.ctrlKey || e.metaKey || e.shiftKey)) {
              e.preventDefault();
              onToggleSelect(e.shiftKey);
              return;
            }
            onSelect();
          }}
          onDoubleClick={() => setEditing(true)}
          title={label}
        >
          <span className={`lc-ligne-nom${nommage ? " lo-lum" : ""}`}>
            {nommage ? "Nommage…" : label}
          </span>
          {projet && (
            <span className="lc-ligne-projet" data-no-translate>
              {projet}
            </span>
          )}
          {etat && (
            <span
              className="lc-etat"
              data-etat={etat}
              role="img"
              aria-label={PASTILLES[etat]}
              title={PASTILLES[etat]}
            />
          )}
        </button>
      )}
      {!editing && !selecting && (
        <button
          type="button"
          className="lc-ligne-plus"
          aria-label={`Actions sur « ${label} »`}
          title="Renommer, ranger, archiver"
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          data-menu-trigger=""
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            if (menu) return fermer();
            const r = e.currentTarget.getBoundingClientRect();
            ouvrir({ x: r.left, y: r.bottom + 4 });
          }}
        >
          <Icon name="dots-three" size={18} />
        </button>
      )}

      {menu && (
        <div
          ref={focusPremiereEntree}
          className="locaryn-ctx"
          style={{ top: menu.y, left: menu.x }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={navigationMenu}
          role="menu"
          tabIndex={-1}
        >
          <button
            type="button"
            role="menuitem"
            className="locaryn-ctx-item lc-menu-item"
            onClick={() => {
              fermer();
              setDraft(label);
              setEditing(true);
            }}
          >
            <Icon name="pencil-simple" size={16} />
            Renommer
          </button>
          {onRenameAi && (
            <button
              type="button"
              role="menuitem"
              className="locaryn-ctx-item lc-menu-item"
              disabled={nommage}
              onClick={() => {
                fermer();
                setRenommageIa(true);
                void onRenameAi().finally(() => setRenommageIa(false));
              }}
            >
              <Icon name="sparkle" size={16} />
              Renommer avec l'IA
            </button>
          )}
          {projects.length > 0 && (
            <RangerDans
              projects={projects}
              aGauche={menu.x + 360 > window.innerWidth}
              onChoisir={(id) => {
                fermer();
                onMove(id);
              }}
            />
          )}
          {onToggleSelect && (
            <button
              type="button"
              role="menuitem"
              className="locaryn-ctx-item lc-menu-item"
              onClick={() => {
                fermer();
                onToggleSelect(false);
              }}
            >
              <Icon name="check" size={16} />
              Sélectionner
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="locaryn-ctx-item lc-menu-item"
            onClick={() => {
              fermer();
              onArchive();
            }}
          >
            <Icon name="archive" size={16} />
            Archiver
          </button>
        </div>
      )}
    </li>
  );
}
