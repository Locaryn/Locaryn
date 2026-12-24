import type { Appairage } from "../../hooks/useAppairage";
import { useCoucheRetour } from "../../lib/navigation";
import { Arrivee } from "./Arrivee";
import { ConfirmerServeur } from "./ConfirmerServeur";
import { SaisieCode } from "./SaisieCode";

type Props = { appairage: Appairage; serveur: string | null };

/** L'étape d'appairage en cours, plein écran. La visée, elle, laisse voir la
 *  caméra : c'est l'application qui la pose. */
export function EtapeAppairage({ appairage, serveur }: Props) {
  const { etape, fermer, confirmer, validerCode } = appairage;
  useCoucheRetour(etape?.nom === "confirmer" || etape?.nom === "code", fermer);

  switch (etape?.nom) {
    case "confirmer":
      return (
        <ConfirmerServeur
          apercu={etape.apercu}
          occupe={etape.occupe}
          reussi={etape.reussi}
          onConfirmer={() => void confirmer()}
          onAnnuler={fermer}
        />
      );
    case "code":
      return (
        <SaisieCode
          titre="Code d'appairage"
          texte={`Saisissez les six chiffres affichés sous le code de « ${serveur ?? "l'ordinateur"} ». Ils expirent au bout de deux minutes.`}
          chiffres
          action="Valider"
          occupe={etape.occupe}
          erreur={etape.erreur}
          onValider={(code) => void validerCode(code)}
          onAnnuler={fermer}
        />
      );
    case "arrivee":
      return <Arrivee resultat={etape.resultat} onFini={fermer} />;
    default:
      return null;
  }
}
