import { useCallback, useEffect, useMemo, useState } from "react";
import { titreSession } from "../components/SessionRow";
import { MenuActions } from "../components/reglages/MenuActions";
import { GroupeReglages, LigneReglage } from "../components/reglages/Reglage";
import { type Project, type Session, core } from "../lib/core";
import { dateBreve } from "../lib/dates";
import { confirmer } from "../lib/dialog";

type Props = {
  recherche: string;
  /** Rouvrir une conversation sortie des archives. */
  onOpenSession: (s: Session) => void;
};

/** Une conversation archivée, avec le projet d'où elle vient. */
type Rangee = { session: Session; projet: Project };

/**
 * Les archives.
 *
 * Retirer une conversation d'une liste n'est presque jamais vouloir la perdre.
 * La corbeille archive donc au lieu de supprimer, et il fallait bien un endroit
 * où les retrouver : le voici. On y ressort une conversation d'un geste, et la
 * suppression définitive est un second geste, pris ici, confirmé — pas une
 * étourderie possible depuis la liste principale.
 */
export function ArchivesView({ recherche, onOpenSession }: Props) {
  const [rangees, setRangees] = useState<Rangee[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);

  const recharger = useCallback(async () => {
    try {
      const projets = await core.listProjects();
      // Les archives sont rangées par projet côté serveur : on parcourt les
      // projets, et on remet tout à plat par date, parce que ce qu'on cherche
      // ici c'est « la conversation d'avant-hier », pas « le projet trois ».
      const listes = await Promise.all(
        projets.map(async (p) => {
          const sessions = await core.archivedSessions(p.id).catch((e): Session[] => {
            console.warn(`[Archives] projet « ${p.name} » illisible :`, e);
            return [];
          });
          return sessions.map((session) => ({ session, projet: p }));
        }),
      );
      const tout = listes.flat();
      tout.sort((a, b) => ((a.session.archived_at ?? "") < (b.session.archived_at ?? "") ? 1 : -1));
      setRangees(tout);
      setErreur(null);
    } catch (e) {
      setErreur(String(e));
      setRangees([]);
    }
  }, []);

  useEffect(() => {
    void recharger();
  }, [recharger]);

  const rangeesFiltrees = useMemo(() => {
    const terme = normaliser(recherche.trim());
    return (rangees ?? []).filter((r) => {
      const quand = r.session.archived_at ? dateBreve(r.session.archived_at) : "";
      return normaliser(`${r.session.title ?? ""} ${r.projet.name} ${quand}`).includes(terme);
    });
  }, [rangees, recherche]);

  /** Le geste a lieu dans le cœur, puis la ligne quitte la liste. */
  async function retirer(r: Rangee, action: () => Promise<unknown>): Promise<boolean> {
    setOccupe(r.session.id);
    try {
      await action();
      setRangees((prev) => prev?.filter((x) => x.session.id !== r.session.id) ?? null);
      return true;
    } catch (e) {
      setErreur(String(e));
      return false;
    } finally {
      setOccupe(null);
    }
  }

  async function ressortir(r: Rangee) {
    if (await retirer(r, () => core.archiveSession(r.session.id, false))) onOpenSession(r.session);
  }

  async function supprimer(r: Rangee) {
    const nom = titreSession(r.session);
    if (!(await confirmer(`Supprimer définitivement « ${nom} » ?`))) return;
    await retirer(r, () => core.deleteSession(r.session.id));
  }

  return (
    <GroupeReglages titre="Archives">
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      {rangees === null && <p className="lo-vide">Lecture des archives…</p>}
      {rangees !== null && rangeesFiltrees.length === 0 && (
        <p className="lo-vide">
          {recherche.trim() && rangees.length > 0
            ? "Aucune archive à ce nom."
            : "Aucune conversation archivée. Glissez-en une sur la corbeille pour la ranger ici."}
        </p>
      )}
      {rangeesFiltrees.map((r) => (
        <LigneReglage
          key={r.session.id}
          nom={titreSession(r.session)}
          aide={
            <>
              <span data-no-translate>{r.projet.name}</span>
              {r.session.archived_at && ` · ${dateBreve(r.session.archived_at)}`}
            </>
          }
        >
          <button
            type="button"
            className="locaryn-btn-ghost"
            disabled={occupe === r.session.id}
            title="Remettre la conversation dans sa liste"
            onClick={() => void ressortir(r)}
          >
            Ressortir
          </button>
          <MenuActions
            label="Autres actions"
            actions={[
              {
                icon: "trash",
                label: "Supprimer définitivement",
                danger: true,
                disabled: occupe === r.session.id,
                onClick: () => void supprimer(r),
              },
            ]}
          />
        </LigneReglage>
      ))}
    </GroupeReglages>
  );
}

function normaliser(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
}
