import { Icon, type IconName, LoSpinner } from "@locaryn/ui-core";
import { useEffect, useRef, useState } from "react";
import { core } from "../../lib/core";
import { pluginBridge } from "../../lib/pluginBridge";
import { type ResolvedSlotContribution, SURFACE } from "./SlotRegistry";

interface Props {
  contribution: ResolvedSlotContribution;
  context?: {
    input?: string;
    setInput?: (text: string | ((prev: string) => string)) => void;
    send?: () => void;
    canCompose?: boolean;
    [key: string]: unknown;
  };
  className?: string;
  style?: React.CSSProperties;
  /** Dans une barre du composeur : l'élément tient dans une case bornée, et
   *  l'attente ou la panne se réduit à une icône. */
  compact?: boolean;
}

const loadedScripts = new Set<string>();

/** Quelle version d'extension a réellement enregistré chaque élément.
 *
 *  Un élément personnalisé ne se redéfinit pas : `customElements.define` lève
 *  sur un nom déjà pris, et les extensions s'en gardent donc par un
 *  `if (!customElements.get(tag))`. La conséquence est silencieuse — le script
 *  de la nouvelle version s'exécute, sa classe est ignorée, et le panneau
 *  continue de tourner sur le code de l'ancienne. Après une mise à jour, on
 *  voyait la version monter dans la liste des extensions sans qu'aucun
 *  changement d'interface n'apparaisse. Seul un rechargement de la vue
 *  remplace la définition. */
const registeredTags = new Map<string, string>();

/** Le côté d'une case du composeur, et ce qu'un arrondi peut lui ajouter. */
const CASE_PX = 34;

/**
 * Marque l'élément plus grand que sa case (`data-deborde`) : la feuille de
 * style le coupe alors, au lieu de le laisser recouvrir le champ et Envoyer.
 * On mesure la boîte de l'élément, pas ce qu'il dessine : un menu en position
 * absolue ne l'agrandit pas et reste donc entier.
 */
function bornerDansSaCase(contenu: HTMLElement, element: HTMLElement): () => void {
  const boite = contenu.parentElement;
  const mesurer = () => {
    const largeur = Math.max(CASE_PX, boite?.clientWidth ?? 0);
    const trop = element.offsetHeight > CASE_PX || element.offsetWidth > largeur + 1;
    contenu.toggleAttribute("data-deborde", trop);
  };
  mesurer();
  const observateur = new ResizeObserver(mesurer);
  observateur.observe(element);
  return () => observateur.disconnect();
}

