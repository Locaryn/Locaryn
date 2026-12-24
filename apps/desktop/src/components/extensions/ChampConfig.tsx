import type { ExtensionField } from "../../lib/core";
import { pickAnyFile } from "../../lib/dialog";
import { echecVisible } from "../../lib/messages";
import { LigneBascule, LigneReglage } from "../reglages/Reglage";

export type ResultatAction = { ok: boolean; text: string };

type Props = {
  cle: string;
  champ: ExtensionField;
  valeur: unknown;
  modeles: string[];
  onChange: (valeur: unknown) => void;
  /** Pour un champ `action` : le bouton appelle l'outil de l'extension. */
  action: { occupe: boolean; resultat?: ResultatAction; lancer: () => void };
};

/**
 * Un réglage déclaré par une extension, dessiné comme ceux de l'application.
 * Le type vient du manifeste : rien ici ne connaît une extension en particulier.
 */
export function ChampConfig(props: Props) {
  const { cle, champ, valeur, onChange, action } = props;
  const nom = champ.title ?? cle;
  if (champ.type === "boolean") {
    return (
      <LigneBascule
        nom={nom}
        aide={champ.description}
        actif={valeur === true}
        onChange={onChange}
      />
    );
  }
  if (champ.type === "action") {
    return <ChampAction nom={nom} champ={champ} action={action} />;
  }
  const id = `ext-cfg-${cle}`;
  const long = champ.type === "prompt" || champ.type === "text" || champ.type === "list";
  const aide =
    champ.type === "list"
      ? [champ.description, "Une par ligne."].filter(Boolean).join(" ")
      : champ.description;
  return (
    <LigneReglage nom={nom} aide={aide} pour={id} large={long || champ.type === "path"}>
      <Commande {...props} id={id} />
    </LigneReglage>
  );
}

function ChampAction({
  nom,
  champ,
  action,
}: { nom: string; champ: ExtensionField; action: Props["action"] }) {
  const { occupe, resultat, lancer } = action;
  return (
    <>
      <LigneReglage nom={nom} aide={champ.description}>
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={occupe || !champ.tool}
          aria-label={nom}
          onClick={lancer}
        >
          {occupe ? "En cours…" : "Lancer"}
        </button>
      </LigneReglage>
      {resultat && (
        // Un diagnostic tient sur plusieurs lignes : elles restent séparées.
        <p className={`lo-note lo-lignes${resultat.ok ? "" : " lo-erreur"}`} role="status">
          {resultat.text}
        </p>
      )}
    </>
  );
}

function Commande({ id, champ, valeur, modeles, onChange }: Props & { id: string }) {
  const texte = String(valeur ?? "");
  switch (champ.type) {
    case "select":
    case "model":
      return (
        <ChoixListe id={id} champ={champ} valeur={texte} modeles={modeles} onChange={onChange} />
      );
    case "prompt":
    case "text":
      return (
        <textarea
          id={id}
          className="locaryn-input"
          rows={champ.type === "prompt" ? 6 : 4}
          value={texte}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "list":
      return <ChampListe id={id} valeur={valeur} onChange={onChange} />;
    case "number":
      return (
        <input
          id={id}
          type="number"
          className="locaryn-input"
          value={Number(valeur ?? 0)}
          min={champ.min}
          max={champ.max}
          step={champ.step ?? 1}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      );
    case "path":
      return <ChampChemin id={id} valeur={texte} onChange={onChange} />;
    default:
      return (
        <input
          id={id}
          type={champ.type === "secret" ? "password" : "text"}
          className="locaryn-input"
          autoComplete="off"
          value={texte}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

type ListeProps = {
  id: string;
  champ: ExtensionField;
  valeur: string;
  modeles: string[];
  onChange: (valeur: string) => void;
};

function ChoixListe({ id, champ, valeur, modeles, onChange }: ListeProps) {
  const deModeles = champ.type === "model";
  const options = deModeles && modeles.length > 0 ? modeles : (champ.options ?? []);
  return (
    <select
      id={id}
      className="locaryn-select"
      value={valeur}
      onChange={(e) => onChange(e.target.value)}
    >
      {deModeles && <option value="">Aucun</option>}
      {options.map((o, i) => (
        <option key={o} value={o}>
          {(deModeles ? undefined : champ.optionLabels?.[i]) ?? o}
        </option>
      ))}
    </select>
  );
}

type SimpleProps<T> = { id: string; valeur: T; onChange: (valeur: unknown) => void };

function ChampListe({ id, valeur, onChange }: SimpleProps<unknown>) {
  return (
    <textarea
      id={id}
      className="locaryn-input"
      rows={3}
      value={Array.isArray(valeur) ? valeur.join("\n") : String(valeur ?? "")}
      onChange={(e) =>
        onChange(
          e.target.value
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
        )
      }
    />
  );
}

function ChampChemin({ id, valeur, onChange }: SimpleProps<string>) {
  return (
    <>
      <input
        id={id}
        className="locaryn-input"
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        className="locaryn-btn-ghost"
        onClick={() => {
          pickAnyFile("Fichier", ["*"])
            .then((chemin) => chemin && onChange(chemin))
            .catch(echecVisible("Choix du fichier"));
        }}
      >
        Parcourir
      </button>
    </>
  );
}
