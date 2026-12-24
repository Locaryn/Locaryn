import { useCallback, useEffect, useRef, useState } from "react";
import { type CloudModel, type CloudProvider, type MemorySortStatus, core } from "../lib/core";
import { useSimpleUi } from "../lib/profile";
import { LigneReglage } from "./reglages/Reglage";

const POLL_MS = 700;

/** Le modèle distant choisi pour un tri unique. */
interface ChoixDistant {
  provider: string;
  model: string;
}

function messageDe(e: unknown): string {
  return String(e).replace(/^Error:\s*/, "");
}

/** Un modèle qui sait converser et que le compte sert. */
function modeleDeConversation(m: CloudModel): boolean {
  return (m.kind === undefined || m.kind === "chat") && m.available !== false;
}

/**
 * Choisir, pour ce tri seulement, un modèle chez un fournisseur (passerelle,
 * abonnement, clé d'API). Rien n'est retenu : la conversation garde son
 * modèle, et le prochain tri automatique suit les réglages du dossier.
 */
function ChoixModeleDistant({
  onLancer,
  onAnnuler,
}: {
  onLancer: (choix: ChoixDistant) => void;
  onAnnuler: () => void;
}) {
  const [fournisseurs, setFournisseurs] = useState<CloudProvider[] | null>(null);
  const [fournisseur, setFournisseur] = useState("");
  const [modeles, setModeles] = useState<CloudModel[] | null>(null);
  const [modele, setModele] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    core
      .cloudProviders()
      .then((liste) => {
        const utiles = liste.filter((p) => p.model_count > 0);
        setFournisseurs(utiles);
        setFournisseur((f) => f || utiles[0]?.id || "");
      })
      .catch((e: unknown) => setErreur(messageDe(e)));
  }, []);

  useEffect(() => {
    if (!fournisseur) return;
    let annule = false;
    setModeles(null);
    setModele("");
    setErreur(null);
    core
      .cloudProviderModels(fournisseur)
      .then((liste) => {
        if (annule) return;
        const utiles = liste.filter(modeleDeConversation);
        setModeles(utiles);
        setModele(utiles[0]?.id ?? "");
      })
      .catch((e: unknown) => {
        if (annule) return;
        setModeles([]);
        setErreur(messageDe(e));
      });
    return () => {
      annule = true;
    };
  }, [fournisseur]);

  if (fournisseurs && fournisseurs.length === 0) {
    return (
      <div className="lo-formulaire">
        <p className="lo-regle-aide">
          Aucun modèle distant n'est disponible. Chargez un modèle local en lui envoyant un message,
          ou ajoutez un fournisseur depuis les extensions, puis relancez le tri.
        </p>
        <button type="button" className="locaryn-btn-ghost" data-echap onClick={onAnnuler}>
          Fermer
        </button>
      </div>
    );
  }

  return (
    <div className="lo-formulaire">
      <label>
        Fournisseur
        <select
          className="locaryn-select"
          value={fournisseur}
          disabled={!fournisseurs}
          onChange={(e) => setFournisseur(e.target.value)}
        >
          {(fournisseurs ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Modèle
        <select
          className="locaryn-select"
          value={modele}
          disabled={!modeles || modeles.length === 0}
          onChange={(e) => setModele(e.target.value)}
        >
          {modeles === null && <option value="">Chargement…</option>}
          {modeles?.length === 0 && <option value="">Aucun modèle de conversation</option>}
          {(modeles ?? []).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name || m.id}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="locaryn-btn-ghost" data-echap onClick={onAnnuler}>
        Annuler
      </button>
      <button
        type="button"
        className="locaryn-btn-primary"
        disabled={!fournisseur || !modele}
        onClick={() => onLancer({ provider: fournisseur, model: modele })}
      >
        Trier avec ce modèle
      </button>
      <p className="lo-regle-aide">
        Pour ce tri seulement : la conversation garde son modèle. Toute la mémoire part chez ce
        fournisseur, et le tri consomme son quota.
      </p>
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
    </div>
  );
}

/**
 * Le tri forcé de la mémoire.
 *
 * Au repos, Locaryn trie tout seul quand le modèle ne sert plus à personne.
 * Ce bouton fait la même chose tout de suite et sans limite : toutes les
 * conversations sont relues, la mémoire est rangée, les phrases d'accueil sont
 * réécrites. Sans modèle local chargé ni fournisseur autorisé, le bouton reste
 * discret et propose un modèle distant pour ce tri seulement.
 */
export function MemorySortPanel({ onFinished }: { onFinished: () => void }) {
  const simple = useSimpleUi();
  const [status, setStatus] = useState<MemorySortStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pret, setPret] = useState<boolean | null>(null);
  const [choisir, setChoisir] = useState(false);
  const timer = useRef<number | null>(null);
  const wasRunning = useRef(false);
  const vivant = useRef(true);
  // Le parent en passe un neuf à chaque frappe dans sa boîte : lu par
  // référence, sinon chaque lettre relançait la lecture de l'état.
  const finiRef = useRef(onFinished);
  finiRef.current = onFinished;

  const poll = useCallback(async () => {
    try {
      const s = await core.memorySortStatus();
      if (!vivant.current) return;
      setStatus(s);
      if (wasRunning.current && !s.running) finiRef.current();
      wasRunning.current = s.running;
      if (s.running) timer.current = window.setTimeout(poll, POLL_MS);
    } catch (e) {
      setError(messageDe(e));
    }
  }, []);

  // Un tri lancé avant l'ouverture de l'écran se retrouve en cours de route.
  useEffect(() => {
    vivant.current = true;
    void poll();
    core
      .memorySortReady()
      .then(setPret)
      .catch((e: unknown) => {
        console.warn("[mémoire] état du modèle de tri illisible :", e);
        setPret(false);
      });
    return () => {
      vivant.current = false;
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, [poll]);

  async function lancer(choix?: ChoixDistant) {
    setError(null);
    try {
      await core.forceMemorySort(choix);
      setChoisir(false);
      wasRunning.current = true;
      void poll();
    } catch (e) {
      setError(messageDe(e));
    }
  }

  function cliquer() {
    if (pret === false) setChoisir((c) => !c);
    else void lancer();
  }

  const running = status?.running === true;
  const pct =
    status && status.tasksTotal > 0
      ? Math.min(100, Math.round((status.tasksDone / status.tasksTotal) * 100))
      : 0;

  return (
    <div aria-live="polite">
      <LigneReglage
        nom="Trier la mémoire"
        aide={
          pret === false && !running
            ? "Aucun modèle local n'est chargé : le tri se fera avec un modèle distant de votre choix."
            : "Locaryn la range déjà tout seul au repos. Ici, tout de suite."
        }
        plus={
          simple
            ? undefined
            : "Relit tout l'historique, range les fiches et prépare les phrases d'accueil, sans attendre l'inactivité du modèle. Le modèle reste chargé pendant le tri."
        }
      >
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={running || pret === null}
          aria-expanded={pret === false ? choisir : undefined}
          onClick={cliquer}
        >
          {running ? "Tri en cours…" : pret === false ? "Choisir un modèle…" : "Trier"}
        </button>
      </LigneReglage>

      {choisir && !running && (
        <ChoixModeleDistant onLancer={(c) => void lancer(c)} onAnnuler={() => setChoisir(false)} />
      )}

      {error && <div className="locaryn-vp-error">{error}</div>}

      {status && (running || status.finished) && <Avancement status={status} pct={pct} />}
    </div>
  );
}

function pluriel(n: number, mot: string): string {
  return `${n} ${mot}${n > 1 ? "s" : ""}`;
}

/** Ce que le tri a produit, en une phrase. */
function bilanDuTri(s: MemorySortStatus): string {
  const fin =
    s.unloadInSecs === null
      ? ""
      : ` Le modèle quittera la mémoire dans ${Math.round(s.unloadInSecs / 60)} minutes sans utilisation.`;
  return `Terminé : ${pluriel(s.factsLearned, "souvenir")}, ${pluriel(s.cardsMerged, "fusion")} de fiches, ${pluriel(s.suggestionsWritten, "suggestion")} d'accueil.${fin}`;
}

function Avancement({ status, pct }: { status: MemorySortStatus; pct: number }) {
  const valeur = status.finished ? 100 : pct;
  return (
    <div className="lo-avancement">
      <div
        className="lo-jauge"
        role="progressbar"
        aria-label="Tri de la mémoire"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={valeur}
      >
        <i style={{ width: `${valeur}%` }} />
      </div>
      <p className="lo-regle-aide">
        {`${status.phase} · ${status.conversationsDone}/${status.conversationsTotal} conversations · ${status.tasksDone}/${status.tasksTotal} tâches`}
      </p>
      {status.recent.length > 0 && !status.finished && (
        <p className="lo-regle-aide" data-no-translate>
          {[...new Set(status.recent)].join(", ")}
        </p>
      )}
      {status.finished && !status.error && <p className="lo-regle-aide">{bilanDuTri(status)}</p>}
      {status.error && <div className="locaryn-vp-error">{status.error}</div>}
    </div>
  );
}
