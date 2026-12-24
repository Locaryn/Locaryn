import { capabilityLabel } from "@locaryn/ui-core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  type Capability,
  type CatalogEntry,
  type CatalogSnapshot,
  type CatalogSource,
  type CoreSkillEntry,
  type CoreStatus,
  ECOSYSTEM_LABELS,
  type ExtensionEcosystem,
  type ExtensionPermission,
  type ExtensionUpdateCheck,
  type InstalledExtension,
  core,
} from "../lib/core";
import { consumePendingInstall, getPendingInstall, subscribeDeepLink } from "../lib/deepLink";
import { confirmer, pickAnyFile } from "../lib/dialog";
import { ExtensionConfigPanel } from "./ExtensionConfigPanel";
import { ExtensionInstallDialog } from "./ExtensionInstallDialog";
import { ExtensionPermissionsModal } from "./ExtensionPermissionsModal";
import { ChampRecherche } from "./reglages/ChampRecherche";
import { type ActionMenu, MenuActions } from "./reglages/MenuActions";
import { ChoixReglage, GroupeReglages } from "./reglages/Reglage";
import { FichePaquet } from "./reglages/paquets/FichePaquet";
import { LigneCatalogue } from "./reglages/paquets/LigneCatalogue";
import { LigneNoyau } from "./reglages/paquets/LigneNoyau";
import { LignePaquet } from "./reglages/paquets/LignePaquet";
import {
  type Avancement,
  AvancementLot,
  type Rapport,
  RapportLot,
} from "./reglages/paquets/LotMisesAJour";
import { SourcesCatalogue } from "./reglages/paquets/SourcesCatalogue";
import { composants, estBeta, familleDe } from "./reglages/paquets/paquet";

/**
 * The extension store, wired to the real registry.
 *
 * The previous screen listed hard-coded cards whose install button toggled a
 * React state variable, so nothing was ever installed and nothing ever ran.
 * Every action here goes through the backend: installing fetches and adapts a
 * bundle, permissions are stored, and enabling registers the plugin's MCP
 * servers, rules and commands with the runtimes.
 */

/** « mcp » n'y est pas : les connecteurs ont leur propre rubrique. */
const ECOSYSTEMES: { id: ExtensionEcosystem | "all"; label: string }[] = [
  { id: "all", label: "Tous les écosystèmes" },
  { id: "locaryn", label: "Morphs Locaryn" },
  { id: "claude_code", label: ECOSYSTEM_LABELS.claude_code },
  { id: "gemini_cli", label: ECOSYSTEM_LABELS.gemini_cli },
  { id: "opencode", label: ECOSYSTEM_LABELS.opencode },
];

/** Combien d'extensions mises à jour en même temps pendant le lot. */
const BATCH_CONCURRENCY = 3;

