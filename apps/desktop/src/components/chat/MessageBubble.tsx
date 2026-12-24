import type { MediaForge } from "@locaryn/ui-chat";
import { Icon, renderMarkdownBlocs } from "@locaryn/ui-core";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ouvrirLien } from "../../lib/apercuPage";
import { langueDesDates } from "../../lib/dates";
import { t } from "../../lib/i18n";
import { echecVisible } from "../../lib/messages";
import { ecrirePressePapiersRiche } from "../../lib/pressePapiers";
import type { GraviteNote, NoteReponse } from "../../lib/rapports";
import { splitReasoning } from "../../lib/reasoning";
import { patcherBlocs, useTexteFluide } from "../../lib/texteFluide";
import { ImagesDuMessage, SuiviDeForge } from "./ImagesDuMessage";
import { PiedReponse } from "./PiedReponse";
import { ReasoningBlock } from "./ReasoningBlock";
import {
  TexteMasque,
  copiePermise,
  copierProtege,
  masquerDom,
  texteClair,
  texteMasque,
} from "./SecretMasque";

export type { MediaForge };

/** Un fichier joint à un message, tel qu'il s'affiche dans la bulle. */
export type MessageAttachment = {
  kind: "text" | "audio" | "video" | "other";
  name: string;
  /** Adresse locale du fichier, pour le lire ici : audio et vidéo seulement.
   *  Elle ne survit pas au rechargement — le message, lui, ne garde que du texte. */
  url?: string;
};

const ATTACHMENT_LABEL: Record<MessageAttachment["kind"], string> = {
  text: "Document",
  audio: "Audio",
  video: "Vidéo",
  other: "Autre",
};

/** Ce que le moteur a mesuré pour une réponse. */
export type MessageSpeed = {
  /** Jetons écrits. */
  generated: number;
  /** Jetons écrits par seconde. */
  generation: number;
  /** Jetons de prompt lus par seconde. */
  prompt: number;
};

type Props = {
  role: "user" | "assistant";
  text: string;
  /** data-URL or asset URLs rendered in the message. */
  images?: string[];
  /** Native source paths for generated images, when available. */
  imagePaths?: Array<string | undefined>;
  /** Le message est encore en cours d'écriture. Faux (ou absent) : la
   *  réflexion qu'un modèle n'a pas refermée est terminée, pas « en cours »
   *  — il s'est arrêté, coupé ou interrompu, et la barre ne doit plus
   *  paraître active. */
  enCours?: boolean;
  /** Show the Edit action (last user message, not streaming). */
  canEdit?: boolean;
  onEdit?: () => void;
  /** Run a code block from the answer (the panel asks for confirmation). */
  onRunCode?: (code: string, lang: string) => void;
  /** Où les blocs shell s'exécutent quand ce n'est pas sur Windows
   *  (« WSL · Ubuntu ») : affiché sur le bouton. */
  runTarget?: string | null;
  /** La vitesse mesurée pour cette réponse (assistant seulement). */
  speed?: MessageSpeed;
  /** Les fichiers joints qui ne sont pas des images (message de l'utilisateur). */
  attachments?: MessageAttachment[];
  /** Un média en cours de création (assistant) : tuiles animées à sa place. */
  forge?: MediaForge;
  /** Les images de ce message viennent d'être créées : elles apparaissent
   *  avec une animation au lieu de surgir. */
  forged?: boolean;
  /** Quand le message a été envoyé ou la réponse commencée (ISO 8601). */
  at?: string;
  /** Noter la réponse (assistant, réponse terminée) : envoie le rapport anonyme. */
  onRate?: (note: NoteReponse, gravite: GraviteNote) => Promise<void>;
};

/** « 14:03:22 » aujourd'hui, « 15/10 · 14:03:22 » un autre jour. */
function horodatage(at?: string): { court: string; complet: string } | null {
  if (!at) return null;
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return null;
  const langue = langueDesDates();
  const heure = d.toLocaleTimeString(langue, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const aujourdhui = new Date().toDateString() === d.toDateString();
  const jour = d.toLocaleDateString(langue, { day: "2-digit", month: "2-digit" });
  return {
    court: aujourdhui ? heure : `${jour} · ${heure}`,
    complet: d.toLocaleString(langue, { dateStyle: "full", timeStyle: "medium" }),
  };
}

/** Ce que dit le service quand on arrête un sous-agent (voir `sous_agents.rs`). */
const ARRETE_PAR_LA_PERSONNE = "arrêté par la personne";

function echapper(t: string): string {
  return t.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string,
  );
}

