import { LigneReglage } from "@locaryn/ui-core";

const LA_BAS = [
  { nom: "Moteur", aide: "Runtime, capacités, adaptateurs LoRA, jeton Hugging Face." },
  { nom: "Performance", aide: "Carte graphique, contexte, mémoire." },
  { nom: "Connecteurs", aide: "SSH, bases de données, serveurs MCP." },
  { nom: "Espace disque", aide: "Emplacement des modèles, place occupée, nettoyage." },
];

/** Ce qui dépend de la machine : dit ici, réglé là-bas. */
export function Ordinateur() {
  return (
    <>
      <p className="lm-texte">
        Ces réglages dépendent de l'ordinateur qui fait tourner les modèles. Ils se trouvent dans
        ses Réglages, sous les mêmes noms ; le téléphone en suit les effets.
      </p>
      {LA_BAS.map((r) => (
        <LigneReglage key={r.nom} nom={r.nom} aide={r.aide} />
      ))}
    </>
  );
}
