import { Icon } from "@locaryn/ui-core";
import { useCallback, useEffect, useRef, useState } from "react";
import { type UserLoginQr as LoginQr, core } from "../lib/core";
import { useModeAcces } from "../lib/modeAcces";
import { ModalShell } from "./ModalShell";
import { ChoixReglage } from "./reglages/Reglage";

type Props = {
  userId: string;
  username: string;
  /** Le nom du mode d'accès choisi quand ce n'est pas le réseau local. */
  distant?: string | null;
  onClose: () => void;
};

/** Un nouveau code toutes les 2 min 30 ; le serveur garde le précédent
 *  3 minutes, le temps de finir un scan commencé juste avant le changement. */
const RENOUVELLEMENT_S = 150;
/** Le code suivant est demandé un peu avant la fin : le service peut mettre
 *  quelques secondes à le produire (adresse publique, box), et l'écran
 *  restait sur l'ancien code, compte à rebours déjà relancé. */
const AVANCE_S = 10;

/**
 * Le QR de connexion d'un compte : le téléphone qui le scanne sait quel
 * serveur joindre, puis demande le code à six caractères affiché ici. Le code
 * n'est pas dans le QR — une photo du QR seule n'ouvre rien. Il change à
 * chaque renouvellement et ne sert qu'une fois.
 *
 * Il porte l'adresse du mode d'accès choisi : celle que le panneau
 * d'appairage vient d'obtenir (Internet, tunnel), ou l'adresse locale. Les
 * deux valent quand le serveur sort du réseau local : un petit choix les
 * départage.
 */
export function UserLoginQr({ userId, username, distant, onClose }: Props) {
  const { transport } = useModeAcces();
  const [qr, setQr] = useState<LoginQr | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [reste, setReste] = useState(RENOUVELLEMENT_S);
  const deuxVoies = Boolean(distant && transport);
  const [voie, setVoie] = useState<"distant" | "local">("distant");
  const cible = deuxVoies && voie === "distant" ? transport : null;
  /** Le code suivant, déjà prêt, affiché d'un coup à la fin du décompte. */
  const prochain = useRef<LoginQr | null>(null);
  /** Le décompte, lu par la minuterie sans passer par un état React. */
  const resteRef = useRef(RENOUVELLEMENT_S);

  const demander = useCallback(
    () => core.userLoginQr(userId, cible?.mode ?? "local", cible?.url),
    [userId, cible?.mode, cible?.url],
  );

  const renouveler = useCallback(async () => {
    prochain.current = null;
    try {
      setQr(await demander());
      setErreur(null);
      resteRef.current = RENOUVELLEMENT_S;
      setReste(RENOUVELLEMENT_S);
    } catch (e) {
      setErreur(String(e).replace(/^Error:\s*/, ""));
    }
  }, [demander]);

  useEffect(() => {
    void renouveler();
  }, [renouveler]);

  // Le décompte : le code suivant est demandé en avance, puis affiché pile à
  // zéro. S'il n'est pas encore arrivé, on le demande et on l'attend.
  useEffect(() => {
    let vivant = true;
    const t = window.setInterval(() => {
      const r = resteRef.current;
      if (r === AVANCE_S + 1) {
        void demander()
          .then((suivant) => {
            if (vivant) prochain.current = suivant;
          })
          .catch((e: unknown) => {
            console.warn("code suivant non préparé, il sera demandé à la fin", e);
          });
      }
      if (r > 1) {
        resteRef.current = r - 1;
        setReste(r - 1);
        return;
      }
      const pret = prochain.current;
      prochain.current = null;
      resteRef.current = RENOUVELLEMENT_S;
      setReste(RENOUVELLEMENT_S);
      if (pret) {
        setQr(pret);
        setErreur(null);
      } else {
        void renouveler();
      }
    }, 1000);
    return () => {
      vivant = false;
      window.clearInterval(t);
    };
  }, [demander, renouveler]);

  return (
    <ModalShell label={`Connexion de ${username}`} onClose={onClose} style={{ width: 400 }}>
      <header className="lo-page-tete">
        <h3 className="lo-groupe-titre lo-regle-texte">{`Connexion de ${username}`}</h3>
        <button type="button" className="lo-icone" onClick={onClose} aria-label="Fermer">
          <Icon name="close" size={16} />
        </button>
      </header>
      {deuxVoies && (
        <ChoixReglage
          label="Adresse portée par le code"
          valeur={voie}
          options={[
            { value: "distant", label: distant ?? "" },
            { value: "local", label: "Réseau local" },
          ]}
          onChange={(v) => {
            setQr(null);
            setVoie(v);
          }}
        />
      )}
      {distant && !transport && (
        <p className="lo-regle-aide">{`${distant} n'est pas encore prêt : ce code vaut sur le réseau local.`}</p>
      )}
      <div className="lo-connexion">
        {qr?.qr_svg ? (
          <div
            className="lo-qr"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG produit par le service local, sans entrée extérieure
            dangerouslySetInnerHTML={{ __html: qr.qr_svg }}
          />
        ) : (
          <p className="lo-vide">{erreur ?? "Préparation du code…"}</p>
        )}
        {qr && (
          <>
            <output className="lo-code" aria-label="Code de connexion" data-no-translate>
              {qr.code}
            </output>
            <div className="lo-jauge" aria-hidden="true">
              <i style={{ width: `${(reste / RENOUVELLEMENT_S) * 100}%` }} />
            </div>
          </>
        )}
        <p className="lo-regle-aide">
          {`Scannez avec le téléphone, puis tapez ce code. Il change dans ${reste} s.`}
        </p>
      </div>
      {erreur && qr && <div className="locaryn-vp-error">{erreur}</div>}
    </ModalShell>
  );
}
