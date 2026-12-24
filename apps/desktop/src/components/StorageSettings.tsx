import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";
import { type MigrationProgress, type StorageInfo, core, formatBytes, isTauri } from "../lib/core";
import { pickFolder } from "../lib/dialog";
import { echecJournalise, echecVisible } from "../lib/messages";
import { useProfile } from "../lib/profile";
import { RemiseAZero } from "./RemiseAZero";
import { MenuActions } from "./reglages/MenuActions";
import { GroupeReglages, LigneReglage, RepliReglages } from "./reglages/Reglage";

type Props = {
  /** Jump to the model marketplace, where weights are actually managed. */
  onOpenMarketplace?: () => void;
};

/** Below this, a drive is close enough to full that installing a model will
 *  fail. Worth flagging before the user starts a 20 GB download. */
const LOW_SPACE_BYTES = 10 * 1024 ** 3;

/** La seule occupation qui se nettoie d'ici (`storage_root.rs`). */
const TEMPORAIRES = "tmp";

/**
 * Where Locaryn keeps its bulky data, and how to move it elsewhere.
 *
 * Model weights and engine binaries reach tens of gigabytes; on a machine
 * whose system drive is nearly full, being able to relocate them is the
 * difference between a usable app and a broken one. This panel shows what
 * costs what, which volume has room, and performs the move.
 */
export function StorageSettings({ onOpenMarketplace }: Props) {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState<MigrationProgress | null>(null);
  const [pendingRoot, setPendingRoot] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Guards against a late refresh landing after the component unmounts. */
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const next = await core.storageInfo();
      if (alive.current) setInfo(next);
    } catch (e) {
      if (alive.current) setError(String(e));
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void refresh();
    if (!isTauri) {
      return () => {
        alive.current = false;
      };
    }
    // Migration runs on a background thread and reports through this event.
    // Une copie annonce chaque fichier : un rendu par annonce relançait la
    // transition de la barre sans arrêt, et elle sautait d'avant en arrière.
    // On ne rend que dix fois par seconde ; la fin est montrée pleine un
    // instant avant de s'effacer, au lieu de disparaître d'un coup.
    let dernier: MigrationProgress | null = null;
    let minuteur: ReturnType<typeof setTimeout> | null = null;
    const un = listen<MigrationProgress>("storage-migration", (ev) => {
      if (!alive.current) return;
      dernier = ev.payload;
      if (ev.payload.done) {
        // Un échec n'arrive pas au bout : la commande rend la raison.
        if (ev.payload.error) setProgress(null);
        else finirProgression(ev.payload);
        return;
      }
      if (minuteur) return;
      minuteur = setTimeout(() => {
        minuteur = null;
        if (alive.current && dernier && !dernier.done) setProgress(dernier);
      }, 100);
    }).catch(echecJournalise("StorageSettings : suivi du déplacement"));
    return () => {
      alive.current = false;
      if (minuteur) clearTimeout(minuteur);
      void un.then((f) => f?.());
    };
  }, [refresh]);

  /** La barre arrive au bout, reste visible un instant, puis s'efface. */
  const finTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function finirProgression(p: MigrationProgress | null) {
    setProgress((avant) => {
      const base = p ?? avant;
      if (!base) return null;
      const total = base.total_bytes || avant?.total_bytes || 0;
      return { ...base, phase: "Terminé", moved_bytes: total, total_bytes: total, done: false };
    });
    if (finTimer.current) clearTimeout(finTimer.current);
    finTimer.current = setTimeout(() => {
      if (alive.current) setProgress(null);
    }, 900);
  }

  async function handleChooseFolder() {
    setError(null);
    setNotice(null);
    const picked = await pickFolder();
    if (!picked) return;
    if (info && picked === info.root) {
      setNotice("C'est déjà le dossier utilisé.");
      return;
    }
    setPendingRoot(picked);
  }

  async function applyRoot(moveData: boolean) {
    if (!pendingRoot) return;
    const cible = pendingRoot;
    setBusy(true);
    setError(null);
    setNotice(null);
    // La confirmation laisse la place à la progression : les deux ensemble
    // faisaient sauter la mise en page.
    setPendingRoot(null);
    if (moveData) {
      setProgress({
        phase: "Préparation…",
        current_file: cible,
        moved_bytes: 0,
        total_bytes: info?.total_bytes ?? 0,
        done: false,
        error: null,
      });
    }
    try {
      const next = await core.setStorageRoot(cible, moveData);
      if (!alive.current) return;
      setInfo(next);
      setPendingRoot(null);
      const warnings = next.cleanup_warnings ?? [];
      setNotice(
        moveData
          ? ["Données déplacées. Le nouveau dossier est actif.", ...warnings].join("\n\n")
          : "Nouveau dossier enregistré. Les anciens fichiers sont restés sur place — les modèles déjà téléchargés n'apparaîtront plus tant qu'ils ne sont pas déplacés.",
      );
      // The engine processes hold paths resolved at startup.
      await refresh();
    } catch (e) {
      if (alive.current) {
        setError(String(e));
        setPendingRoot(cible);
        setProgress(null);
      }
    } finally {
      if (alive.current) {
        setBusy(false);
        if (moveData) finirProgression(null);
      }
    }
  }

  async function handleCleanTemp() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const freed = await core.cleanTemp();
      if (!alive.current) return;
      setNotice(
        freed > 0 ? `${formatBytes(freed)} libérés.` : "Aucun fichier temporaire à supprimer.",
      );
      await refresh();
    } catch (e) {
      if (alive.current) setError(String(e));
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  const simple = useProfile().mode === "simple";
  const occupation = <Occupation info={info} busy={busy} onNettoyer={handleCleanTemp} />;
  return (
    <>
      <LigneReglage
        nom="Dossier de stockage"
        aide={
          <>
            <span data-no-translate>{info?.root ?? "…"}</span>
            {info && !info.configured && (
              <>
                {" · "}
                <span>emplacement par défaut</span>
              </>
            )}
          </>
        }
        plus="Les modèles, les moteurs et les fichiers temporaires vivent ici. Choisissez un disque avec de la place : une famille de modèles dépasse souvent 20 Go."
      >
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={busy}
          onClick={handleChooseFolder}
        >
          Déplacer
        </button>
        <MenuActions
          label="Autres actions sur le stockage"
          actions={[
            {
              icon: "project",
              label: "Ouvrir le dossier des modèles",
              onClick: () =>
                void core
                  .openModelsFolder()
                  .catch(echecVisible("Ouverture du dossier des modèles")),
            },
            ...(onOpenMarketplace
              ? [
                  {
                    icon: "models" as const,
                    label: "Gérer les modèles",
                    onClick: onOpenMarketplace,
                  },
                ]
              : []),
          ]}
        />
      </LigneReglage>

      {/* Déplacer 40 Go ne se fait pas en silence. */}
      {pendingRoot && (
        <div className="lo-formulaire">
          <p className="lo-regle-aide">
            <span data-no-translate>{pendingRoot}</span>
            <br />
            {`${info ? formatBytes(info.total_bytes) : "—"} à transférer. Sur le même disque c'est instantané ; vers un autre, comptez plusieurs minutes.`}
          </p>
          <button
            type="button"
            className="locaryn-btn-ghost"
            data-echap
            disabled={busy}
            onClick={() => setPendingRoot(null)}
          >
            Annuler
          </button>
          <button
            type="button"
            className="locaryn-btn-ghost"
            disabled={busy}
            onClick={() => applyRoot(false)}
          >
            Changer sans déplacer
          </button>
          <button
            type="button"
            className="locaryn-btn-primary"
            disabled={busy}
            onClick={() => applyRoot(true)}
          >
            Déplacer les données
          </button>
        </div>
      )}

      {progress && <Transfert progress={progress} />}
      {error && <div className="locaryn-vp-error">{error}</div>}
      {notice && !error && <p className="lo-alerte">{notice}</p>}

      <Disques info={info} />
      {simple ? (
        <RepliReglages titre="Ce qui prend de la place">{occupation}</RepliReglages>
      ) : (
        occupation
      )}
      <RemiseAZero />
    </>
  );
}

