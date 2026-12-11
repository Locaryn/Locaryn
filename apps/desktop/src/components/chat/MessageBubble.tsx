import { Icon, renderMarkdown } from "@locaryn/ui-core";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ouvrirLien } from "../../lib/apercuPage";
import { core } from "../../lib/core";
import { pickSaveFile } from "../../lib/dialog";
import { useI18n } from "../../lib/i18n";
import { plainSpeedWord } from "../../lib/plainLanguage";
import { ecrirePressePapiersRiche } from "../../lib/pressePapiers";
import { useSimpleUi } from "../../lib/profile";
import type { GraviteNote, NoteReponse } from "../../lib/rapports";
import { splitReasoning } from "../../lib/reasoning";
import { patcherHtml, useTexteFluide } from "../../lib/texteFluide";
import { formatRate } from "../SpeedBadge";
import { NoteReponseBoutons } from "./NoteReponseBoutons";
import { ReasoningBlock } from "./ReasoningBlock";
import { TexteMasque, copiePermise, copierProtege, masquerDom, texteClair } from "./SecretMasque";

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

/** Un média en cours de fabrication : sa place, ses proportions, l'étape. */
export type MediaForge = {
  callId: string;
  /** `image`, `audio`, `video`. */
  kind: string;
  total: number;
  width: number | null;
  height: number | null;
  etape: string | null;
  /** Le rendu n'a pas abouti : ce qu'on en dit à la place des tuiles. */
  failed: string | null;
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
  const heure = d.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const aujourdhui = new Date().toDateString() === d.toDateString();
  const jour = d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
  return {
    court: aujourdhui ? heure : `${jour} · ${heure}`,
    complet: d.toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "medium" }),
  };
}

function echapper(t: string): string {
  return t.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string,
  );
}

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