export function DynamicPluginWidget({ contribution, context, className, style, compact }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Vrai une fois l'élément personnalisé réellement posé dans le conteneur. */
  const [mounted, setMounted] = useState(false);
  const customElementContainerRef = useRef<HTMLDivElement | null>(null);
  /** Le contexte que l'élément a reçu en dernier. */
  const contextePose = useRef<Props["context"]>(undefined);

  // ── Chargement dynamique du script / custom element si requis ──────────
  useEffect(() => {
    if (contribution.type !== "custom-element" && contribution.type !== "script") return;
    if (!contribution.entry) return;

    const scriptKey = `${contribution.extensionId}@${contribution.extensionVersion}:${contribution.entry}`;
    if (loadedScripts.has(scriptKey)) {
      mountCustomElement();
      return;
    }

    let cancelled = false;
    core
      .readExtensionAsset(contribution.extensionId, contribution.entry)
      .then((code) => {
        if (cancelled) return;
        // Un asset vide laissait le cadre sur « Chargement… » indéfiniment :
        // l'extension annonce une interface qu'elle ne livre pas.
        if (!code) {
          setError(`l'extension ne fournit pas ${contribution.entry}`);
          return;
        }
        const tag = contribution.tag?.toLowerCase();
        // La classe en place vient d'une autre version : ce script ne peut pas
        // la remplacer. Recharger est le seul moyen, et c'est sans risque —
        // l'application se réhydrate depuis le socle.
        if (tag && customElements.get(tag)) {
          const registered = registeredTags.get(tag);
          if (registered !== undefined && registered !== contribution.extensionVersion) {
            registeredTags.delete(tag);
            window.location.reload();
            return;
          }
        }
        try {
          // Évaluation isolée du script du plugin avec injection du SDK Locaryn
          const execute = new Function("locaryn", "core", code);
          execute((window as unknown as { locaryn?: unknown }).locaryn || pluginBridge, core);
          loadedScripts.add(scriptKey);
          if (tag && customElements.get(tag)) {
            registeredTags.set(tag, contribution.extensionVersion);
          }
          mountCustomElement();
        } catch (err) {
          console.error(`[Plugin UI] Erreur d'exécution pour ${contribution.id}:`, err);
          setError(String(err));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.warn(`[Plugin UI] Impossible de lire l'asset pour ${contribution.id}:`, err);
          setError(String(err));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    contribution.id,
    contribution.extensionId,
    contribution.extensionVersion,
    contribution.entry,
    contribution.type,
    contribution.tag,
  ]);

  function mountCustomElement() {
    const host = customElementContainerRef.current;
    if (!host || !contribution.tag) return;
    const tag = contribution.tag.toLowerCase();
    if (!customElements.get(tag)) {
      // Le script est passé sans définir l'élément qu'il annonce : le dire,
      // plutôt que de laisser un cadre vide qu'on ne peut pas diagnostiquer.
      if (
        loadedScripts.has(
          `${contribution.extensionId}@${contribution.extensionVersion}:${contribution.entry}`,
        )
      ) {
        setError(`l'extension n'a pas défini l'élément « ${tag} »`);
      }
      return;
    }
    // Déjà monté : ne pas recréer l'élément. Ce montage tournait à chaque
    // rendu du parent, et chaque passage repartait d'un panneau vierge —
    // saisie perdue, requêtes relancées, résultat effacé.
    if (host.firstElementChild?.tagName.toLowerCase() === tag) {
      const existing = host.firstElementChild as unknown as {
        context?: unknown;
        pluginUpdated?: () => void;
      };
      // Seulement s'il a changé : le panneau d'une extension se redessine quand
      // on le lui pose, et cette fonction passe à chaque rendu.
      if (contextePose.current !== context) {
        contextePose.current = context;
        existing.context = context;
      }
      const renderedVersion = host.firstElementChild.getAttribute("data-locaryn-extension-version");
      if (renderedVersion !== contribution.extensionVersion) {
        host.firstElementChild.setAttribute(
          "data-locaryn-extension-version",
          contribution.extensionVersion,
        );
        existing.pluginUpdated?.();
      }
      return;
    }
    host.innerHTML = "";
    const el = document.createElement(tag);
    el.setAttribute("data-locaryn-extension-version", contribution.extensionVersion);
    // De quoi relire ses propres fichiers (`core.readExtensionAsset`), comme
    // le catalogue de modèles qu'elle livre, sans que l'hôte les connaisse.
    el.setAttribute("data-locaryn-extension-id", contribution.extensionId);
    // Lisible depuis CSS sans une ligne de script :
    // `mon-panneau[data-locaryn-surface="desktop"] { … }`.
    el.setAttribute("data-locaryn-surface", SURFACE);
    (el as unknown as { context?: unknown }).context = context;
    contextePose.current = context;
    host.appendChild(el);
    setMounted(true);
    setError(null);
  }

  useEffect(() => {
    if (contribution.type === "custom-element" && contribution.tag) {
      mountCustomElement();
    }
  });

  useEffect(() => {
    const contenu = customElementContainerRef.current;
    const element = mounted && compact ? contenu?.firstElementChild : null;
    if (!contenu || !(element instanceof HTMLElement)) return;
    return bornerDansSaCase(contenu, element);
  }, [mounted, compact]);

  // ── Rendu Custom Element ─────────────────────────────────────────────
  if (contribution.type === "custom-element" && compact) {
    return (
      <div className={`locaryn-extension-case ${className ?? ""}`.trim()} style={style}>
        <div ref={customElementContainerRef} className="locaryn-extension-case-contenu" />
        {!mounted && (
          <span
            className="locaryn-extension-case-attente"
            role={error ? "alert" : "status"}
            title={error ? `Interface indisponible — ${error}` : `${contribution.extensionName}…`}
          >
            {error ? <Icon name="warning" size={15} /> : <LoSpinner size="sm" />}
          </span>
        )}
      </div>
    );
  }

  if (contribution.type === "custom-element") {
    return (
      <div className={className} style={{ display: "block", width: "100%", ...style }}>
        <div ref={customElementContainerRef} style={{ display: "block", width: "100%" }} />
        {!mounted && (
          // Une carte de 32px de marge occupait toute la place d'un panneau
          // alors que la contribution tient parfois dans une barre d'actions.
          // Le rotateur du système suffit : action courte, fin inconnue.
          <div className="locaryn-plugin-loading">
            {!error && <LoSpinner size="sm" />}
            <span className="locaryn-field-hint">
              {error ? `Interface indisponible — ${error}` : `${contribution.extensionName}…`}
            </span>
          </div>
        )}
      </div>
    );
  }

  // ── Rendu Bouton d'action standard ───────────────────────────────────
  async function handleClick() {
    if (contribution.action === "insert") {
      const val = contribution.value ?? "";
      if (context?.setInput) {
        context.setInput((prev: string) => (prev ? `${prev} ${val}` : val));
      } else {
        pluginBridge.registerChatContext(
          () => "",
          () => {},
          () => {},
        );
      }
      return;
    }

    if (contribution.action === "tool") {
      const toolName = contribution.value;
      if (!toolName) return;
      setBusy(true);
      setError(null);
      try {
        const text = await core.runComposerTool(toolName, context?.input ?? "");
        if (text && context?.setInput) {
          context.setInput(text);
        }
      } catch (e) {
        setError(String(e));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (contribution.action === "event") {
      const eventName = contribution.value || `locaryn:action:${contribution.id}`;
      window.dispatchEvent(new CustomEvent(eventName, { detail: { contribution, context } }));
    }
  }

  const iconName = (contribution.icon || "extensions") as IconName;

  return (
    <button
      type="button"
      className={className || "locaryn-chip-btn"}
      title={error || contribution.hint || contribution.label}
      disabled={context?.canCompose === false || busy}
      onClick={handleClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "5px",
        ...style,
      }}
    >
      <span style={{ display: "inline-flex" }}>
        <Icon name={iconName} size={15} />
      </span>
      {contribution.label && <span>{contribution.label}</span>}
    </button>
  );
}
