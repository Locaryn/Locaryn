import { Icon } from "@locaryn/ui-core";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type MemoryEntry, type MemoryGroup, core } from "../lib/core";
import { dateBreve } from "../lib/dates";
import { confirmer } from "../lib/dialog";
import { taskCenter } from "../lib/taskCenter";
import { MemorySortPanel } from "./MemorySortPanel";
import { ChoixReglage, GroupeReglages, LigneLien, LigneReglage } from "./reglages/Reglage";

/**
 * La mémoire est une liste de fiches, groupées, qui s'ouvrent sur leur
 * détail.
 *
 * Au repos, une fiche ne montre qu'un titre et un résumé d'une ligne : la
 * liste reste lisible même avec des dizaines de sujets. Le clic ouvre la
 * fiche entière — résumé, détails accumulés au fil des conversations, et un
 * bouton pour l'oublier — à la place de la liste. Pour corriger ou nettoyer
 * plusieurs fiches à la fois, la boîte de commande en bas traduit une
 * instruction en actions, plutôt que de cliquer une par une.
 */

const FORGET_MS = 320;

const GROUPS: { value: MemoryGroup; label: string }[] = [
  { value: "vous", label: "Vous" },
  { value: "sujets", label: "Sujets" },
  { value: "zones", label: "Zones" },
  { value: "personnes", label: "Personnes" },
];

function updatedOn(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const jours = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (jours <= 0) return "aujourd'hui";
  if (jours === 1) return "hier";
  if (jours < 7) return `il y a ${jours} jours`;
  return dateBreve(iso);
}

function voletAffiche(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".lo-volet");
}

/** Une fiche s'ouvre en haut ; la liste revient là où on l'avait laissée. */
function useDefilementDesFiches(ficheId: string | null): () => void {
  const liste = useRef(0);
  const precedente = useRef(ficheId);
  useLayoutEffect(() => {
    if (precedente.current === ficheId) return;
    precedente.current = ficheId;
    voletAffiche()?.scrollTo({ top: ficheId ? 0 : liste.current, behavior: "instant" });
  }, [ficheId]);
  return () => {
    liste.current = voletAffiche()?.scrollTop ?? 0;
  };
}

