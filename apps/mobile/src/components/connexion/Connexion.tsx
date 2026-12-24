import { texteErreur } from "@locaryn/ui-core";
import { type ComponentProps, useState } from "react";
import { useEtapeServeur } from "../../hooks/useEtapeServeur";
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
  onOublierCode: () => void;
  onConnecte: (s: MobileStatus) => void;
  /** Le serveur a changé (ajouté, ou repris), sans session pour autant. */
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

/** Choisir son serveur. La recherche se pose par-dessus : en revenir rend
 *  l'adresse commencée. */
function Choix(props: Omit<ComponentProps<typeof ChoixServeur>, "onChercher">) {
  const [cherche, setCherche] = useState(false);
  return (
    <>
      <div className="lm-scene" hidden={cherche}>
        <ChoixServeur {...props} onChercher={() => setCherche(true)} />
      </div>
      {cherche && (
        <div className="lm-scene">
          <Decouverte
            onChoisir={props.onAdresse}
            onRetour={() => setCherche(false)}
            onReglages={props.onReglages}
          />
        </div>
      )}
    </>
  );
}

/**
 * Arriver jusqu'à son serveur : le choisir, puis dire qui l'on est. Un seul
 * chemin à la fois — un code scanné ne montre pas en plus un mot de passe.
 */
export function Connexion(props: Props) {
  const { status, parCode, onConnecte, onServeur, onScanner, onReglages } = props;
  const pas = useEtapeServeur(status.servers, parCode, props.onOublierCode);
  const [reussite, setReussite] = useState<{ titre: string; precision?: string } | null>(null);

  async function feter(titre: string, s: MobileStatus, suite: (s: MobileStatus) => void) {
    setReussite({ titre, precision: s.server_name ?? undefined });
    await patienter(REUSSITE_MS);
    setReussite(null);
    suite(s);
  }
  /** Le serveur est pris : à lui d'ouvrir, ou de demander qui l'on est. */
  const prendre = (s: MobileStatus) => {
    pas.choisi();
    if (s.signed_in) onConnecte(s);
    else onServeur(s);
  };

  // Un écran quitté reste monté, masqué : en revenir rend ce qu'on y avait
  // écrit. Un autre serveur, lui, repart d'une saisie vide.
  return (
    <>
      {parCode && (
        <CodeCompte
          onValider={async (code) => {
            await api.redeemLoginCode(code);
            await feter("Vous êtes connecté", await api.status(), onConnecte);
          }}
          onAnnuler={pas.quitterCode}
          onReglages={onReglages}
        />
      )}
      {status.servers > 0 && (
        <div className="lm-scene" hidden={parCode || pas.choisit}>
          <Identifiants
            key={status.server_key ?? ""}
            status={status}
            onConnecter={async (qui, secret) =>
              feter("Vous êtes connecté", await api.signIn(qui, secret), onConnecte)
            }
            onScanner={onScanner}
            onChanger={pas.versChoix}
            onRetour={pas.retourDesIdentifiants}
            onReglages={onReglages}
          />
        </div>
      )}
      {!parCode && pas.choisit && (
        <Choix
          onAdresse={async (adresse) =>
            feter("Serveur trouvé", await api.registerAddress(adresse), prendre)
          }
          onScanner={onScanner}
          onReprendre={async (cle) => prendre(await api.selectServer(cle))}
          onRetour={pas.retourDuChoix}
          onReglages={onReglages}
        />
      )}
      {reussite && <Reussite {...reussite} />}
    </>
  );
}
