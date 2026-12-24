import { Icon, LoSpinner, echecVisible, isIconName, texteErreur } from "@locaryn/ui-core";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/core";
import { type ResolvedSlotContribution, SURFACE } from "./SlotRegistry";

/** Ce qu'une contribution peut lire et faire là où elle est posée. */
export interface ContexteEmplacement {
  input?: string;
  setInput?: (text: string | ((prev: string) => string)) => void;
  send?: () => void;
  canCompose?: boolean;
  onNavigate?: (destination: string) => void;
  [key: string]: unknown;
}

interface Props {
  contribution: ResolvedSlotContribution;
  context?: ContexteEmplacement;
  /** Un panneau entier prend toute la largeur ; un bouton, sa place. */
  panneau?: boolean;
}

type PluginApi = {
  version: string;
  chat: {
    getText: () => string;
    setText: (text: string) => void;
    insertText: (text: string) => void;
    submit: () => void;
    getSessionId: () => string | null;
  };
  /** Où ce panneau tourne : `desktop`, `mobile` ou `web`. */
  surface: string;
  files: { assetUrl: (path: string) => string };
  tools: { invoke: (tool: string, input: string | Record<string, unknown>) => Promise<unknown> };
  ui: {
    showToast: (message: string, type?: string) => void;
    dispatchAction: (name: string, payload?: unknown) => void;
  };
  events: {
    on: (name: string, handler: (data: unknown) => void) => () => void;
    emit: (name: string, data?: unknown) => void;
  };
};

const loadedScripts = new Set<string>();
const listeners = new Map<string, Set<(data: unknown) => void>>();

function installBridge(): PluginApi {
  const target = window as unknown as { locaryn?: PluginApi; LocarynPluginAPI?: PluginApi };
  if (target.locaryn) return target.locaryn;
  const plugin: PluginApi = {
    version: "1.0.0",
    surface: SURFACE,
    chat: {
      getText: () => "",
      setText: () => {},
      insertText: () => {},
      submit: () => {},
      getSessionId: () => null,
    },
    files: {
      // The phone receives generated artifacts through the chat stream. This
      // fallback is only for an extension gallery and is intentionally not a
      // raw filesystem access API.
      assetUrl: (path) => path,
    },
    tools: {
      invoke: (tool, input) => {
        let args: Record<string, unknown>;
        if (typeof input === "string") {
          try {
            args = JSON.parse(input) as Record<string, unknown>;
          } catch {
            args = { text: input };
          }
        } else {
          args = input;
        }
        return api.invokeExtensionTool(tool, args);
      },
    },
    ui: {
      showToast: (message, type = "info") => {
        window.dispatchEvent(new CustomEvent("locaryn:toast", { detail: { message, type } }));
      },
      dispatchAction: (name, payload) => {
        window.dispatchEvent(new CustomEvent(`locaryn:action:${name}`, { detail: payload }));
      },
    },
    events: {
      on: (name, handler) => {
        let group = listeners.get(name);
        if (!group) {
          group = new Set();
          listeners.set(name, group);
        }
        group.add(handler);
        return () => group?.delete(handler);
      },
      emit: (name, data) => {
        for (const handler of listeners.get(name) ?? []) handler(data);
      },
    },
  };
  target.locaryn = plugin;
  target.LocarynPluginAPI = plugin;
  return plugin;
}

/** Charger le code d'une extension, une seule fois par fichier. */
async function charger(extensionId: string, entree: string): Promise<void> {
  const plugin = installBridge();
  const cle = `${extensionId}:${entree}`;
  if (loadedScripts.has(cle)) return;
  const source = await api.readExtensionAsset(extensionId, entree);
  if (loadedScripts.has(cle)) return;
  new Function("locaryn", "core", source)(plugin, api);
  loadedScripts.add(cle);
}

/** Le composant qu'une extension dessine elle-même. */
function ComposantExtension({ contribution, context, panneau }: Props) {
  const { extensionId, entry, tag } = contribution;
  const [etat, setEtat] = useState<"charge" | "pret" | "absent">("charge");
  const [erreur, setErreur] = useState<string | null>(null);
  const boite = useRef<HTMLDivElement | null>(null);
  const element = useRef<(HTMLElement & { context?: unknown }) | null>(null);
  const contexteRef = useRef(context);
  contexteRef.current = context;

  useEffect(() => {
    let annule = false;
    const nom = tag?.toLowerCase();
    const monter = async () => {
      if (!nom || !entry) throw new Error("aucun composant déclaré");
      await charger(extensionId, entry);
      if (annule || !boite.current) return;
      if (!customElements.get(nom)) throw new Error("le composant n'a pas été enregistré");
      const el: HTMLElement & { context?: unknown } = document.createElement(nom);
      // Lisible depuis CSS sans une ligne de script :
      // `mon-panneau[data-locaryn-surface="mobile"] { … }`.
      el.setAttribute("data-locaryn-surface", SURFACE);
      el.context = contexteRef.current;
      element.current = el;
      boite.current.replaceChildren(el);
      setEtat("pret");
    };
    monter().catch((e) => {
      if (annule) return;
      setErreur(texteErreur(e));
      setEtat("absent");
    });
    return () => {
      annule = true;
      element.current = null;
      boite.current?.replaceChildren();
    };
  }, [extensionId, entry, tag]);

  // Le contexte change à chaque frappe : l'élément le reçoit, il n'est pas
  // recréé — il perdait son état à chaque lettre.
  useEffect(() => {
    if (element.current) element.current.context = context;
  }, [context]);

  return (
    <>
      {etat === "charge" && panneau && <LoSpinner label="Ouverture de l'extension" />}
      {erreur && (
        <p className="lo-erreur" role="alert">
          Interface de l'extension indisponible : {erreur}
        </p>
      )}
      <div ref={boite} className={panneau ? "lm-panneau" : "lm-widget"} />
    </>
  );
}

/** Une action décrite par le manifeste : l'application dessine le bouton. */
function BoutonExtension({ contribution, context }: Props) {
  const [occupe, setOccupe] = useState(false);
  const { action, id, value, label, hint, icon } = contribution;

  async function agir() {
    if (action === "insert") {
      const ajout = value ?? "";
      context?.setInput?.((avant) => (avant ? `${avant} ${ajout}` : ajout));
    } else if (action === "navigate") {
      context?.onNavigate?.(value ?? id);
    } else if (action === "tool" && value) {
      setOccupe(true);
      try {
        const texte = await api.runComposerTool(value, context?.input ?? "");
        if (texte) context?.setInput?.(texte);
      } catch (e) {
        echecVisible(label || id)(e);
      } finally {
        setOccupe(false);
      }
    }
  }

  return (
    <button
      type="button"
      className="lo-icone"
      disabled={occupe || context?.canCompose === false}
      onClick={() => void agir()}
      aria-label={label || id}
      title={hint || label || id}
    >
      {occupe ? (
        <LoSpinner size="sm" />
      ) : (
        <Icon name={isIconName(icon) ? icon : "extensions"} size={19} />
      )}
    </button>
  );
}

export function DynamicPluginWidget(props: Props) {
  const { type } = props.contribution;
  if (type === "custom-element" || type === "script") return <ComposantExtension {...props} />;
  return <BoutonExtension {...props} />;
}
