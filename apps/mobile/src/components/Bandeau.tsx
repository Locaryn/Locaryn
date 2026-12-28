import { useEffect, useState } from "react";
import type { MobileStatus } from "../lib/core";
import { useLien } from "../lib/reachability";
import { Reprendre } from "./connexion/Reprendre";

type Props = {
  onRepris: (s: MobileStatus) => void;
  onScanner: () => void;
  /** La session est morte : il faut s'identifier de nouveau. */
  onReconnecter: () => void;
};

/**
 * Le serveur ne répond plus, ou ne reconnaît plus la session. Une ligne en
 * haut de l'écran, qui s'efface d'elle-même quand il revient : ce qui est déjà
 * affiché reste lisible, et un message en cours d'écriture n'est pas perdu.
 */
export function Bandeau({ onRepris, onScanner, onReconnecter }: Props) {
  const lien = useLien();
  const [ouvert, setOuvert] = useState(false);
  const expire = lien === "expire";

  // Le serveur est revenu de lui-même : il n'y a plus rien à reprendre.
  useEffect(() => {
    if (lien !== "muet") setOuvert(false);
  }, [lien]);

  return (
    <>
      {lien !== "ok" && (
        <div className="lm-bandeau" role="status">
          <span>{expire ? "Votre session a expiré" : "Le serveur ne répond pas"}</span>
          <button
            type="button"
            className="lm-lien"
            onClick={() => (expire ? onReconnecter() : setOuvert(true))}
          >
            {expire ? "Se reconnecter" : "Reprendre"}
          </button>
        </div>
      )}
      {ouvert && (
        <Reprendre
          onRepris={(s) => {
            setOuvert(false);
            onRepris(s);
          }}
          onScanner={() => {
            setOuvert(false);
            onScanner();
          }}
          onFermer={() => setOuvert(false)}
        />
      )}
    </>
  );
}
