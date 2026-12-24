import { Icon, LoProgress, LoSpinner } from "@locaryn/ui-core";
import { useEffect, useRef, useState } from "react";
import { INSTALL_LABEL_PREFIX } from "../lib/extensionInstallProgress";
import { ecrirePressePapiers } from "../lib/pressePapiers";
import { type AppTask, TASK_META, taskCenter, useTasks } from "../lib/taskCenter";

/** Le plan d'une tâche, étape par étape. */
export function Plan({ t }: { t: AppTask }) {
  const rang = t.stepIndex ?? 0;
  return (
    <ol className="lt-plan">
      {t.steps?.map((etape, i) => {
        const courante = i === rang && t.status === "running";
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: le plan est figé à la création de la tâche, et deux étapes peuvent porter le même texte
          <li key={i} aria-current={courante ? "step" : undefined}>
            <i className="la-pt" data-etat={i < rang ? "fini" : courante ? "cours" : "attente"} />
            <span data-no-translate>{etape}</span>
          </li>
        );
      })}
    </ol>
  );
}

type Props = {
  ouvert: boolean;
  onOuvrir: (ouvert: boolean) => void;
  onAnnulerTelechargement: () => void;
};

async function copyText(text: string): Promise<boolean> {
  try {
    await ecrirePressePapiers(text);
    return true;
  } catch {
    // Tauri/WebView permissions can reject navigator.clipboard. Keep the same
    // fallback as the chat copy action so an error is never trapped in the UI.
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      return copied;
    } catch {
      return false;
    }
  }
}

/**
 * Le centre d'activité, dans la barre du haut.
 *
 * La cloche n'existe que lorsqu'elle a quelque chose à dire : un travail en
 * cours, ou une fin que personne n'a lue. Le reste du temps, le menu de la
 * barre ouvre le panneau. Chaque entrée s'ignore seule ; « Tout effacer »
 * vide la pile.
 */