/** Compare deux versions par segments numériques (miroir du `version_gt` Rust). */
function versionGt(a: string, b: string): boolean {
  const sa = a.split(".").map((s) => Number.parseInt(s, 10) || 0);
  const sb = b.split(".").map((s) => Number.parseInt(s, 10) || 0);
  const n = Math.max(sa.length, sb.length);
  for (let i = 0; i < n; i++) {
    const x = sa[i] ?? 0;
    const y = sb[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

/** Une cible du lot : extension installée (source enregistrée) ou entrée du
 *  catalogue « Découvrir » (source explicite). */
type BatchTarget = {
  name: string;
  /** Vérifié « déjà à jour » : à sauter, sauf si le catalogue annonce plus. */
  skip: boolean;
  run: () => Promise<InstalledExtension>;
};

/** Permissions demandées par le manifeste que l'utilisateur n'a jamais
 *  tranchées. Ni accordées ni refusées : la question ne lui a pas été posée,
 *  et l'extension tourne amputée sans que rien ne le dise. */
function undecidedPermissions(ext: InstalledExtension): ExtensionPermission[] {
  return ext.permissions.filter((p) => p.undecided).map((p) => p.permission);
}

export function ExtensionsSettings() {
  // Le daemon fait foi pour les labels ; en cas de silence (daemon arrêté),
  // on garde la copie embarquée à la compilation.
  useEffect(() => {
    void core
      .listCapabilities()
      .then(setCanonique)
      .catch((e) => console.warn("[extensions] capacités illisibles :", e));
  }, []);
  const [tab, setTab] = useState<"installed" | "browse">("installed");
  const [installed, setInstalled] = useState<InstalledExtension[]>([]);
  /** La liste canonique du daemon : les labels vivants, sans recompiler. */
  const [canonique, setCanonique] = useState<Capability[] | null>(null);
  const [snapshot, setSnapshot] = useState<CatalogSnapshot | null>(null);
  const [sources, setSources] = useState<CatalogSource[]>([]);
  const [ecosystem, setEcosystem] = useState<ExtensionEcosystem | "all">("all");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedDetailEntry, setSelectedDetailEntry] = useState<CatalogEntry | null>(null);
  const fermerFiche = useCallback(() => setSelectedDetailEntry(null), []);

  const [showBetaMorphs, setShowBetaMorphs] = useState<boolean>(() => {
    return localStorage.getItem("locaryn_show_beta_morphs") !== "false";
  });

  useEffect(() => {
    const handler = () => {
      setShowBetaMorphs(localStorage.getItem("locaryn_show_beta_morphs") !== "false");
    };
    window.addEventListener("locaryn-settings-changed", handler);
    return () => window.removeEventListener("locaryn-settings-changed", handler);
  }, []);
  const [configuring, setConfiguring] = useState<InstalledExtension | null>(null);
  // Fenêtre d'ajout (dépôt / dossier / ZIP, ou marketplace) et fenêtre de
  // permissions — des composants partagés avec le panneau Connecteurs.
  const [installDialog, setInstallDialog] = useState<{
    open: boolean;
    kind: "extension" | "marketplace";
    /** Source pré-remplie (deep link locaryn://install?src=…). */
    initialSource?: string;
  }>({ open: false, kind: "extension" });
  const [permissionExt, setPermissionExt] = useState<{
    ext: InstalledExtension;
    grants: Set<ExtensionPermission>;
    /** "install" = extension fraîchement installée ; "edit" = permissions déjà
     *  accordées ; "pending" = extension déjà là dont personne n'a jamais
     *  tranché les autorisations. */
    ctx: "install" | "edit" | "pending";
  } | null>(null);
  // Version disponible sur la source GitHub, par id d'extension. Rempli au
  // chargement et après chaque mise à jour ; vide hors-ligne ou pour les
  // sources non vérifiables (chemin local, ref épinglée).
  const [updates, setUpdates] = useState<Record<string, ExtensionUpdateCheck>>({});
  // TTL en mémoire : ne pas re-solliciter raw.githubusercontent.com à chaque
  // ouverture du panneau. `true` force le contrôle (ex. après une mise à jour).
  const updatesCheckedAtRef = useRef(0);
  // Mise à jour en lot. `busy` est par-id, donc un drapeau global verrouille
  // toutes les cartes pendant que le lot tourne.
  const [updatingAll, setUpdatingAll] = useState(false);
  const [batchProgress, setBatchProgress] = useState<Avancement | null>(null);
  const [batchReport, setBatchReport] = useState<Rapport | null>(null);
  // --- Noyaux alternatifs --------------------------------------------------
  /** État courant de chaque noyau installé (carte Démarrer/Arrêter). */
  const [coreStatuses, setCoreStatuses] = useState<Record<string, CoreStatus>>({});
  /** Onglet Skills ouvert pour un noyau (par id), et son index chargé. */
  const [skillsOpen, setSkillsOpen] = useState<string | null>(null);
  const [coreSkills, setCoreSkills] = useState<Record<string, CoreSkillEntry[]>>({});
  /** Noyau en cours d'action (démarrer/arrêter/installer un skill). */
  const [coreBusy, setCoreBusy] = useState<string | null>(null);
  const [coreError, setCoreError] = useState<string | null>(null);
  const [skillNotice, setSkillNotice] = useState<string | null>(null);
  // Drapeau d'annulation du lot : vérifié entre chaque extension, jamais
  // pendant une mise à jour — l'itération en cours va jusqu'au bout.
  const batchCancelRef = useRef(false);
  // Extensions dont la fenêtre d'autorisations a déjà été présentée pendant
  // cette session. Sans ce garde-fou, fermer la fenêtre par Échap la ferait
  // revenir au rafraîchissement suivant, en boucle.
  const permissionsAskedRef = useRef<Set<string>>(new Set());

  // Lien locaryn://install?src=… : l'intention est posée par App et consommée
  // ici — ouvre la fenêtre d'ajout avec la source pré-remplie. Vérifiée au
  // montage (le panneau peut arriver après le lien) puis à chaque événement.
  useEffect(() => {
    const openFromLink = () => {
      // Un intent `connect` ne nous concerne pas : il reste dans le store
      // pour la modale de consentement, montée à la racine.
      const intent = getPendingInstall();
      if (intent?.action !== "install") return;
      consumePendingInstall();
      setInstallDialog({
        open: true,
        kind: "extension",
        initialSource: intent.source,
      });
    };
    openFromLink();
    return subscribeDeepLink(openFromLink);
  }, []);

  /**
   * Publie la liste et prévient le reste de l'application.
   *
   * La navigation dépend de ce que les extensions apportent : installer la
   * génération d'images doit faire apparaître le Studio, la retirer doit le
   * faire disparaître. Sans ce signal, il fallait redémarrer pour le voir.
   */
  const publishInstalled = useCallback((list: InstalledExtension[]) => {
    setInstalled(list);
    window.dispatchEvent(new Event("locaryn:extensions-changed"));
  }, []);

  const loadInstalled = useCallback(async () => {
    try {
      publishInstalled(await core.listExtensions());
    } catch (e) {
      setError(String(e));
    }
  }, [publishInstalled]);

  // Une extension active dont les autorisations n'ont jamais été soumises est
  // à moitié installée : son serveur MCP ne démarre pas, ses outils et ses
  // modèles restent introuvables, et rien à l'écran ne l'explique. La question
  // se pose donc d'elle-même, une fois par extension et par session.
  useEffect(() => {
    if (permissionExt || installDialog.open) return;
    const pending = installed.find(
      (ext) =>
        ext.enabled &&
        !permissionsAskedRef.current.has(ext.id) &&
        undecidedPermissions(ext).length > 0,
    );
    if (!pending) return;
    permissionsAskedRef.current.add(pending.id);
    setPermissionExt({
      ext: pending,
      grants: new Set(pending.permissions.map((p) => p.permission)),
      ctx: "pending",
    });
  }, [installed, permissionExt, installDialog.open]);

  /** Compare les versions installées à la source GitHub. Silencieux hors-ligne. */
  const refreshUpdates = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - updatesCheckedAtRef.current < 5 * 60_000) return;
    try {
      const list = await core.checkExtensionUpdates();
      // Estampille seulement au succès : un échec réseau ne bloque pas la
      // prochaine ouverture du panneau pendant 5 minutes.
      updatesCheckedAtRef.current = now;
      setUpdates(Object.fromEntries(list.map((u) => [u.id, u])));
    } catch (e) {
      console.warn("[extensions] versions non vérifiées :", e);
      setUpdates({});
    }
  }, []);

  const loadCatalog = useCallback(async () => {
    try {
      setSnapshot(
        await core.browseExtensionCatalog({
          query,
          ecosystem: ecosystem === "all" ? null : ecosystem,
          limit: 60,
        }),
      );
    } catch (e) {
      setError(String(e));
    }
  }, [query, ecosystem]);

  // Les mises à jour automatiques du cœur : la liste se relit, sans quoi elle
  // annonçait encore « mise à jour disponible » pour ce qui venait d'être posé.
  useEffect(() => {
    const un = listen("locaryn://extensions-mises-a-jour", () => {
      void loadInstalled();
      void refreshUpdates(true);
    }).catch((e) => {
      console.warn("[extensions] écoute des mises à jour automatiques impossible :", e);
      return null;
    });
    return () => {
      void un.then((f) => f?.());
    };
  }, [loadInstalled, refreshUpdates]);

  useEffect(() => {
    loadInstalled();
    refreshUpdates();
    core
      .listCatalogSources()
      .then(setSources)
      .catch((e) => console.warn("[extensions] sources illisibles :", e));
  }, [loadInstalled, refreshUpdates]);

  const familles = useMemo(() => {
    const de = (f: ReturnType<typeof familleDe>) => installed.filter((e) => familleDe(e) === f);
    return { morphs: de("morphs"), skills: de("skills"), noyaux: de("noyaux") };
  }, [installed]);

  /** Rafraîchit le statut des noyaux installés (silencieux, en parallèle). */
  const refreshCoreStatuses = useCallback(async () => {
    const cores = installed.filter((e) => e.core != null);
    if (cores.length === 0) return;
    const entries = await Promise.all(
      cores.map(async (c) => {
        try {
          return [c.id, await core.coreStatus(c.id)] as const;
        } catch (e) {
          console.warn(`[extensions] état de ${c.id} illisible :`, e);
          return null;
        }
      }),
    );
    setCoreStatuses(Object.fromEntries(entries.filter(Boolean) as [string, CoreStatus][]));
  }, [installed]);

  useEffect(() => {
    void refreshCoreStatuses();
  }, [refreshCoreStatuses]);

  /** Ouvre/ferme l'onglet Skills d'un noyau (index chargé à la première ouverture). */
  async function toggleSkills(id: string) {
    setCoreError(null);
    if (skillsOpen === id) {
      setSkillsOpen(null);
      return;
    }
    setSkillsOpen(id);
    if (!coreSkills[id]) {
      try {
        const list = await core.coreSkills(id);
        setCoreSkills((prev) => ({ ...prev, [id]: list }));
      } catch (e) {
        setCoreError(`Skills illisibles : ${String(e)}`);
      }
    }
  }

  async function runCoreAction(id: string, action: "start" | "stop") {
    setCoreBusy(id);
    setCoreError(null);
    setSkillNotice(null);
    try {
      const st = await (action === "start" ? core.coreStart(id) : core.coreStop(id));
      setCoreStatuses((prev) => ({ ...prev, [id]: st }));
    } catch (e) {
      setCoreError(String(e));
    } finally {
      setCoreBusy(null);
    }
  }

  async function installSkill(ext: InstalledExtension, slug: string) {
    setCoreBusy(`${ext.id}:${slug}`);
    setCoreError(null);
    try {
      setSkillNotice(await core.coreInstallSkill(ext.id, slug));
    } catch (e) {
      setCoreError(String(e));
    } finally {
      setCoreBusy(null);
    }
  }

  useEffect(() => {
    if (tab !== "browse") return;
    const t = setTimeout(loadCatalog, 180);
    return () => clearTimeout(t);
  }, [tab, loadCatalog]);

  // Sur un poste neuf, aucun catalogue n'est en cache : la liste restait vide
  // tant qu'on ne pensait pas à « Actualiser », et l'on croyait les morphs
  // impossibles à installer. On lit les catalogues d'office à la première
  // ouverture, puis dès que la copie a un quart d'heure : une actualisation
  // tient en deux secondes (Locaryn/Locaryn#82), et une copie d'un jour
  // proposait d'installer une version déjà remplacée.
  const autoRefreshDone = useRef(false);
  useEffect(() => {
    if (tab !== "browse" || autoRefreshDone.current || refreshing || snapshot === null) return;
    const age = snapshot.fetched_at
      ? Date.now() - Date.parse(snapshot.fetched_at)
      : Number.POSITIVE_INFINITY;
    if (age > 15 * 60_000) {
      autoRefreshDone.current = true;
      void refreshCatalog();
    }
  }, [tab, snapshot, refreshing]);

  async function refreshCatalog() {
    setRefreshing(true);
    setError(null);
    try {
      const snap = await core.refreshExtensionCatalog();
      const failed = snap.sources.filter((s) => !s.ok);
      if (failed.length) {
        setError(
          `Sources injoignables : ${failed
            .map((s) => `${s.source.label} (${s.error ?? "erreur"})`)
            .join(", ")}`,
        );
      }
      if (snap.stale) {
        setNotice("Aucune source n'a répondu — affichage de la dernière copie locale.");
      }
      await loadCatalog();
    } catch (e) {
      setError(String(e));
    } finally {
      setRefreshing(false);
    }
  }

  /** Termine une installation : liste rafraîchie, badges, notice. */
  async function finishInstall(ext: InstalledExtension, enable: boolean) {
    await loadInstalled();
    await refreshUpdates(true);
    if (tab === "browse") await loadCatalog();
    setNotice(
      enable
        ? `${ext.display_name || ext.name} installée et activée — ${composants(ext)}.`
        : `${ext.display_name || ext.name} installée, désactivée pour l'instant.`,
    );
  }

  /** Installation depuis une carte du catalogue (« Installer »). */
  async function installSpecificVersion(
    entry: CatalogEntry,
    ver: { version: string; tag?: string; install_source?: string },
  ) {
    setBusy(entry.id);
    setError(null);
    setNotice(null);
    try {
      const source =
        ver.install_source ||
        (ver.tag ? `${entry.install_source}#${ver.tag}` : entry.install_source);
      const ext = await core.installExtension(source);
      await loadInstalled();
      if (ext.permissions.length === 0) {
        await core.setExtensionEnabled(ext.id, true);
        await finishInstall(ext, true);
      } else {
        setPermissionExt({
          ext,
          grants: new Set(ext.permissions.map((p) => p.permission)),
          ctx: "install",
        });
      }
      setSelectedDetailEntry(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
    }
  }

  async function installFromCatalog(entry: CatalogEntry) {
    setBusy(entry.id);
    setError(null);
    setNotice(null);
    try {
      const ext = await core.installExtension(entry.install_source);
      await loadInstalled();
      if (ext.permissions.length === 0) {
        await core.setExtensionEnabled(ext.id, true);
        await finishInstall(ext, true);
      } else {
        setPermissionExt({
          ext,
          grants: new Set(ext.permissions.map((p) => p.permission)),
          ctx: "install",
        });
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
    }
  }

  /** Fin de la fenêtre de permissions (installation du catalogue ou édition). */
  async function handlePermissionsDone(ext: InstalledExtension, enable: boolean) {
    const ctx = permissionExt?.ctx ?? "edit";
    setPermissionExt(null);
    if (ctx === "install") {
      await finishInstall(ext, enable);
      return;
    }
    await loadInstalled();
    if (ctx === "pending") {
      await refreshUpdates(true);
      setNotice(
        enable
          ? `Autorisations de ${ext.display_name || ext.name} enregistrées — ${composants(ext)}.`
          : `Autorisations de ${ext.display_name || ext.name} enregistrées, extension laissée inactive.`,
      );
      return;
    }
    setNotice(`Permissions de ${ext.display_name || ext.name} enregistrées.`);
  }

  async function toggleEnabled(e: InstalledExtension) {
    // Activer sans avoir tranché les autorisations produit une extension
    // allumée mais muette. La fenêtre pose la question, puis active.
    if (!e.enabled && undecidedPermissions(e).length > 0) {
      permissionsAskedRef.current.add(e.id);
      setPermissionExt({
        ext: e,
        grants: new Set(e.permissions.map((p) => p.permission)),
        ctx: "pending",
      });
      return;
    }
    setBusy(e.id);
    setError(null);
    try {
      publishInstalled(await core.setExtensionEnabled(e.id, !e.enabled));
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(null);
    }
  }

  /** Re-installe depuis la source enregistrée (github:…, chemin ou zip),
   *  remontée à la dernière release GitHub publiée (bêta comprise).
   *  L'upsert garde l'id, l'état actif et les permissions accordées. */
  async function update(e: InstalledExtension) {
    setBusy(e.id);
    setError(null);
    setNotice(null);
    try {
      const next = await core.updateExtension(e.id);
      await loadInstalled();
      await refreshUpdates(true);
      setNotice(`${next.display_name || next.name} mise à jour — v${next.version}.`);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(null);
    }
  }

  /** Met à jour en séquence chaque extension qui a une source enregistrée.
   *  Une extension vérifiée comme déjà à jour est sautée ; les échecs sont
   *  collectés et rapportés, sans interrompre le lot. */
  /** Demande l'arrêt du lot après l'itération en cours. */
  function cancelBatch() {
    batchCancelRef.current = true;
  }

  async function updateAll() {
    const targets = batchTargets.filter((t) => !t.skip);
    if (targets.length === 0) return;
    batchCancelRef.current = false;
    setUpdatingAll(true);
    setError(null);
    setNotice(null);
    setBatchReport(null);
    const skipped = batchTargets.length - targets.length;

    const updated: string[] = [];
    const failed: { name: string; reason: string }[] = [];
    let cancelled = false;

    // Progression globale : `finished` compte les extensions terminées,
    // `inFlight` les noms encore en cours. Mis à jour entre chaque await.
    let nextIndex = 0;
    let finished = 0;
    const inFlight = new Set<string>();
    const refresh = () =>
      setBatchProgress({ total: targets.length, done: finished, current: [...inFlight] });

    // Un worker tire la prochaine cible. L'annulation est vérifiée avant
    // chaque nouvelle extension : celles déjà lancées vont jusqu'au bout,
    // puis tous les workers s'arrêtent proprement.
    const worker = async () => {
      for (;;) {
        if (batchCancelRef.current) {
          cancelled = true;
          return;
        }
        const t = targets[nextIndex++];
        if (!t) return;
        inFlight.add(t.name);
        refresh();
        try {
          await t.run();
          updated.push(t.name);
        } catch (err) {
          failed.push({ name: t.name, reason: String(err) });
        }
        inFlight.delete(t.name);
        finished++;
        refresh();
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(BATCH_CONCURRENCY, targets.length) }, () => worker()),
    );

    setBatchProgress(null);
    setUpdatingAll(false);
    // Les reloads globaux des mises à jour parallèles peuvent se chevaucher :
    // un dernier reload unique garantit un état final cohérent.
    try {
      await core.reloadExtensions();
    } catch (e) {
      // Le panneau se rafraîchit quand même par loadInstalled ci-dessous.
      console.warn("[extensions] rechargement après le lot impossible :", e);
    }
    await loadInstalled();
    await refreshUpdates(true);
    setBatchReport({ updated, skipped, failed, cancelled });
  }

  async function remove(e: InstalledExtension) {
    if (
      !(await confirmer(`Désinstaller « ${e.display_name || e.name} » et supprimer ses fichiers ?`))
    )
      return;
    setBusy(e.id);
    setError(null);
    try {
      publishInstalled(await core.removeExtension(e.id));
      await refreshUpdates(true);
      if (tab === "browse") await loadCatalog();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(null);
    }
  }

  // Les serveurs MCP ont leur propre espace dans Connecteurs : ne pas les
  // mélanger avec les extensions et plugins dans ce catalogue.
  const entries = useMemo(() => {
    const raw = (snapshot?.entries ?? []).filter((entry) => entry.ecosystem !== "mcp");
    const q = query.trim().toLowerCase();
    return raw.filter((entry) => {
      // Même sémantique que les cartes : version bêta = pre-release
      // annoncée par le catalogue ou numéro à suffixe. Rien d'autre.
      if (!showBetaMorphs && estBeta(entry)) return false;
      if (ecosystem !== "all" && entry.ecosystem !== ecosystem) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.display_name.toLowerCase().includes(q) ||
        `${entry.description ?? ""} ${entry.descriptionEn ?? ""}`.toLowerCase().includes(q) ||
        entry.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [snapshot, ecosystem, query, showBetaMorphs]);
  // Entrées du catalogue déjà installées, par nom — pour repérer une version
  // plus récente que le contrôle GitHub ne voit pas (source locale, etc.).
  const catalogByName = useMemo(() => {
    const m = new Map<string, CatalogEntry>();
    for (const c of entries) if (c.installed) m.set(c.name, c);
    return m;
  }, [entries]);

  // Cibles du lot : les extensions installées avec une source enregistrée, plus
  // les entrées du catalogue déjà installées qui annoncent une version plus
  // récente (source enregistrée manquante). `skip` = vérifié déjà à jour.
  const batchTargets = useMemo<BatchTarget[]>(() => {
    const installedByName = new Map(installed.map((e) => [e.name, e]));
    const out: BatchTarget[] = [];
    for (const e of installed) {
      if (!e.source) continue;
      const u = updates[e.id];
      const verifiedCurrent = !!u && u.update_available === false && !u.error;
      const cat = catalogByName.get(e.name);
      const catNewer = cat?.version != null && versionGt(cat.version, e.version);
      out.push({
        name: e.name,
        skip: verifiedCurrent && !catNewer,
        run: () => core.updateExtension(e.id),
      });
    }
    const covered = new Set(out.map((t) => t.name));
    for (const c of entries) {
      if (!c.installed || !c.install_source || c.compat === "unsupported") continue;
      const ext = installedByName.get(c.name);
      // Déjà couverte par une source enregistrée, ou installation inconnue.
      if (!ext || ext.source || covered.has(c.name)) continue;
      // Sans version catalogue plus récente, on ne sait pas si c'est à jour.
      if (c.version == null || !versionGt(c.version, ext.version)) continue;
      out.push({
        name: c.name,
        skip: false,
        run: () => core.updateExtensionSource(ext.id, c.install_source),
      });
      // Une même extension listée dans plusieurs marketplaces ne doit pas être
      // poussée deux fois dans le lot.
      covered.add(c.name);
    }
    return out;
  }, [installed, entries, updates, catalogByName]);
  const pendingCount = batchTargets.filter((t) => !t.skip).length;

  const ouvrirAutorisations = (e: InstalledExtension) =>
    setPermissionExt({
      ext: e,
      grants: new Set(e.permissions.filter((p) => p.granted).map((p) => p.permission)),
      ctx: "edit",
    });
  const nomCapacite = (id: string) =>
    canonique?.find((c) => c.id === id)?.label ?? capabilityLabel(id);

  async function importerZip() {
    const chemin = await pickAnyFile("Archive ZIP", ["zip"]);
    if (chemin) setInstallDialog({ open: true, kind: "extension", initialSource: chemin });
  }

  const lignePaquet = (e: InstalledExtension) => (
    <LignePaquet
      key={e.id}
      paquet={e}
      maj={updates[e.id]}
      capacites={e.capabilities.map(nomCapacite)}
      occupe={busy === e.id}
      verrouille={updatingAll}
      onBasculer={() => void toggleEnabled(e)}
      onRegler={() => setConfiguring(e)}
      onAutorisations={() => ouvrirAutorisations(e)}
      onMettreAJour={() => void update(e)}
      onRetirer={() => void remove(e)}
    />
  );

  /** Les gestes d'un noyau : il se pilote à part, sans interrupteur. */
  const gestesNoyau = (e: InstalledExtension): ActionMenu[] => [
    {
      icon: e.enabled ? "minus" : "check",
      label: e.enabled ? "Désactiver" : "Activer",
      disabled: busy === e.id,
      onClick: () => void toggleEnabled(e),
    },
    { icon: "sliders", label: "Régler", onClick: () => setConfiguring(e) },
    {
      icon: "key",
      label: "Autorisations",
      disabled: e.permissions.length === 0,
      onClick: () => ouvrirAutorisations(e),
    },
    {
      icon: "refresh",
      label: "Réinstaller depuis sa source",
      disabled: busy === e.id || !e.source,
      onClick: () => void update(e),
    },
    {
      icon: "trash",
      label: "Désinstaller",
      danger: true,
      disabled: busy === e.id,
      onClick: () => void remove(e),
    },
  ];

  return (
    <>
      <GroupeReglages
        repere="Morphs et skills"
        aide="Des modules qui ajoutent des écrans, des outils ou des savoir-faire."
        action={
          <div className="lo-regle-commande">
            <button
              type="button"
              className="locaryn-btn-primary"
              onClick={() => setInstallDialog({ open: true, kind: "extension" })}
            >
              Installer
            </button>
            <MenuActions
              label="Autres façons d'ajouter"
              actions={[
                {
                  icon: "archive",
                  label: "Importer un ZIP",
                  onClick: () => void importerZip(),
                },
                {
                  icon: "download",
                  label:
                    pendingCount > 0 ? `Tout mettre à jour (${pendingCount})` : "Tout est à jour",
                  disabled: updatingAll || busy !== null || pendingCount === 0,
                  onClick: () => void updateAll(),
                },
              ]}
            />
          </div>
        }
      >
        <div className="lo-barre">
          <ChoixReglage
            label="Morphs et skills"
            valeur={tab}
            options={[
              { value: "installed", label: `Installés (${installed.length})` },
              { value: "browse", label: "Découvrir" },
            ]}
            onChange={setTab}
          />
          {tab === "installed" && pendingCount > 0 && !updatingAll && (
            <button
              type="button"
              className="locaryn-btn-ghost"
              disabled={busy !== null}
              onClick={() => void updateAll()}
            >
              {`Tout mettre à jour (${pendingCount})`}
            </button>
          )}
        </div>
        {batchProgress && <AvancementLot lot={batchProgress} onAnnuler={cancelBatch} />}
        {batchReport && <RapportLot rapport={batchReport} onFermer={() => setBatchReport(null)} />}
        {error && <div className="locaryn-vp-error">{error}</div>}
        {notice && (
          <p className="lo-note" role="status">
            {notice}
          </p>
        )}
      </GroupeReglages>

      {tab === "installed" ? (
        <>
          {installed.length === 0 && (
            <p className="lo-vide">
              Rien d'installé pour l'instant. « Découvrir » montre ce qui existe.
            </p>
          )}
          {familles.morphs.length > 0 && (
            <GroupeReglages
              titre={installed.length > familles.morphs.length ? "Morphs" : undefined}
            >
              {familles.morphs.map(lignePaquet)}
            </GroupeReglages>
          )}
          {familles.skills.length > 0 && (
            <GroupeReglages titre="Skills">{familles.skills.map(lignePaquet)}</GroupeReglages>
          )}
          {familles.noyaux.length > 0 && (
            <GroupeReglages
              titre="Noyaux"
              aide="Un autre cerveau pour les conversations qui le choisissent : leurs messages partent chez son fournisseur."
            >
              {coreError && <div className="locaryn-vp-error">{coreError}</div>}
              {skillNotice && <p className="lo-note">{skillNotice}</p>}
              {familles.noyaux.map((e) => (
                <LigneNoyau
                  key={e.id}
                  noyau={e}
                  statut={coreStatuses[e.id]}
                  occupe={coreBusy === e.id}
                  skills={skillsOpen === e.id ? (coreSkills[e.id] ?? []) : null}
                  skillOccupe={
                    coreBusy?.startsWith(`${e.id}:`) ? coreBusy.slice(e.id.length + 1) : null
                  }
                  onAction={(action) => void runCoreAction(e.id, action)}
                  onSkills={() => void toggleSkills(e.id)}
                  onInstallerSkill={(slug) => void installSkill(e, slug)}
                  communes={gestesNoyau(e)}
                />
              ))}
            </GroupeReglages>
          )}
        </>
      ) : (
        <>
          <div className="lo-barre">
            <ChampRecherche valeur={query} libelle="Rechercher un paquet" onChange={setQuery} />
            <select
              className="locaryn-select"
              aria-label="Écosystème"
              value={ecosystem}
              onChange={(ev) =>
                setEcosystem(ECOSYSTEMES.find((f) => f.id === ev.target.value)?.id ?? "all")
              }
            >
              {ECOSYSTEMES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="locaryn-btn-ghost"
              disabled={refreshing}
              onClick={() => void refreshCatalog()}
            >
              {refreshing ? "Actualisation…" : "Actualiser"}
            </button>
          </div>
          {entries.length === 0 && (
            <p className="lo-vide">
              {snapshot?.fetched_at == null
                ? "Le catalogue n'a pas encore été lu."
                : "Aucun résultat pour cette recherche."}
            </p>
          )}
          {entries.map((c) => (
            <LigneCatalogue
              key={c.id}
              entree={c}
              occupe={busy === c.id}
              verrouille={updatingAll}
              onInstaller={() => void installFromCatalog(c)}
              onDetail={() => setSelectedDetailEntry(c)}
            />
          ))}
          <SourcesCatalogue
            sources={sources}
            catalogue={snapshot}
            onSources={setSources}
            onAjouter={() => setInstallDialog({ open: true, kind: "marketplace" })}
          />
        </>
      )}

      {installDialog.open && (
        <ExtensionInstallDialog
          kind={installDialog.kind}
          initialSource={installDialog.initialSource}
          onClose={() => setInstallDialog((s) => ({ ...s, open: false }))}
          onExtensionInstalled={(ext, enable) => finishInstall(ext, enable)}
          onMarketplaceAdded={(liste) => {
            setSources(liste);
            setNotice("Source ajoutée. « Actualiser » la lira.");
          }}
        />
      )}
      {selectedDetailEntry && (
        <FichePaquet
          entree={selectedDetailEntry}
          installe={installed.find(
            (e) =>
              e.name === selectedDetailEntry.name || e.id.endsWith(`:${selectedDetailEntry.name}`),
          )}
          occupe={busy === selectedDetailEntry.id || updatingAll}
          onInstaller={(v) => void installSpecificVersion(selectedDetailEntry, v)}
          onFermer={fermerFiche}
        />
      )}
      {configuring && (
        <ExtensionConfigPanel
          extension={configuring}
          onClose={() => {
            setConfiguring(null);
            void loadInstalled();
          }}
        />
      )}
      {permissionExt && (
        <ExtensionPermissionsModal
          extension={permissionExt.ext}
          initialGrants={permissionExt.grants}
          onDone={handlePermissionsDone}
          onFermer={() => setPermissionExt(null)}
        />
      )}
    </>
  );
}
