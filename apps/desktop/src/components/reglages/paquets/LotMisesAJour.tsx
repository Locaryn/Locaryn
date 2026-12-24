import { Fragment } from "react";

export type Avancement = { total: number; done: number; current: string[] };
export type Rapport = {
  updated: string[];
  skipped: number;
  failed: { name: string; reason: string }[];
  /** Vrai quand l'utilisateur a arrêté en cours de route. */
  cancelled: boolean;
};

export function AvancementLot({ lot, onAnnuler }: { lot: Avancement; onAnnuler: () => void }) {
  const part = ((lot.done + lot.current.length / 2) / lot.total) * 100;
  return (
    <div className="lo-avancement" role="status">
      <div className="lo-regle-tete">
        <span className="lo-regle-texte">
          <span className="lo-regle-nom">{`Mise à jour ${lot.done} sur ${lot.total}`}</span>
          <span className="lo-regle-aide" data-no-translate>
            {lot.current.join(", ")}
          </span>
        </span>
        <button type="button" className="locaryn-btn-ghost" onClick={onAnnuler}>
          Annuler
        </button>
      </div>
      <div className="lo-jauge">
        <i style={{ width: `${part}%` }} />
      </div>
    </div>
  );
}

function resume({ updated, skipped, failed, cancelled }: Rapport): string[] {
  const s = (n: number) => (n > 1 ? "s" : "");
  return [
    updated.length === 0
      ? "Aucune mise à jour"
      : `${updated.length} mise${s(updated.length)} à jour`,
    skipped > 0 ? `${skipped} déjà à jour` : "",
    failed.length > 0 ? `${failed.length} échec${s(failed.length)}` : "",
    cancelled ? "arrêtée sur demande" : "",
  ].filter(Boolean);
}

export function RapportLot({ rapport, onFermer }: { rapport: Rapport; onFermer: () => void }) {
  return (
    <div className="lo-avancement" role="status">
      <div className="lo-regle-tete">
        <span className="lo-regle-texte">
          <span className="lo-regle-nom">
            {resume(rapport).map((morceau, i) => (
              <Fragment key={morceau}>
                {i > 0 ? ", " : ""}
                <span>{morceau}</span>
              </Fragment>
            ))}
          </span>
          <span className="lo-regle-aide" data-no-translate>
            {rapport.updated.join(", ")}
          </span>
        </span>
        <button type="button" className="locaryn-btn-ghost" onClick={onFermer}>
          Fermer
        </button>
      </div>
      {rapport.failed.map((f) => (
        <span key={f.name} className="lo-erreur" data-no-translate>
          {`${f.name} : ${f.reason}`}
        </span>
      ))}
    </div>
  );
}