function sourcePathFromAssetUrl(src: string): string | null {
  try {
    const url = new URL(src);
    if (url.protocol !== "asset:") return null;
    const decoded = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    // convertFileSrc encodes the complete Windows path as one URL segment;
    // POSIX paths need their leading slash restored after URL parsing.
    return /^[A-Za-z]:[\\/]/.test(decoded) || decoded.startsWith("/") ? decoded : `/${decoded}`;
  } catch {
    return null;
  }
}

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
  const simpleUi = useSimpleUi();
  const { lang } = useI18n();
  const [copiedTout, setCopiedTout] = useState(false);
  const heure = horodatage(at);
  const [lightbox, setLightbox] = useState<{ src: string; path?: string } | null>(null);
  const [imageFeedback, setImageFeedback] = useState<string | null>(null);
  const mdRef = useRef<HTMLDivElement | null>(null);
  // Le bouton « Exécuter » est posé une fois par bloc : il appelle toujours la
  // version courante, pas celle du rendu où il est né (dossier, cible WSL).
  const onRunCodeRef = useRef(onRunCode);
  onRunCodeRef.current = onRunCode;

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

  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightbox(null);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [lightbox]);

  async function saveImage() {
    if (!lightbox) return;
    const destination = await pickSaveFile("image.png", ["png", "jpg", "jpeg", "webp"], "Image");
    if (!destination) return;
    try {
      const sourcePath = lightbox.path ?? sourcePathFromAssetUrl(lightbox.src);
      if (sourcePath) {
        await core.saveImageAs(sourcePath, destination);
      } else {
        // Browser/demo fallback for a data URL or a remote image.
        const link = document.createElement("a");
        link.href = lightbox.src;
        link.download = destination.split(/[\\\\/]/).pop() || "image.png";
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      setImageFeedback("Image enregistrée");
    } catch (error) {
      setImageFeedback(`Enregistrement impossible : ${String(error)}`);
    }
  }

  /** Prépare la demande de retouche : le modèle appelle l'outil d'édition avec
   *  le chemin de cette image, la personne n'a plus qu'à dire quoi changer. */
  function editImage() {
    if (!lightbox) return;
    const path = lightbox.path ?? sourcePathFromAssetUrl(lightbox.src);
    if (!path) return;
    window.dispatchEvent(
      new CustomEvent("locaryn:compose", { detail: `Retouche l'image ${path} : ` }),
    );
    setLightbox(null);
  }

  async function copyImage() {
    if (!lightbox) return;
    try {
      const response = await fetch(lightbox.src);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
        throw new Error("presse-papier image indisponible");
      }
      await navigator.clipboard.write([new ClipboardItem({ [blob.type || "image/png"]: blob })]);
      setImageFeedback("Image copiée");
    } catch (error) {
      setImageFeedback(`Copie impossible : ${String(error)}`);
    }
  }

  function imageViewer() {
    if (!lightbox) return null;
    return (
      <div
        className="locaryn-image-lightbox"
        role="presentation"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) setLightbox(null);
        }}
      >
        <div
          className="locaryn-image-lightbox-dialog"
          role="dialog"
          aria-modal="true"
          aria-label="Image agrandie"
        >
          <div className="locaryn-image-lightbox-toolbar">
            <button type="button" className="locaryn-image-lightbox-action" onClick={saveImage}>
              <Icon name="download" size={14} /> Enregistrer sous
            </button>
            <button type="button" className="locaryn-image-lightbox-action" onClick={copyImage}>
              Copier l'image
            </button>
            {(lightbox.path ?? sourcePathFromAssetUrl(lightbox.src)) && (
              <button type="button" className="locaryn-image-lightbox-action" onClick={editImage}>
                Retoucher
              </button>
            )}
            <button
              type="button"
              className="locaryn-image-lightbox-close"
              onClick={() => setLightbox(null)}
              aria-label="Fermer l'image agrandie"
              title="Fermer"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          <img className="locaryn-image-lightbox-image" src={lightbox.src} alt="Image agrandie" />
          {imageFeedback && (
            <div className="locaryn-image-lightbox-feedback" role="status">
              {imageFeedback}
            </div>
          )}
        </div>
      </div>
    );
  }

  // The markdown renderer emits raw <pre class="md-code">; enhance each block
  // with a Copy (and, for runnable languages, an Exec) toolbar. Done on the DOM
  // because the HTML is injected, not composed from React children.
  // Avant l'affichage (useLayoutEffect) : le HTML est patché, pas réinjecté,
  // et un bloc de code apparu reçoit sa barre dans la même image — plus de
  // saut à chaque jeton.
  useLayoutEffect(() => {
    const root = mdRef.current;
    if (!root) return;
    patcherHtml(root, renderMarkdown(answer));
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
      copyBtn.textContent = "Copier";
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
        copyBtn.textContent = ok ? "Copié" : refuse ? "Refusé" : "Échec";
        window.setTimeout(() => {
          copyBtn.textContent = "Copier";
        }, 1500);
      };
      bar.appendChild(copyBtn);

      if (onRunCode && RUNNABLE[lang]) {
        const runBtn = document.createElement("button");
        runBtn.type = "button";
        runBtn.className = "md-code-btn md-code-run";
        const linux = ["Shell", "Python", "Node"].includes(RUNNABLE[lang]);
        runBtn.textContent =
          runTarget && linux ? `▶ Exécuter (${runTarget})` : `▶ Exécuter (${RUNNABLE[lang]})`;
        runBtn.onclick = () => onRunCodeRef.current?.(lireCode(), lang);
        bar.appendChild(runBtn);
      }

      pre.prepend(bar);
    }
    // Après la barre : le bouton Copier a lu le code en clair, protégé par
    // la vérification d'identité ; l'écran, lui, ne montre que le début.
    masquerDom(root);
  }, [answer, onRunCode, runTarget]);

  async function copy() {
    try {
      // The answer, not the scratchpad: nobody wants to paste the model's
      // deliberation into a document.
      if (!(await copierProtege(role === "assistant" ? splitReasoning(text).answer : text))) return;
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (err) {
      console.warn("Copie du message impossible :", err);
    }
  }

  /** Copier le message entier : texte, images intégrées, noms des fichiers. */
  async function copierTout() {
    const fichiers = (attachments ?? []).map((a) => a.name);
    const html = [
      text ? `<p>${echapper(text).replace(/\n/g, "<br>")}</p>` : "",
      ...(images ?? []).map((src) => `<p><img src="${src}" alt="image jointe"></p>`),
      ...fichiers.map((f) => `<p>📎 ${echapper(f)}</p>`),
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
      console.warn("Copie du message complet impossible :", err);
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
    const corps = echec
      ? (text ?? "").replace(/^\[/, "").replace(/\]\s*$/, "")
      : (text ?? "").slice(rapport[0].length).trim();
    return (
      <div className="locaryn-msg-row">
        <div className="locaryn-subagent-report">
          <div className="locaryn-subagent-report-head">
            <Icon name="users-three" size={14} />
            {echec ? "Sous-agent en échec" : "Compte rendu du sous-agent"} « {nom} » · envoyé
            automatiquement au modèle
          </div>
          {corps && (
            <div className="locaryn-msg-text">
              <TexteMasque texte={corps} />
            </div>
          )}
        </div>
      </div>
    );
  }

  if (role === "user") {
    const joints = (images?.length ?? 0) + (attachments?.length ?? 0) > 0;
    return (
      <div className="locaryn-msg-row locaryn-msg-row-user">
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
              {copied ? "Copié ✓" : joints ? "Copier le texte" : "Copier"}
            </button>
            {joints && (
              <button
                type="button"
                className="locaryn-msg-action"
                data-done={copiedTout}
                aria-live="polite"
                onClick={() => void copierTout()}
              >
                {copiedTout ? "Copié ✓" : "Copier tout"}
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
              <div className="locaryn-msg-images">
                {images.map((src, i) => (
                  <img
                    // L'indice : la même image peut être jointe deux fois.
                    key={`${i}:${src}`}
                    src={src}
                    alt="attachment"
                    className="locaryn-msg-image locaryn-msg-image-clickable"
                    onClick={() => setLightbox({ src, path: imagePaths?.[i] })}
                  />
                ))}
              </div>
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
        {imageViewer()}
      </div>
    );
  }

  return (
    <div className="locaryn-msg-row locaryn-msg-row-assistant">
      <div className="locaryn-msg-meta">
        <span className="locaryn-msg-avatar" aria-hidden="true" />
        <span className="locaryn-msg-author">Locaryn</span>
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
          {copied ? "Copié ✓" : "Copier"}
        </button>
        {onRate && <NoteReponseBoutons onRate={onRate} />}
      </div>
      <ReasoningBlock reasoning={reasoning} inProgress={reasoningInProgress} />
      <div
        ref={mdRef}
        className="locaryn-msg-md"
        onClick={surClicDeLien}
        // Rempli par `patcherHtml` (effet ci-dessus). renderMarkdown échappe tout
        // le HTML source avant d'injecter ses propres balises (modèle de sûreté
        // en tête de packages-ui/core/src/markdown.ts).
      />
      {((images && images.length > 0) || (forge && forge.kind !== "audio")) && (
        <div
          className={`locaryn-msg-images${forged ? " locaryn-msg-images--generated" : ""}`}
          data-count={forge ? forge.total : images?.length}
        >
          {images?.map((src, i) => (
            <img
              // L'indice : deux variantes peuvent être identiques.
              key={`${i}:${src}`}
              src={src}
              alt="génération"
              className={`locaryn-msg-image locaryn-msg-image-clickable${forged ? " locaryn-msg-image-pop" : ""}`}
              style={
                forge?.width && forge.height
                  ? { aspectRatio: `${forge.width} / ${forge.height}` }
                  : undefined
              }
              onClick={() => setLightbox({ src, path: imagePaths?.[i] })}
            />
          ))}
          {forge &&
            !forge.failed &&
            Array.from({ length: Math.max(0, forge.total - (images?.length ?? 0)) }, (_, i) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: une tuile n'a pas d'autre identité que sa place, et elle disparaît quand son image arrive.
                key={`forge-${i}`}
                className="locaryn-forge"
                role="img"
                aria-label="Image en cours de création"
                style={{ aspectRatio: `${forge.width ?? 1} / ${forge.height ?? 1}` }}
              >
                <span className="locaryn-forge-dots" />
                <span className="locaryn-forge-glow" />
              </div>
            ))}
        </div>
      )}
      {forge?.kind === "audio" && !forge.failed && (
        <div className="locaryn-forge-audio" role="img" aria-label="Voix en cours de synthèse">
          {[0, 1, 2, 3, 4, 5, 6].map((b) => (
            <span key={b} style={{ animationDelay: `${b * 110}ms` }} />
          ))}
        </div>
      )}
      {forge &&
        (forge.failed ? (
          <div className="locaryn-forge-caption is-failed">{forge.failed}</div>
        ) : (
          forge.etape && <div className="locaryn-forge-caption">{forge.etape}</div>
        ))}
      {speed && speed.generation > 0 && (
        <div
          className="locaryn-msg-speed"
          title={`${speed.generated} jetons écrits à ${formatRate(speed.generation)} par seconde ; le prompt a été lu à ${formatRate(speed.prompt)} par seconde. Mesuré par le moteur.`}
        >
          <Icon name="speed" size={12} />
          {simpleUi ? (
            <span>{plainSpeedWord(speed.generation, lang)}</span>
          ) : (
            <>
              <span>{formatRate(speed.generation)} t/s</span>
              <span className="locaryn-msg-speed-sep" aria-hidden="true">
                ·
              </span>
              <span>{speed.generated} jetons</span>
            </>
          )}
        </div>
      )}
      {imageViewer()}
    </div>
  );
}