export function MemorySettings() {
  const [entries, setEntries] = useState<MemoryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgetting, setForgetting] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const [instruction, setInstruction] = useState("");
  const [commandBusy, setCommandBusy] = useState(false);
  const [commandFeedback, setCommandFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setEntries(await core.listMemory());
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const parGroupe = new Map<MemoryGroup, MemoryEntry[]>();
    for (const g of GROUPS) parGroupe.set(g.value, []);
    for (const entry of entries) {
      (parGroupe.get(entry.group) ?? parGroupe.get("sujets"))?.push(entry);
    }
    return parGroupe;
  }, [entries]);

  const ouverte = entries.find((e) => e.id === openId) ?? null;
  const retenirListe = useDefilementDesFiches(ouverte?.id ?? null);

  function ouvrirFiche(id: string) {
    retenirListe();
    setOpenId(id);
  }

  const forget = useCallback(async (entry: MemoryEntry) => {
    setForgetting(entry.id);
    await new Promise((resolve) => setTimeout(resolve, FORGET_MS));
    try {
      await core.forgetMemory(entry.id);
      setEntries((prev) => prev.filter((e) => e.id !== entry.id));
      setOpenId(null);
      const id = taskCenter.add({ type: "edit", label: "Fiche oubliée" });
      taskCenter.done(id, { detail: entry.title });
    } catch (e) {
      setError(String(e));
    } finally {
      setForgetting(null);
    }
  }, []);

  async function forgetAll() {
    if (!(await confirmer("Oublier toutes les fiches de la mémoire ?"))) return;
    setBusy(true);
    try {
      const count = await core.forgetAllMemory();
      setEntries([]);
      setOpenId(null);
      const id = taskCenter.add({ type: "edit", label: "Mémoire vidée" });
      taskCenter.done(id, { detail: `${count} fiche${count === 1 ? "" : "s"}` });
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function removeDetail(entry: MemoryEntry, detail: string) {
    try {
      const updated = await core.removeMemoryDetail(entry.id, detail);
      setEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    } catch (e) {
      setError(String(e));
    }
  }

  async function runCommand() {
    const texte = instruction.trim();
    if (!texte || commandBusy) return;
    setCommandBusy(true);
    setCommandFeedback(null);
    try {
      const result = await core.runMemoryCommand(texte);
      setEntries(result.entries);
      setCommandFeedback(result.summary);
      setInstruction("");
      if (result.applied > 0) {
        const id = taskCenter.add({ type: "edit", label: "Mémoire modifiée par instruction" });
        taskCenter.done(id, { detail: result.summary });
      }
    } catch (e) {
      setCommandFeedback(String(e).replace(/^Error:\s*/, ""));
    } finally {
      setCommandBusy(false);
    }
  }

  if (ouverte) {
    return (
      <>
        {error && <div className="locaryn-vp-error">{error}</div>}
        <MemoryDetail
          entry={ouverte}
          onBack={() => setOpenId(null)}
          onForget={() => void forget(ouverte)}
          onRemoveDetail={(d) => void removeDetail(ouverte, d)}
          onUpdated={(updated) =>
            setEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
          }
          onError={setError}
          busy={forgetting === ouverte.id}
        />
      </>
    );
  }

  return (
    <>
      {error && <div className="locaryn-vp-error">{error}</div>}
      <MemorySortPanel onFinished={() => void load()} />
      {entries.length === 0 ? (
        <p className="lo-vide">Locaryn ne retient encore rien de vous.</p>
      ) : (
        <>
          <form
            className="lo-formulaire"
            onSubmit={(e) => {
              e.preventDefault();
              void runCommand();
            }}
          >
            <input
              className="locaryn-input"
              value={instruction}
              placeholder="Dites ce qu'il faut corriger ou oublier"
              aria-label="Dites ce qu'il faut corriger ou oublier"
              onChange={(e) => setInstruction(e.target.value)}
              disabled={commandBusy}
            />
            <button
              type="submit"
              className="locaryn-btn-ghost"
              disabled={commandBusy || !instruction.trim()}
            >
              {commandBusy ? "En cours…" : "Corriger"}
            </button>
          </form>
          {commandFeedback && <p className="lo-regle-aide">{commandFeedback}</p>}
          <Fiches grouped={grouped} onOpen={ouvrirFiche} />
          <GroupeReglages>
            <LigneReglage nom="Tout oublier" aide={`${entries.length} fiches en mémoire.`}>
              <button
                type="button"
                className="locaryn-btn-ghost"
                disabled={busy}
                onClick={() => void forgetAll()}
              >
                Tout oublier
              </button>
            </LigneReglage>
          </GroupeReglages>
        </>
      )}
    </>
  );
}

function Fiches({
  grouped,
  onOpen,
}: { grouped: Map<MemoryGroup, MemoryEntry[]>; onOpen: (id: string) => void }) {
  return GROUPS.map((g) => {
    const rows = grouped.get(g.value) ?? [];
    if (rows.length === 0) return null;
    return (
      <GroupeReglages key={g.value} titre={g.label}>
        {rows.map((entry) => (
          <LigneLien
            key={entry.id}
            nom={entry.title}
            aide={entry.summary}
            valeur={updatedOn(entry.updated_at)}
            onClick={() => onOpen(entry.id)}
          />
        ))}
      </GroupeReglages>
    );
  });
}

/** Ce qu'une modification de fiche envoie au cœur, et ce qu'elle rend. */
type Modification = () => Promise<MemoryEntry>;

function MemoryDetail({
  entry,
  onBack,
  onForget,
  onRemoveDetail,
  onUpdated,
  onError,
  busy,
}: {
  entry: MemoryEntry;
  onBack: () => void;
  onForget: () => void;
  onRemoveDetail: (detail: string) => void;
  onUpdated: (entry: MemoryEntry) => void;
  onError: (message: string) => void;
  busy: boolean;
}) {
  const [titre, setTitre] = useState(entry.title);
  const [resume, setResume] = useState(entry.summary);
  const [enregistrement, setEnregistrement] = useState(false);

  // Une autre fiche ouverte, ou la même relue : les champs repartent d'elle.
  useEffect(() => {
    setTitre(entry.title);
    setResume(entry.summary);
  }, [entry.title, entry.summary]);

  async function appliquer(modification: Modification) {
    setEnregistrement(true);
    try {
      onUpdated(await modification());
    } catch (e) {
      onError(String(e).replace(/^Error:\s*/, ""));
      setTitre(entry.title);
      setResume(entry.summary);
    } finally {
      setEnregistrement(false);
    }
  }

  function enregistrerTitre() {
    const propre = titre.trim();
    if (!propre || propre === entry.title) {
      setTitre(entry.title);
      return;
    }
    void appliquer(() => core.renameMemoryEntry(entry.id, propre));
  }

  function enregistrerResume() {
    const propre = resume.trim();
    if (propre === entry.summary) return;
    void appliquer(() => core.setMemorySummary(entry.id, propre));
  }

  return (
    <>
      <LigneReglage
        nom={
          <button type="button" className="lo-retour" data-echap onClick={onBack}>
            <Icon name="back" size={16} /> Toutes les fiches
          </button>
        }
      >
        <button type="button" className="locaryn-btn-ghost" disabled={busy} onClick={onForget}>
          Oublier cette fiche
        </button>
      </LigneReglage>
      <LigneReglage nom="Titre" pour="fiche-titre">
        <input
          id="fiche-titre"
          className="locaryn-input"
          value={titre}
          disabled={enregistrement}
          onChange={(e) => setTitre(e.target.value)}
          onBlur={enregistrerTitre}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape" && titre !== entry.title) {
              e.preventDefault();
              setTitre(entry.title);
            }
          }}
        />
      </LigneReglage>
      <LigneReglage nom="Groupe">
        <ChoixReglage
          label="Groupe"
          valeur={entry.group}
          options={GROUPS}
          disabled={enregistrement}
          onChange={(g) => {
            if (g !== entry.group) void appliquer(() => core.setMemoryGroup(entry.id, g));
          }}
        />
      </LigneReglage>
      <LigneReglage nom="Résumé" pour="fiche-resume" large>
        <textarea
          id="fiche-resume"
          className="locaryn-input"
          rows={2}
          value={resume}
          disabled={enregistrement}
          onChange={(e) => setResume(e.target.value)}
          onBlur={enregistrerResume}
        />
      </LigneReglage>
      {entry.details.length > 0 && (
        <GroupeReglages titre="Détails">
          {entry.details.map((detail) => (
            <LigneReglage key={detail} nom={detail} compacte>
              <button
                type="button"
                className="lo-icone"
                title="Retirer ce détail"
                aria-label="Retirer ce détail"
                onClick={() => onRemoveDetail(detail)}
              >
                <Icon name="close" size={14} />
              </button>
            </LigneReglage>
          ))}
        </GroupeReglages>
      )}
    </>
  );
}
