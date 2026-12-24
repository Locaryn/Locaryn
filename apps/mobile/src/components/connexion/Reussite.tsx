type Props = {
  titre: string;
  precision?: string;
  /** Quand rien d'autre n'enchaîne : passer à la suite soi-même. */
  onContinuer?: () => void;
};

/** Le temps de voir que c'est fait, avant que l'écran suivant n'arrive. */
export const REUSSITE_MS = 850;

export const patienter = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/** C'est fait : une coche qui se trace, et le serveur où l'on arrive. */
export function Reussite({ titre, precision, onContinuer }: Props) {
  return (
    <div className="lm-reussite" role="status">
      <svg viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r="24" />
        <path d="M15 27l8 8 15-16" />
      </svg>
      <p>{titre}</p>
      {precision && <p className="lm-texte">{precision}</p>}
      {onContinuer && (
        <button type="button" className="locaryn-btn-ghost" onClick={onContinuer}>
          Continuer
        </button>
      )}
    </div>
  );
}
