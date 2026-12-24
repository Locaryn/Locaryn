import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  type CatalogEntry,
  type CatalogSource,
  type ExtensionPermission,
  type ExtensionSourcePreview,
  type InstalledExtension,
  core,
  isTauri,
} from "../lib/core";
import { pickAnyFile, pickFolder } from "../lib/dialog";
import { echecVisible } from "../lib/messages";
import { lirePressePapiers } from "../lib/pressePapiers";
import { ExtensionPermissionsModal } from "./ExtensionPermissionsModal";
import { ModalShell } from "./ModalShell";
import { ApercuSource } from "./extensions/ApercuSource";
import { Precision } from "./reglages/Reglage";

type Props = {
  /** "extension" = dépôt / dossier / ZIP ; "marketplace" = dépôt marketplace.json. */
  kind?: "extension" | "marketplace";
  /** Source pré-remplie dans le champ (deep link `locaryn://install?src=…`). */
  initialSource?: string;
  onClose: () => void;
  /** Extension installée et (le cas échéant) activée. `enable` = activée.
   *  Attendu avant la fermeture : le panneau parent rafraîchit sa liste. */
  onExtensionInstalled?: (ext: InstalledExtension, enable: boolean) => void | Promise<void>;
  onMarketplaceAdded?: (sources: CatalogSource[]) => void | Promise<void>;
};

/**
 * Fenêtre d'ajout d'une extension depuis un dépôt GitHub, un dossier local ou
 * une archive ZIP (ou d'une marketplace Claude Code). Partagée entre le
 * panneau Extensions et le panneau Connecteurs — la source accepte
 * `owner/repo`, une URL GitHub, `github:owner/repo@tag`, un chemin local ou
 * un `.zip`, le format étant détecté automatiquement côté Rust.
 *
 * L'installation passe par la fenêtre d'autorisations quand le manifeste en
 * déclare ; `onExtensionInstalled` n'est appelé qu'une fois les permissions
 * enregistrées (et l'extension activée si demandé).
 */
