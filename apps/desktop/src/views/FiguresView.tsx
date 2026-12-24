import { Icon } from "@locaryn/ui-core";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { MenuActions } from "../components/reglages/MenuActions";
import { GroupeReglages, LigneBascule, LigneLien } from "../components/reglages/Reglage";
import { type Figure, type Session, core } from "../lib/core";
import { dateBreve } from "../lib/dates";
import { confirmer } from "../lib/dialog";

type Props = {
  /** Ouvrir une conversation de la figure. */
  onOpenSession: (s: Session) => void;
  /** Commencer une conversation tenue par cette figure. */
  onNewWithFigure: (f: Figure) => void;
};

const VIDE = {
  name: "",
  description: "",
  instructions: "",
  model: "",
  opening: "",
  usesMemory: false,
  tools: "",
};

/**
 * Les figures.
 *
 * Une figure est un rôle **et** un agencement : elle donne un caractère au
 * modèle et écrit d'avance ce qu'il doit faire. Ses consignes sont versées au
 * prompt système de chacune de ses conversations, devant la mémoire de
 * l'utilisateur — le rôle qu'on lui a donné prime.
 *
 * L'écran n'existe que si une extension apporte la capacité `figures` ; la
 * retirer le fait disparaître, et les figures écrites restent en attendant.
 */
export function FiguresView({ onOpenSession, onNewWithFigure }: Props) {
  const [figures, setFigures] = useState<Figure[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState({ ...VIDE });
  const [sessions, setSessions] = useState<Session[]>([]);
  const [busy, setBusy] = useState(false);
  /** À l'étroit, la liste et la fiche se relaient : laquelle est devant. */
  const [voletOuvert, setVoletOuvert] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setFigures(await core.listFigures());
      setError(null);
    } catch (e) {
      setError(String(e));
      setFigures([]);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const choisie = figures?.find((f) => f.id === selected) ?? null;

  async function ouvrir(f: Figure) {
    setSelected(f.id);
    setVoletOuvert(true);
    setDraft({
      name: f.name,
      description: f.description,
      instructions: f.instructions,
      model: f.model ?? "",
      opening: f.opening ?? "",
      usesMemory: f.uses_memory,
      tools: (f.tools ?? []).join(", "),
    });
    try {
      setSessions(await core.figureSessions(f.id));
    } catch (e) {
      console.warn("[Figures] conversations illisibles :", e);
      setSessions([]);
    }
  }

  function nouvelle() {
    setVoletOuvert(true);
    setSelected(null);
    setDraft({ ...VIDE });
    setSessions([]);
  }

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const f = await core.saveFigure({
        name: draft.name,
        description: draft.description,
        instructions: draft.instructions,
        model: draft.model.trim() || null,
        opening: draft.opening.trim() || null,
        usesMemory: draft.usesMemory,
        tools: draft.tools,
      });
      await reload();
      setSelected(f.id);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function supprimer(f: Figure) {
    if (!(await confirmer(`Supprimer « ${f.name} » ?`))) return;
    setBusy(true);
    try {
      await core.deleteFigure(f.id);
      await reload();
      if (selected === f.id) nouvelle();
      setVoletOuvert(false);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  const poser = (morceau: Partial<typeof VIDE>) => setDraft({ ...draft, ...morceau });
  const complet = draft.name.trim() !== "" && draft.instructions.trim() !== "";

  return (
    <div className="lo-reglages" data-volet={voletOuvert ? "ouvert" : "ferme"}>
      <nav className="lo-rail" aria-label="Figures">
        <button type="button" className="locaryn-btn-ghost" onClick={nouvelle}>
          Nouvelle figure
        </button>
        <div className="lo-rail-liste">
          {figures?.length === 0 && <p className="lo-rail-vide">Aucune figure.</p>}
          {figures?.map((f) => (
            <button
              key={f.id}
              type="button"
              className="lo-rail-entree"
              aria-current={f.id === selected ? "page" : undefined}
              data-no-translate
              onClick={() => void ouvrir(f)}
            >
              {f.name}
            </button>
          ))}
        </div>
      </nav>

      <section className="lo-volet">
        <div className="lo-volet-contenu">
          <button
            type="button"
            data-echap
            className="lo-volet-retour"
            onClick={() => setVoletOuvert(false)}
          >
            <Icon name="back" size={16} /> Figures
          </button>
          <header className="lo-page-tete">
            <h2 className="lo-regle-texte">{choisie ? choisie.name : "Nouvelle figure"}</h2>
            {choisie && (
              <>
                <button
                  type="button"
                  className="locaryn-btn-primary"
                  onClick={() => onNewWithFigure(choisie)}
                >
                  Discuter
                </button>
                <MenuActions
                  label={`Autres actions pour ${choisie.name}`}
                  actions={[
                    {
                      icon: "trash",
                      label: "Supprimer",
                      danger: true,
                      disabled: busy,
                      onClick: () => void supprimer(choisie),
                    },
                  ]}
                />
              </>
            )}
          </header>
          <form className="lo-formulaire" onSubmit={(e) => void enregistrer(e)}>
            <label>
              Nom
              <input
                className="locaryn-input"
                value={draft.name}
                placeholder="Relecteur"
                onChange={(e) => poser({ name: e.target.value })}
              />
            </label>
            <label>
              En une ligne
              <input
                className="locaryn-input"
                value={draft.description}
                placeholder="Relit un diff et signale ce qui casse."
                onChange={(e) => poser({ description: e.target.value })}
              />
            </label>
            <label className="lo-large">
              Consignes : ce qu'elle doit faire, et surtout ne pas faire
              <textarea
                className="locaryn-input"
                rows={10}
                value={draft.instructions}
                placeholder="Tu relis du code. Tu ne signales que ce qui peut casser."
                onChange={(e) => poser({ instructions: e.target.value })}
              />
            </label>
            <label>
              Première phrase, si vous en voulez une
              <input
                className="locaryn-input"
                value={draft.opening}
                placeholder="Colle le diff à relire."
                onChange={(e) => poser({ opening: e.target.value })}
              />
            </label>
            <label>
              Outils permis, tous si vide
              <input
                className="locaryn-input"
                value={draft.tools}
                placeholder="generate_image, read_file"
                onChange={(e) => poser({ tools: e.target.value })}
              />
            </label>
            <div className="lo-large">
              <LigneBascule
                nom="Elle lit ce que Locaryn retient de vous"
                aide="Sinon, elle ne connaît que ses consignes."
                actif={draft.usesMemory}
                onChange={(usesMemory) => poser({ usesMemory })}
              />
            </div>
            {error && <div className="locaryn-vp-error">{error}</div>}
            <div className="lo-large lo-fin">
              <button
                type="submit"
                className={choisie ? "locaryn-btn-ghost" : "locaryn-btn-primary"}
                disabled={busy || !complet}
              >
                {choisie ? "Enregistrer" : "Créer la figure"}
              </button>
            </div>
          </form>
          {sessions.length > 0 && (
            <GroupeReglages titre="Ses conversations">
              {sessions.map((s) => (
                <LigneLien
                  key={s.id}
                  nom={s.title ?? "Conversation"}
                  valeur={dateBreve(s.last_message_at ?? s.created_at)}
                  onClick={() => onOpenSession(s)}
                />
              ))}
            </GroupeReglages>
          )}
        </div>
      </section>
    </div>
  );
}