function Transfert({ progress: p }: { progress: MigrationProgress }) {
  const pct = p.total_bytes > 0 ? Math.min(100, (p.moved_bytes / p.total_bytes) * 100) : 0;
  return (
    <div className="lo-avancement">
      <div
        className="lo-jauge"
        role="progressbar"
        aria-label={p.phase}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
      >
        <i style={{ width: `${pct}%` }} />
      </div>
      <p className="lo-regle-aide">
        {`${p.phase} · ${formatBytes(p.moved_bytes)} / ${formatBytes(p.total_bytes)}`}
        <br />
        <span data-no-translate>{p.current_file}</span>
      </p>
    </div>
  );
}

function Disques({ info }: { info: StorageInfo | null }) {
  return (
    <GroupeReglages titre="Disques">
      {(info?.drives ?? []).map((d) => {
        const pris = d.total_bytes > 0 ? 1 - d.free_bytes / d.total_bytes : 0;
        const bas = d.free_bytes < LOW_SPACE_BYTES;
        return (
          <LigneReglage
            key={d.mount}
            nom={<span data-no-translate>{d.mount}</span>}
            aide={d.is_current ? "Locaryn est ici." : null}
          >
            <div className="lo-jauge" data-ton={bas ? "alerte" : undefined} aria-hidden="true">
              <i style={{ width: `${pris * 100}%` }} />
            </div>
            <span className="lo-valeur">{`${formatBytes(d.free_bytes)} libres`}</span>
          </LigneReglage>
        );
      })}
    </GroupeReglages>
  );
}

function Occupation({
  info,
  busy,
  onNettoyer,
}: { info: StorageInfo | null; busy: boolean; onNettoyer: () => void }) {
  return (
    <GroupeReglages titre="Occupation">
      {(info?.entries ?? []).map((e) => (
        <LigneReglage
          key={e.key}
          nom={e.label}
          compacte={e.key !== TEMPORAIRES}
          aide={
            e.outside_root ? (
              <>
                <span>Hors du dossier de stockage :</span> <span data-no-translate>{e.path}</span>
              </>
            ) : e.key === TEMPORAIRES ? (
              "Restes de téléchargements et de générations."
            ) : null
          }
        >
          <span className="lo-valeur">{e.exists ? formatBytes(e.size_bytes) : "—"}</span>
          {e.key === TEMPORAIRES && (
            <button
              type="button"
              className="locaryn-btn-ghost"
              disabled={busy}
              onClick={onNettoyer}
            >
              Nettoyer
            </button>
          )}
        </LigneReglage>
      ))}
      <LigneReglage
        nom="Conversations et réglages"
        compacte
        plus={
          <>
            <span data-no-translate>{info?.db_path ?? "—"}</span>.{" "}
            <span>
              Cette base reste en place : elle est ouverte tant que l'application tourne, la
              déplacer risquerait de l'abîmer.
            </span>
          </>
        }
      >
        <span className="lo-valeur">{info ? formatBytes(info.db_bytes) : "—"}</span>
      </LigneReglage>
    </GroupeReglages>
  );
}