export function ExtensionInstallDialog({
  kind = "extension",
  initialSource,
  onClose,
  onExtensionInstalled,
  onMarketplaceAdded,
}: Props) {
  const [spec, setSpec] = useState(initialSource ?? "");
  // Erreur affichée À L'INTÉRIEUR de la fenêtre : un `setError` du panneau
  // parent passerait sous le fond de la modale, donc invisible.
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<InstalledExtension | null>(null);
  const [pendingGrants, setPendingGrants] = useState<Set<ExtensionPermission>>(new Set());
  const inputRef = useRef<HTMLInputElement | null>(null);
  // Aperçu du manifeste (fetch léger côté Rust, pas de téléchargement du
  // paquet). Débouncé ; un changement de source invalide la réponse en vol.
  // `previewError` explique pourquoi l'aperçu est absent (dépôt privé, source
  // non lisible…) au lieu d'une carte qui disparaît en silence.
  const [preview, setPreview] = useState<ExtensionSourcePreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewIdRef = useRef(0);
  // Les suggestions : les morphs de l'organisation tels que le catalogue les a
  // relevés (dernière copie, sans réseau). Aucune liste tenue ici.
  const [suggestions, setSuggestions] = useState<CatalogEntry[]>([]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (kind !== "extension") return;
    let cancelled = false;
    core
      .browseExtensionCatalog({ ecosystem: "locaryn", limit: 24 })
      .then((snapshot) => {
        if (!cancelled) setSuggestions(snapshot.entries.filter((e) => !e.installed));
      })
      .catch((e) => console.warn("[Extensions] catalogue illisible :", e));
    return () => {
      cancelled = true;
    };
  }, [kind]);

  // Aperçu automatique de la source tapée : nom, version, écosystème et
  // permissions demandées, affichés dans la carte de confirmation.
  useEffect(() => {
    if (kind !== "extension") {
      setPreview(null);
      setPreviewing(false);
      setPreviewError(null);
      return;
    }
    const s = spec.trim();
    if (!s) {
      setPreview(null);
      setPreviewing(false);
      setPreviewError(null);
      return;
    }
    const id = ++previewIdRef.current;
    setPreviewing(true);
    setPreviewError(null);
    const t = setTimeout(async () => {
      try {
        const p = await core.previewExtensionSource(s);
        if (previewIdRef.current === id) setPreview(p);
      } catch (e) {
        if (previewIdRef.current === id) {
          setPreview(null);
          setPreviewError(
            String(e)
              .replace(/^Error:\s*/, "")
              .slice(0, 140),
          );
        }
      } finally {
        if (previewIdRef.current === id) setPreviewing(false);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [spec, kind]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const s = spec.trim();
    if (!s) return;
    setBusy(true);
    setDialogError(null);
    try {
      if (kind === "marketplace") {
        const sources = await core.addCatalogSource(s);
        await onMarketplaceAdded?.(sources);
        onClose();
        return;
      }
      const ext = await core.installExtension(s);
      if (ext.permissions.length === 0) {
        await core.setExtensionEnabled(ext.id, true);
        await onExtensionInstalled?.(ext, true);
        onClose();
      } else {
        setPending(ext);
        setPendingGrants(new Set(ext.permissions.map((p) => p.permission)));
      }
    } catch (e) {
      setDialogError(String(e));
    } finally {
      setBusy(false);
    }
  }

  function poser(source: string) {
    setSpec(source);
    setDialogError(null);
    inputRef.current?.focus();
  }

  async function coller() {
    if (!isTauri && !navigator.clipboard?.readText) {
      setDialogError("Presse-papiers inaccessible : collez le lien à la main (Ctrl+V).");
      return;
    }
    try {
      const texte = (await lirePressePapiers()).trim();
      if (texte) poser(texte);
    } catch (e) {
      console.warn("[Extensions] presse-papiers illisible :", e);
      setDialogError("Presse-papiers illisible : collez le lien à la main (Ctrl+V).");
    }
  }

  async function choisir(chemin: Promise<string | null>) {
    const p = await chemin;
    if (p) poser(p);
  }

  const catalogue = kind === "marketplace";
  const titre = catalogue ? "Ajouter une source" : "Installer une extension";
  return (
    <>
      <ModalShell label={titre} onClose={onClose} style={{ width: 560 }}>
        <h3 className="lo-groupe-titre">{titre}</h3>
        {dialogError && <div className="locaryn-vp-error">{dialogError}</div>}
        <form className="lo-formulaire" onSubmit={(e) => void submit(e)}>
          <label className="lo-large">
            {catalogue ? "Dépôt GitHub" : "Dépôt, dossier ou archive"}
            <input
              className="locaryn-input"
              ref={inputRef}
              placeholder={catalogue ? "anthropics/claude-code" : "owner/repo"}
              value={spec}
              onChange={(ev) => {
                setSpec(ev.target.value);
                setDialogError(null);
              }}
            />
          </label>
          {!catalogue && (
            <>
              <button type="button" className="locaryn-btn-ghost" onClick={() => void coller()}>
                Coller
              </button>
              <button
                type="button"
                className="locaryn-btn-ghost"
                onClick={() => void choisir(pickFolder())}
              >
                Dossier
              </button>
              <button
                type="button"
                className="locaryn-btn-ghost"
                onClick={() => void choisir(pickAnyFile("Archive ZIP", ["zip"]))}
              >
                Archive ZIP
              </button>
              {suggestions.length > 0 && (
                <select
                  className="locaryn-select"
                  aria-label="Prendre dans le catalogue"
                  value=""
                  onChange={(e) => poser(e.target.value)}
                >
                  <option value="">Catalogue</option>
                  {suggestions.map((s) => (
                    <option key={s.id} value={s.install_source}>
                      {s.display_name}
                    </option>
                  ))}
                </select>
              )}
              <div className="lo-large">
                <Precision titre="Formats acceptés">
                  <code>owner/repo</code>, une adresse GitHub, <code>github:owner/repo@tag</code>,
                  un dossier ou un <code>.zip</code>. Plugins Locaryn et Claude Code, extensions
                  Gemini CLI, paquets OpenCode et <code>.mcp.json</code> sont reconnus seuls.
                </Precision>
              </div>
            </>
          )}
          {previewing && !preview && (
            <p className="lo-regle-aide" role="status">
              Lecture de la source…
            </p>
          )}
          {preview && <ApercuSource apercu={preview} />}
          {previewError && (
            <p className="lo-regle-aide">{`Aperçu indisponible : ${previewError}`}</p>
          )}
          <div className="lo-large lo-fin">
            <button type="button" className="locaryn-btn-ghost" onClick={onClose}>
              Annuler
            </button>
            <button type="submit" className="locaryn-btn-primary" disabled={busy || !spec.trim()}>
              {busy ? "En cours…" : catalogue ? "Ajouter" : "Installer"}
            </button>
          </div>
        </form>
      </ModalShell>

      {pending && (
        <ExtensionPermissionsModal
          extension={pending}
          initialGrants={pendingGrants}
          onFermer={() => {
            // Rien n'est accordé, mais le paquet est posé : la liste doit le
            // montrer, sinon il restait installé sans que rien ne le dise.
            setPending(null);
            void Promise.resolve(onExtensionInstalled?.(pending, false))
              .catch(echecVisible("Actualisation des extensions"))
              .finally(onClose);
          }}
          onDone={async (ext, enable) => {
            // Attendre le callback AVANT de fermer : un échec (ex. panneau
            // parent injoignable) garde la modale ouverte, erreur visible.
            await onExtensionInstalled?.(ext, enable);
            setPending(null);
            onClose();
          }}
        />
      )}
    </>
  );
}
