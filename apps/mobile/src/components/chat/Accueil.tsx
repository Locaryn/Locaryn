import { Icon } from "@locaryn/ui-core";

const IDEES = [
  "Aide-moi à écrire un message poli",
  "Explique-moi un sujet simplement",
  "Donne-moi des idées pour ce week-end",
];

type Props = {
  serveur: string;
  ephemere: boolean;
  onIdee: (texte: string) => void;
};

/** Une conversation vide : une question, quelques départs possibles. */
export function Accueil({ serveur, ephemere, onIdee }: Props) {
  return (
    <div className="locaryn-accueil">
      <h1>{ephemere ? "Rien ne sera gardé" : "Que voulez-vous faire ?"}</h1>
      {ephemere ? (
        <p className="lm-texte">
          Cette conversation est éphémère : ni ses messages ni son titre ne seront enregistrés.
        </p>
      ) : (
        <>
          {IDEES.map((idee) => (
            <button
              key={idee}
              type="button"
              className="locaryn-accueil-idee"
              onClick={() => onIdee(idee)}
            >
              {idee}
              <Icon name="arrow-right" size={17} />
            </button>
          ))}
          <p className="lm-texte lm-accueil-lieu">Le modèle tourne sur {serveur}.</p>
        </>
      )}
    </div>
  );
}
