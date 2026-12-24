/**
 * Les formes d'attente du système visuel Locaryn.
 *
 *  1. `LoProgress` — le fil fin : rempli quand on connaît la fin
 *     (téléchargement, mise à jour, plan), parcouru par un segment sinon
 *     (premier mot, outil en cours, reprise d'une connexion).
 *  2. `LoSkeleton` — squelette : listes et conversations en attente.
 *  3. `LoSpinner`  — rotateur : dans un bouton ou une icône.
 *
 * Le texte vivant qui les accompagne est une classe, `lo-lum`. La matière
 * (couleurs, animations) vit dans `packages-ui/tokens/loading.css`.
 */

/* ═══════════════════════════════════════════════════════════
   1. Fil fin
   ═══════════════════════════════════════════════════════════ */

export interface LoProgressProps {
  /**
   * Avancement, de 0 à 1. Hors bornes, il est ramené dedans.
   *
   * `null` quand la fin n'est pas connue : un segment parcourt alors le fil au
   * lieu d'une part faite qui grandit. Un pourcentage inventé serait pire
   * qu'une absence de pourcentage.
   */
  value: number | null;
  /** Étiquette lue par les lecteurs d'écran. */
  label?: string;
}

export function LoProgress({ value, label }: LoProgressProps) {
  const pct =
    value === null || !Number.isFinite(value) ? null : Math.max(0, Math.min(1, value)) * 100;
  return (
    <div
      className={pct === null ? "lo-progress lo-progress-sweep" : "lo-progress"}
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct === null ? undefined : Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <i style={pct === null ? undefined : { width: `${pct}%` }} />
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   2. Squelette
   ═══════════════════════════════════════════════════════════ */

export interface LoSkeletonProps {
  width?: number | string;
  height?: number | string;
  radius?: number | string;
}

/** Une ligne en attente. Pour les listes, jamais pour une valeur qui change. */
export function LoSkeleton({ width = "100%", height = 14, radius }: LoSkeletonProps) {
  return (
    <span
      className="lo-skeleton"
      aria-hidden="true"
      style={{ display: "block", width, height, borderRadius: radius }}
    />
  );
}

/* ═══════════════════════════════════════════════════════════
   3. Rotateur
   ═══════════════════════════════════════════════════════════ */

export interface LoSpinnerProps {
  /** `sm` pour les barres denses (barre d'état, ligne de liste). */
  size?: "md" | "sm";
  label?: string;
}

/** Action courte sans progression connue. */
export function LoSpinner({ size = "md", label }: LoSpinnerProps) {
  return (
    <span
      className={size === "sm" ? "lo-spinner lo-spinner-sm" : "lo-spinner"}
      role={label ? "status" : "presentation"}
      aria-label={label}
    />
  );
}