/** Un raisonnement répète volontiers le jeton qu'on vient de lui coller. */
const montrerMasque = (texte: string, cliquable: boolean) =>
  cliquable ? <TexteMasque texte={texte} /> : texteMasque(texte);

/** Languages we can actually execute on the user's machine. */
const RUNNABLE: Record<string, string> = {
  python: "Python",
  py: "Python",
  bash: "Shell",
  sh: "Shell",
  shell: "Shell",
  powershell: "PowerShell",
  ps1: "PowerShell",
  zsh: "Shell",
  pwsh: "PowerShell",
  javascript: "Node",
  js: "Node",
  node: "Node",
  // Invite de commandes Windows (exécuté par cmd.exe, voir snippets.rs).
  cmd: "Invite de commandes",
  bat: "Invite de commandes",
  batch: "Invite de commandes",
  // Not executed on the machine: rendered live in the preview panel.
  html: "Aperçu",
  htm: "Aperçu",
  svg: "Aperçu",
};

/**
 * Un clic sur un lien d'une réponse : il s'ouvre dans le navigateur intégré.
 * Laissé à la vue web, un lien `target="_blank"` n'ouvrait rien du tout.
 */
function surClicDeLien(e: React.MouseEvent<HTMLDivElement>) {
  const lien = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
  if (!lien || !/^https?:/i.test(lien.href)) return;
  e.preventDefault();
  ouvrirLien(lien.href);
}

