import { Icon } from "@locaryn/ui-core";
import type { ExtensionMcpServer } from "../../lib/core";
import { GroupeReglages, LigneBascule } from "../reglages/Reglage";

/** Une variable d'environnement en cours d'édition.
 *
 *  L'identité est portée par la ligne, pas par sa position : « Retirer »
 *  supprime au milieu de la liste, et une clé fondée sur l'index faisait
 *  réutiliser les champs de saisie de la mauvaise ligne. Le nom de la variable
 *  ne peut pas servir de clé non plus : il est vide tant qu'on n'a rien tapé. */
export type EnvRow = { id: string; key: string; value: string };
export type BrouillonServeur = { env: EnvRow[]; auto_start: boolean };

type Props = {
  serveurs: ExtensionMcpServer[];
  brouillons: Record<string, BrouillonServeur>;
  onVariable: (serveur: string, index: number, cle: string, valeur: string) => void;
  onAjouter: (serveur: string) => void;
  onRetirer: (serveur: string, index: number) => void;
  onDemarrage: (serveur: string, auto: boolean) => void;
  erreur: string | null;
  occupe: boolean;
  enregistre: boolean;
  onEnregistrer: () => void;
};

/** Les connecteurs qu'une extension déclare : leur démarrage et leurs
 *  variables. La commande et l'adresse viennent d'elle et se lisent seulement. */
export function ServeursExtension(props: Props) {
  const { serveurs, brouillons, erreur, occupe, enregistre, onEnregistrer } = props;
  if (serveurs.length === 0) return null;
  return (
    <GroupeReglages
      titre="Connecteurs"
      action={
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={occupe}
          onClick={onEnregistrer}
        >
          {enregistre ? "Enregistré" : "Enregistrer les connecteurs"}
        </button>
      }
    >
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      {serveurs.map((s) => (
        <Serveur
          key={s.name}
          serveur={s}
          brouillon={brouillons[s.name] ?? { env: [], auto_start: false }}
          {...props}
        />
      ))}
    </GroupeReglages>
  );
}

type ServeurProps = Props & { serveur: ExtensionMcpServer; brouillon: BrouillonServeur };

function Serveur({ serveur: s, brouillon, onDemarrage, onAjouter, ...reste }: ServeurProps) {
  return (
    <>
      <LigneBascule
        nom={<span data-no-translate>{s.name}</span>}
        aide={
          <span className="lo-une-ligne" title={s.target} data-no-translate>
            {s.target}
          </span>
        }
        actif={brouillon.auto_start}
        onChange={(auto) => onDemarrage(s.name, auto)}
      >
        <span className="lo-regle-aide">Démarrer avec l'application</span>
      </LigneBascule>
      {brouillon.env.map((v, i) => (
        <Variable key={v.id} variable={v} index={i} serveur={s.name} {...reste} />
      ))}
      <button type="button" className="lo-suite" onClick={() => onAjouter(s.name)}>
        <Icon name="plus" size={14} /> Ajouter une variable
      </button>
    </>
  );
}

type VariableProps = Pick<Props, "onVariable" | "onRetirer"> & {
  variable: EnvRow;
  index: number;
  serveur: string;
};

function Variable({ variable: v, index, serveur, onVariable, onRetirer }: VariableProps) {
  return (
    <div className="lo-formulaire">
      <input
        className="locaryn-input"
        aria-label="Nom de la variable"
        placeholder="NOM_VARIABLE"
        value={v.key}
        onChange={(e) => onVariable(serveur, index, e.target.value, v.value)}
      />
      <input
        className="locaryn-input"
        aria-label={`Valeur de ${v.key || "la variable"}`}
        placeholder="valeur"
        value={v.value}
        onChange={(e) => onVariable(serveur, index, v.key, e.target.value)}
      />
      <button
        type="button"
        className="lo-icone"
        aria-label={`Retirer ${v.key || "la variable"}`}
        onClick={() => onRetirer(serveur, index)}
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