export function TaskCenter({ ouvert, onOuvrir, onAnnulerTelechargement }: Props) {
  const tasks = useTasks();
  const [copyFeedback, setCopyFeedback] = useState<{ id: string; text: string } | null>(null);
  const panelRef = useRef<HTMLDialogElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  // Un clic dehors ou Échap ferme le panneau.
  useEffect(() => {
    if (!ouvert) return;
    taskCenter.markAllRead();
    function onDocDown(e: MouseEvent) {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      onOuvrir(false);
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onOuvrir(false);
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onEsc);
    };
  }, [ouvert, onOuvrir]);

  const running = tasks.filter((t) => t.status === "running");
  const unread = tasks.filter((t) => !t.read).length;
  const summary =
    running.length > 0
      ? `${running.length} tâche${running.length > 1 ? "s" : ""} en cours`
      : tasks.length > 0
        ? `${tasks.length} récente${tasks.length > 1 ? "s" : ""}`
        : "Aucune tâche";
  const parts = running.map((t) => t.progress).filter((p): p is number => p !== undefined);

  return (
    <>
      {(running.length > 0 || unread > 0) && (
        <button
          ref={btnRef}
          type="button"
          className={`lc-cloche${unread > 0 ? " is-nouveau" : ""}`}
          onClick={() => onOuvrir(!ouvert)}
          aria-expanded={ouvert}
          aria-label={`Activité : ${summary}`}
          title={running[0]?.label ?? summary}
        >
          {running.length > 0 ? <LoSpinner size="sm" /> : <Icon name="bell-ringing" size={18} />}
          {parts.length > 0 && (
            <span data-no-translate>{`${Math.round(Math.min(...parts))} %`}</span>
          )}
        </button>
      )}

      {ouvert && (
        // `dialog open` : l'élément natif porte la sémantique sans réclamer le
        // fond modal — ce panneau est ancré en haut à droite et laisse le reste
        // de l'application utilisable.
        <dialog open ref={panelRef} className="locaryn-notif-panel" aria-label="Activité">
          <div className="locaryn-notif-head">
            <strong>Activité</strong>
            <div style={{ display: "flex", gap: 8 }}>
              {tasks.some((t) => t.status !== "running") && (
                <button
                  type="button"
                  className="locaryn-notif-clear"
                  onClick={() => taskCenter.clearGallery()}
                >
                  Tout effacer
                </button>
              )}
              <button
                type="button"
                className="lw-icon-btn"
                onClick={() => onOuvrir(false)}
                aria-label="Fermer"
              >
                <Icon name="close" size={16} />
              </button>
            </div>
          </div>

          <div className="locaryn-notif-list">
            {tasks.length === 0 ? (
              <div className="locaryn-notif-empty">Rien pour l'instant.</div>
            ) : (
              tasks.map((t) => {
                const m = TASK_META[t.type];
                // Seule une erreur se clique : elle se copie. Une image finie
                // se voit déjà dans sa vignette.
                const erreur = t.status === "error" ? t.error : undefined;
                const copier = async (texte: string) => {
                  const copied = await copyText(texte);
                  setCopyFeedback({
                    id: t.id,
                    text: copied ? "Erreur copiée" : "Copie impossible",
                  });
                  window.setTimeout(() => {
                    setCopyFeedback((current) => (current?.id === t.id ? null : current));
                  }, 1800);
                };
                return (
                  <div
                    key={t.id}
                    className="locaryn-notif-item"
                    style={{ cursor: erreur ? "pointer" : "default" }}
                    {...(erreur
                      ? {
                          role: "button",
                          tabIndex: 0,
                          onClick: () => void copier(erreur),
                          onKeyDown: (e: React.KeyboardEvent) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              void copier(erreur);
                            }
                          },
                        }
                      : {})}
                    title={erreur && "Copier le détail de l'erreur"}
                  >
                    <div className="locaryn-notif-item-head">
                      <span style={{ color: m.color }} title={m.label}>
                        <Icon name={m.icon} size={13} />
                      </span>
                      <span className="locaryn-notif-item-label" title={t.label}>
                        {t.label}
                      </span>
                      {t.type === "workflow" && (t.attempt ?? 1) > 1 && (
                        <span
                          className="locaryn-notif-attempt"
                          title="Relancé après échec de la vérification"
                        >
                          {`essai ${t.attempt}`}
                        </span>
                      )}
                      {t.type === "download" &&
                        t.status === "running" &&
                        !t.label.startsWith(INSTALL_LABEL_PREFIX) && (
                          <button
                            type="button"
                            className="locaryn-notif-clear"
                            onClick={onAnnulerTelechargement}
                          >
                            Annuler
                          </button>
                        )}
                      <button
                        type="button"
                        className="locaryn-notif-dismiss"
                        aria-label="Ignorer cette notification"
                        title="Ignorer"
                        onClick={(e) => {
                          e.stopPropagation();
                          taskCenter.remove(t.id);
                        }}
                      >
                        <Icon name="close" size={12} />
                      </button>
                      <span className={`locaryn-notif-status locaryn-notif-${t.status}`}>
                        {t.status === "running"
                          ? t.type === "workflow" && t.steps && t.steps.length
                            ? `étape ${Math.min((t.stepIndex ?? 0) + 1, t.steps.length)}/${t.steps.length}`
                            : (t.detail ?? "en cours")
                          : t.status === "done"
                            ? "terminé"
                            : "échec"}
                      </span>
                    </div>

                    {/* Workflow: dynamic step list (plan generated by the LLM) */}
                    {t.type === "workflow" && t.steps && t.steps.length > 0 ? (
                      <>
                        <LoProgress value={(t.stepIndex ?? 0) / t.steps.length} label={t.label} />
                        <Plan t={t} />
                      </>
                    ) : (
                      t.status === "running" &&
                      typeof t.progress === "number" && (
                        <LoProgress value={t.progress / 100} label={t.label} />
                      )
                    )}

                    {t.resultImageUrl && (
                      <img
                        className="locaryn-notif-thumb"
                        src={t.resultImageUrl}
                        alt="résultat"
                        onError={(e) => {
                          // If the asset URL cannot be loaded (CSP / path issue),
                          // hide the broken image placeholder instead of showing
                          // the alt text and a broken-icon frame.
                          // eslint-disable-next-line no-console
                          console.error("[TaskCenter] thumbnail load failed:", t.resultImageUrl);
                          (e.currentTarget as HTMLElement).style.display = "none";
                        }}
                      />
                    )}
                    {t.resultAudioUrl && (
                      <audio className="locaryn-notif-audio" src={t.resultAudioUrl} controls />
                    )}
                    {t.error && <div className="locaryn-notif-error">{t.error}</div>}
                    {copyFeedback?.id === t.id && (
                      <div className="locaryn-notif-copy-feedback" role="status">
                        {copyFeedback.text}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </dialog>
      )}
    </>
  );
}