export function MessageBubble({
  role,
  text,
  images,
  imagePaths,
  enCours = false,
  canEdit,
  onEdit,
  onRunCode,
  runTarget,
  speed,
  attachments,
  forge,
  forged,
  at,
  onRate,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [copiedTout, setCopiedTout] = useState(false);
  // Formater une date coûte : une fois par message, pas à chaque image du flux.
  const heure = useMemo(() => horodatage(at), [at]);
  const mdRef = useRef<HTMLDivElement | null>(null);
  // Le bouton « Exécuter » est posé une fois par bloc : il appelle toujours la
  // version courante, pas celle du rendu où il est né (dossier, cible WSL).
  const onRunCodeRef = useRef(onRunCode);
  onRunCodeRef.current = onRunCode;
  const executable = onRunCode !== undefined;

  // Reasoning models stream their scratchpad inline with the reply. Split it
  // out so the answer is what the reader sees; the deliberation stays folded.
  // Le texte en cours d'écriture se dévoile régulièrement, réflexion comprise.
  const fluide = useTexteFluide(text);
  const separe =
    role === "assistant"
      ? splitReasoning(fluide)
      : { reasoning: "", answer: text, reasoningInProgress: false };
  const { reasoning, answer } = separe;
  const reasoningInProgress = separe.reasoningInProgress && enCours;

  // The markdown renderer emits raw <pre class="md-code">; enhance each block
  // with a Copy (and, for runnable languages, an Exec) toolbar. Done on the DOM
  // because the HTML is injected, not composed from React children.
  // Avant l'affichage (useLayoutEffect) : le HTML est patché, pas réinjecté,
  // et un bloc de code apparu reçoit sa barre dans la même image — plus de
  // saut à chaque jeton.
  useLayoutEffect(() => {
    const root = mdRef.current;
    if (!root) return;
    patcherBlocs(root, renderMarkdownBlocs(answer));
    for (const pre of root.querySelectorAll<HTMLPreElement>("pre.md-code")) {
      if (pre.dataset.enhanced === "1") continue;
      pre.dataset.enhanced = "1";
      // Le code se lit au clic : pendant l'écriture, le bloc s'allonge encore.
      const lireCode = () => texteClair(pre.querySelector("code"));
      const lang = (pre.dataset.lang || "").toLowerCase();

      const bar = document.createElement("div");
      bar.className = "md-code-bar";
      if (lang) {
        const tag = document.createElement("span");
        tag.className = "md-code-lang";
        tag.textContent = lang;
        bar.appendChild(tag);
      }

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "md-code-btn";
      copyBtn.textContent = t("Copier");
      copyBtn.onclick = async () => {
        // navigator.clipboard needs a focused document; fall back to a hidden
        // textarea + execCommand so copying works in every embedding context.
        let ok = false;
        const code = lireCode();
        let refuse = false;
        try {
          ok = await copierProtege(code);
          refuse = !ok;
        } catch {
          try {
            const ta = document.createElement("textarea");
            ta.value = code;
            ta.style.position = "fixed";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            ok = document.execCommand("copy");
            document.body.removeChild(ta);
          } catch {
            ok = false;
          }
        }
        copyBtn.textContent = t(ok ? "Copié" : refuse ? "Refusé" : "Échec");
        window.setTimeout(() => {
          copyBtn.textContent = t("Copier");
        }, 1500);
      };
      bar.appendChild(copyBtn);

      if (executable && RUNNABLE[lang]) {
        const runBtn = document.createElement("button");
        runBtn.type = "button";
        runBtn.className = "md-code-btn md-code-run";
        const linux = ["Shell", "Python", "Node"].includes(RUNNABLE[lang]);
        runBtn.textContent = t(`Exécuter (${runTarget && linux ? runTarget : RUNNABLE[lang]})`);
        runBtn.onclick = () => onRunCodeRef.current?.(lireCode(), lang);
        bar.appendChild(runBtn);
      }

      pre.prepend(bar);
    }
    // Après la barre : le bouton Copier a lu le code en clair, protégé par
    // la vérification d'identité ; l'écran, lui, ne montre que le début.
    masquerDom(root);
    // `executable`, pas `onRunCode` : une fonction neuve à chaque rendu du
    // panneau faisait relire tout le Markdown de tous les messages.
  }, [answer, executable, runTarget]);

  async function copy() {
    try {
      // The answer, not the scratchpad: nobody wants to paste the model's
      // deliberation into a document.
      if (!(await copierProtege(role === "assistant" ? splitReasoning(text).answer : text))) return;
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (err) {
      echecVisible("Copie du message")(err);
    }
  }

  /** Copier le message entier : texte, images intégrées, noms des fichiers. */
  async function copierTout() {
    const fichiers = (attachments ?? []).map((a) => a.name);
    const html = [
      text ? `<p>${echapper(text).replace(/\n/g, "<br>")}</p>` : "",
      ...(images ?? []).map((src) => `<p><img src="${src}" alt="image jointe"></p>`),
      ...fichiers.map((f) => `<p>[fichier joint : ${echapper(f)}]</p>`),
    ].join("");
    const texte = [text, ...fichiers.map((f) => `[fichier joint : ${f}]`)]
      .filter(Boolean)
      .join("\n");
    try {
      if (!(await copiePermise(texte))) return;
      await ecrirePressePapiersRiche(html, texte);
      setCopiedTout(true);
      setTimeout(() => setCopiedTout(false), 1500);
    } catch (err) {
      echecVisible("Copie du message")(err);
    }
  }

  // Le compte rendu d'un sous-agent part dans la conversation comme un
  // message, pour que le modèle enchaîne. Affiché en bulle « utilisateur »,
  // il passait pour un message que la personne n'avait jamais écrit.
  const rapport =
    role === "user"
      ? /^\[(?:Compte rendu du sous-agent « (.+?) »\]|Le sous-agent « (.+?) » n'a pas abouti)/.exec(
          text ?? "",
        )
      : null;
  if (rapport) {
    const nom = rapport[1] ?? rapport[2];
    const echec = rapport[2] !== undefined;
    // Arrêté d'un clic : ce n'est pas une panne, et il n'y a rien à lire.
    const arrete = echec && (text ?? "").includes(ARRETE_PAR_LA_PERSONNE);
    const corps = arrete
      ? ""
      : echec
        ? (text ?? "").replace(/^\[/, "").replace(/\]\s*$/, "")
        : (text ?? "").slice(rapport[0].length).trim();
    return (
      <div className="locaryn-rapport">
        <div className="locaryn-rapport-tete">
          <Icon name="users-three" size={14} />
          <span>
            {arrete
              ? `Sous-agent « ${nom} » arrêté, le modèle en est informé`
              : echec
                ? `Le sous-agent « ${nom} » a échoué, le modèle en est informé`
                : `Compte rendu du sous-agent « ${nom} », envoyé au modèle`}
          </span>
        </div>
        {corps && (
          <div className="locaryn-msg-text">
            <TexteMasque texte={corps} />
          </div>
        )}
      </div>
    );
  }

  if (role === "user") {
    const joints = (images?.length ?? 0) + (attachments?.length ?? 0) > 0;
    return (
      <div className="locaryn-msg-demande">
        <div className="locaryn-msg-user-cadre">
          {/* Hors de la bulle, à sa gauche : la barre apparaît au survol sans
            rien pousser — le fil ne bouge plus sous le curseur. */}
          <div className="locaryn-msg-barre">
            {heure && (
              <time className="locaryn-msg-heure" dateTime={at} title={heure.complet}>
                {heure.court}
              </time>
            )}
            <button
              type="button"
              className="locaryn-msg-action"
              data-done={copied}
              aria-live="polite"
              onClick={copy}
            >
              {copied ? "Copié" : joints ? "Copier le texte" : "Copier"}
            </button>
            {joints && (
              <button
                type="button"
                className="locaryn-msg-action"
                data-done={copiedTout}
                aria-live="polite"
                onClick={() => void copierTout()}
              >
                {copiedTout ? "Copié" : "Copier tout"}
              </button>
            )}
            {canEdit && onEdit && (
              <button type="button" className="locaryn-msg-action" onClick={onEdit}>
                Modifier
              </button>
            )}
          </div>
          <div className="locaryn-msg locaryn-msg-user">
            {images && images.length > 0 && (
              <ImagesDuMessage images={images} chemins={imagePaths} nom="Image jointe" />
            )}
            {attachments && attachments.length > 0 && (
              <div className="locaryn-msg-files">
                {attachments.map((a) =>
                  a.kind === "audio" && a.url ? (
                    <figure key={a.name} className="locaryn-msg-media">
                      <figcaption className="locaryn-msg-file-name" title={a.name}>
                        {a.name}
                      </figcaption>
                      <audio controls preload="metadata" src={a.url} />
                    </figure>
                  ) : a.kind === "video" && a.url ? (
                    <figure key={a.name} className="locaryn-msg-media">
                      <video
                        controls
                        preload="metadata"
                        src={a.url}
                        className="locaryn-msg-video"
                      />
                      <figcaption className="locaryn-msg-file-name" title={a.name}>
                        {a.name}
                      </figcaption>
                    </figure>
                  ) : (
                    <span key={a.name} className="locaryn-msg-file" title={a.name}>
                      <span className="locaryn-msg-file-name">{a.name}</span>
                      <span className="locaryn-attach-doc-type">{ATTACHMENT_LABEL[a.kind]}</span>
                    </span>
                  ),
                )}
              </div>
            )}
            {text && (
              <div className="locaryn-msg-text">
                <TexteMasque texte={text} />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="locaryn-msg-reponse">
      <ReasoningBlock
        reasoning={reasoning}
        inProgress={reasoningInProgress}
        montrer={montrerMasque}
      />
      <div
        ref={mdRef}
        className="locaryn-msg-row locaryn-msg-md"
        onClick={surClicDeLien}
        // Rempli par `patcherBlocs` (effet ci-dessus). Le rendu échappe tout
        // le HTML source avant d'injecter ses propres balises (modèle de sûreté
        // en tête de packages-ui/core/src/markdown.ts).
      />
      {((images && images.length > 0) || (forge && forge.kind !== "audio")) && (
        <ImagesDuMessage
          images={images ?? []}
          chemins={imagePaths}
          forge={forge}
          neuves={forged}
          nom="Image créée"
        />
      )}
      {forge && <SuiviDeForge forge={forge} />}
      {!enCours && !forge && (
        <PiedReponse
          copie={copied}
          onCopier={() => void copy()}
          onRate={onRate}
          heure={heure}
          at={at}
          speed={speed}
        />
      )}
    </div>
  );
}
