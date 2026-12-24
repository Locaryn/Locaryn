import { texteErreur } from "@locaryn/ui-core";
import { useState } from "react";
import { type MobileStatus, api } from "../../lib/core";
import { ChoixServeur } from "./ChoixServeur";
import { Decouverte } from "./Decouverte";
import { Identifiants } from "./Identifiants";
import { REUSSITE_MS, Reussite, patienter } from "./Reussite";
import { SaisieCode } from "./SaisieCode";

type Props = {
  status: MobileStatus;
  /** Un code de connexion vient d'être scanné : seul son code reste à saisir. */
  parCode: boolean;
  onConnecte: (s: MobileStatus) => void;
  /** Le serveur a changé (ajouté, ou quitté), sans session pour autant. */
  onServeur: (s: MobileStatus) => void;
  onScanner: () => void;
  onReglages: () => void;
};

/** Le code d'un compte, affiché sous son QR sur l'ordinateur. */
function CodeCompte({
  onValider,
  onAnnuler,
  onReglages,
}: {
  onValider: (code: string) => Promise<void>;
  onAnnuler: () => void;
  onReglages: () => void;
}) {
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <SaisieCode
      titre="Code de connexion"
      texte="Il est affiché sous le code scanné, sur l'ordinateur. Il change à chaque affichage."
      action="Se connecter"
      occupe={occupe}
      erreur={erreur}
      onValider={(code) => {
        setOccupe(true);
        setErreur(null);
        onValider(code)
          .catch((e) => setErreur(texteErreur(e)))
          .finally(() => setOccupe(false));
      }}
      onAnnuler={onAnnuler}
      onReglages={onReglages}
    />
  );
}

/**
 * Arriver jusqu'à son serveur : le choisir, puis dire qui l'on est. Un seul
 * chemin à la fois — un code scanné ne montre pas en plus un mot de passe.
 */
export function Connexion(props: Props) {
  const { status, parCode, onConnecte, onServeur, onScanner, onReglages } = props;
  const [cherche, setCherche] = useState(false);
  const [reussite, setReussite] = useState<{ titre: string; precision?: string } | null>(null);
  /** Revenir au choix du serveur, sans rien garder de cette tentative. */
  const annuler = () => onServeur({ ...status, servers: 0 });

  async function feter(titre: string, s: MobileStatus, suite: (s: MobileStatus) => void) {
    setReussite({ titre, precision: s.server_name ?? undefined });
    await patienter(REUSSITE_MS);
    setReussite(null);
    suite(s);
  }
  const choisirAdresse = async (adresse: string) =>
    feter("Serveur trouvé", await api.registerAddress(adresse), onServeur);

  function etape() {
    if (status.servers === 0) {
      return cherche ? (
        <Decouverte
          onChoisir={choisirAdresse}
          onRetour={() => setCherche(false)}
          onReglages={onReglages}
        />
      ) : (
        <ChoixServeur
          onAdresse={choisirAdresse}
          onScanner={onScanner}
          onChercher={() => setCherche(true)}
          onReglages={onReglages}
        />
      );
    }
    if (parCode) {
      return (
        <CodeCompte
          onValider={async (code) => {
            await api.redeemLoginCode(code);
            await feter("Vous êtes connecté", await api.status(), onConnecte);
          }}
          onAnnuler={annuler}
          onReglages={onReglages}
        />
      );
    }
    return (
      <Identifiants
        status={status}
        onConnecter={async (qui, secret) =>
          feter("Vous êtes connecté", await api.signIn(qui, secret), onConnecte)
        }
        onScanner={onScanner}
        onAnnuler={annuler}
        onReglages={onReglages}
      />
    );
  }

  return (
    <>
      {etape()}
      {reussite && <Reussite {...reussite} />}
    </>
  );
}
