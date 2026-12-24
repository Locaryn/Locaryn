import { TRUST_LEVELS, echecVisible } from "@locaryn/ui-core";
import { Feuille } from "../Feuille";
import { LigneMenu } from "../Lignes";

type Props = {
  niveau: string | null;
  onChoisir: (niveau: string) => Promise<void>;
  onFermer: () => void;
};

/** Ce que le modèle peut faire sans demander, du plus fermé au plus ouvert. */
export function Niveaux({ niveau, onChoisir, onFermer }: Props) {
  return (
    <Feuille
      titre="Autorisation"
      precision="Ce que le modèle peut faire sans demander"
      onFermer={onFermer}
    >
      {TRUST_LEVELS.map((n) => (
        <LigneMenu
          key={n.value}
          nom={n.label}
          aide={n.hint}
          ton={n.value === "unrestricted" ? "danger" : undefined}
          choisi={niveau === n.value}
          onClick={() => {
            onChoisir(n.value).then(onFermer).catch(echecVisible("Autorisation inchangée"));
          }}
        />
      ))}
    </Feuille>
  );
}
