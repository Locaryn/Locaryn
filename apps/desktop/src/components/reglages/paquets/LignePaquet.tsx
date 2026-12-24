import { LoSwitch } from "@locaryn/ui-core";
import { useId } from "react";
import type { ExtensionUpdateCheck, InstalledExtension } from "../../../lib/core";
import { PERMISSION_LABELS } from "../../../lib/core";
import { useI18n } from "../../../lib/i18n";
import { type ActionMenu, MenuActions } from "../MenuActions";
import { LigneReglage, Precision } from "../Reglage";
import { composants, descriptionPaquet } from "./paquet";

type Props = {
  paquet: InstalledExtension;
  maj: ExtensionUpdateCheck | undefined;
  /** Les capacités, déjà nommées. */
  capacites: string[];
  /** Cette ligne travaille. */
  occupe: boolean;
  /** Tout est retenu : une mise à jour en lot tourne. */
  verrouille: boolean;
  onBasculer: () => void;
  onRegler: () => void;
  onAutorisations: () => void;
  onMettreAJour: () => void;
  onRetirer: () => void;
};

/** Un paquet installé : son nom, ce qu'il fait, et s'il tourne. */
export function LignePaquet(props: Props) {
  const { paquet: p, maj, occupe, verrouille } = props;
  const { lang, t } = useI18n();
  const idNom = useId();
  const retenu = occupe || verrouille;
  const nouvelle = maj?.update_available ? maj.latest_version : null;
  const actions: ActionMenu[] = [
    { icon: "sliders", label: "Régler", disabled: verrouille, onClick: props.onRegler },
    {
      icon: "key",
      label: "Autorisations",
      disabled: verrouille || p.permissions.length === 0,
      onClick: props.onAutorisations,
    },
    {
      icon: "refresh",
      label: "Réinstaller depuis sa source",
      disabled: retenu || !p.source,
      onClick: props.onMettreAJour,
    },
    {
      icon: "trash",
      label: "Désinstaller",
      danger: true,
      disabled: retenu,
      onClick: props.onRetirer,
    },
  ];
  return (
    <LigneReglage
      nom={<span data-no-translate>{p.display_name || p.name}</span>}
      idNom={idNom}
      aide={
        <>
          <span className="lo-une-ligne">{descriptionPaquet(p, lang, t(composants(p)))}</span>
          {p.load_errors.length > 0 && (
            <span className="lo-erreur">
              {`${p.load_errors.length} composants illisibles : ${p.load_errors[0]}`}
            </span>
          )}
          <DetailsPaquet paquet={p} maj={maj} capacites={props.capacites} />
        </>
      }
    >
      {nouvelle && (
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={retenu}
          title={`v${nouvelle}`}
          onClick={props.onMettreAJour}
        >
          {occupe ? "Mise à jour…" : "Mettre à jour"}
        </button>
      )}
      <LoSwitch
        checked={p.enabled}
        onChange={props.onBasculer}
        disabled={retenu}
        labelledBy={idNom}
      />
      <MenuActions label={`Autres actions pour ${p.display_name || p.name}`} actions={actions} />
    </LigneReglage>
  );
}

function DetailsPaquet({ paquet: p, maj, capacites }: Pick<Props, "paquet" | "maj" | "capacites">) {
  return (
    <Precision titre="Détails">
      <ul className="lo-historique">
        <li data-no-translate>{[`v${p.version}`, p.author].filter(Boolean).join(" · ")}</li>
        <li>{composants(p)}</li>
        {capacites.length > 0 && <li>{capacites.join(" · ")}</li>}
        {p.permissions.map((q) => (
          <li key={q.permission}>
            <span>{PERMISSION_LABELS[q.permission]}</span>
            {" : "}
            <span>{q.granted ? "accordée" : q.undecided ? "jamais demandée" : "refusée"}</span>
          </li>
        ))}
        {maj?.error && <li>{`Vérification de mise à jour impossible : ${maj.error}`}</li>}
      </ul>
    </Precision>
  );
}
