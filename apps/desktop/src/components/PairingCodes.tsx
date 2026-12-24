import { Icon } from "@locaryn/ui-core";
import { open as ouvrirLien } from "@tauri-apps/plugin-shell";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SEGMENT_LOCAL, useSegmentsAppairage } from "../hooks/useSegmentsAppairage";
import {
  type PairingCode,
  type PairingMode,
  type PairingState,
  type ServerStatus,
  core,
} from "../lib/core";
import { annoncerTransport, choisirSegment, useModeAcces } from "../lib/modeAcces";
import { ecrirePressePapiers } from "../lib/pressePapiers";
import { ModalShell } from "./ModalShell";
import { LOCAL_STEPS, PairingCheckerboard, PairingStepList, useStepProgress } from "./PairingSteps";
import { DynamicPluginWidget } from "./extensions/DynamicPluginWidget";
import { EtatPoint, GroupeReglages } from "./reglages/Reglage";

const CONSIGNE =
  "Avec l'appareil photo du téléphone, ou dans l'app Locaryn : « Scanner un QR code ».";

/**
 * Panneau d'appairage.
 *
 * Il n'y a **pas** de code à saisir : le QR suffit. Il porte l'adresse et
 * l'empreinte du certificat, et le téléphone n'a rien à taper.
 *
 * Un seul mode est natif : le réseau local. L'accès distant et le tunnel ne
 * sont pas des variantes de celui-ci — ce sont d'autres transports, avec
 * d'autres risques, et l'application seule n'en propose aucun. Une extension
 * qui les apporte declare ses propres segments sur le point d'extension :
 * c'est elle qui nomme, decrit et dessine ce qu'elle ajoute.
 *
 * Le mode se choisit une seule fois, dans « Service & Mode Serveur » : ce
 * panneau le suit et n'a plus de sélecteur à lui.
 */
export function PairingCodes() {
  const { segment } = useModeAcces();
  const [code, setCode] = useState<PairingCode | null>(null);
  const [server, setServer] = useState<ServerStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  /** Le QR qu'un panneau d'extension a demandé d'afficher en grand. */
  const [qrApporte, setQrApporte] = useState<string | null>(null);
  /** Le sens du glissement : la carte suit la direction du déplacement. */
  const [sens, setSens] = useState<"a" | "b">("a");
  const precedent = useRef<string>(segment);
  /** Un numero de passage : il s'incremente a chaque fabrication demandee. */
  const [passage, setPassage] = useState(0);
  /**
   * Qui frappe, et le code qu'il attend.
   *
   * Le service ne donne le code qu'une fois un appareil annonce, et qu'a cette
   * machine. L'ecran suit : tant que personne n'essaie, il n'y a rien a
   * afficher — un code expose avant que quelqu'un en ait besoin n'apprend a
   * personne ni qui arrive ni d'ou.
   */
  const [appairage, setAppairage] = useState<PairingState | null>(null);
  const [refus, setRefus] = useState(false);

  // Les segments apportes par une extension. Un segment memorise dont
  // l'extension a disparu (ou n'est pas encore lue) retombe sur le local.
  const segments = useSegmentsAppairage();
  const choisi = segments.find((m) => m.id === segment) ?? SEGMENT_LOCAL;
  const mode = choisi.id;
  const natif = choisi.apport === undefined;
  /** Le QR montré en plein écran : celui du réseau local, ou celui d'un panneau. */
  const qrGrand = natif ? code?.qr_svg : qrApporte;

  const steps = LOCAL_STEPS;
  const step = useStepProgress(steps, passage);
  // Le QR n'apparaît que quand le service a répondu ET que les étapes sont
  // toutes franchies : afficher un code sous une étape en cours mentirait.
  const pret = !busy && step >= steps.length && Boolean(code?.qr_svg);

  // Tant qu'un QR est affiche, on demande qui frappe. Deux secondes : assez
  // pour que le telephone n'attende pas, assez peu pour ne rien couter quand
  // l'ecran est ferme — le sondage s'arrete avec lui.
  useEffect(() => {
    if (!code?.qr_svg) {
      setAppairage(null);
      return;
    }
    let annule = false;
    const lire = () => {
      core
        .pairingState()
        .then((e) => {
          if (!annule) setAppairage(e);
        })
        // Un etat illisible ne doit rien afficher plutot que de promettre a
        // tort : le code reste cache, et l'appairage attend.
        .catch((e) => {
          console.warn("[Appairage] état illisible :", e);
          if (!annule) setAppairage(null);
        });
    };
    lire();
    const t = window.setInterval(lire, 2000);
    return () => {
      annule = true;
      window.clearInterval(t);
    };
  }, [code?.qr_svg]);

  const refreshAvailability = useCallback(async () => {
    try {
      setServer(await core.serverStatus());
      setAvailabilityError(null);
    } catch (e) {
      // Le démon peut être en train de démarrer ou de s'arrêter. Ce n'est pas
      // encore une erreur de QR : le prochain rafraîchissement tranchera.
      setAvailabilityError(String(e));
    }
  }, []);

  useEffect(() => {
    void refreshAvailability();
    // ServerSettings démarre un processus séparé. Re-lire l'état ici permet de
    // produire automatiquement le QR local après l'activation, sans demander
    // à l'utilisateur de changer d'onglet.
    const timer = window.setInterval(() => void refreshAvailability(), 2500);
    return () => window.clearInterval(timer);
  }, [refreshAvailability]);

  const charger = useCallback(async () => {
    setBusy(true);
    setError(null);
    setCode(null);
    // Un nouveau QR efface le refus precedent : sinon l'ecran continuerait
    // d'annoncer un appareil refuse alors qu'un autre peut se presenter.
    setRefus(false);
    setPassage((n) => n + 1);
    try {
      setCode(await core.pairingCode("local"));
    } catch (e) {
      setCode(null);
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }, []);

  // Le code local apparaît dès que le serveur est en écoute. Un segment apporte
  // par une extension a son propre panneau : rien a fabriquer ici.
  useEffect(() => {
    if (!server?.running || !natif) {
      setCode(null);
      setError(null);
      return;
    }
    annoncerTransport("local");
    void charger();
  }, [natif, server?.running, charger]);

  // Le mode a changé (ici ou dans la colonne de gauche) : la carte glisse dans
  // le sens du déplacement, et l'ancien code s'efface.
  useEffect(() => {
    if (precedent.current === mode) return;
    const from = segments.findIndex((x) => x.id === precedent.current);
    const to = segments.findIndex((x) => x.id === mode);
    precedent.current = mode;
    setSens(to >= from ? "a" : "b");
    setError(null);
    setEnlarged(false);
    setQrApporte(null);
  }, [mode, segments]);

  /**
   * Ce que l'hote prete au panneau d'une extension.
   *
   * Volontairement etroit : de quoi savoir si le service ecoute, et de quoi
   * lui demander un code pour un mode que l'extension nomme. L'application ne
   * connait pas ces modes — c'est l'extension qui sait ce qu'elle apporte, et
   * le service local qui sait le dessiner. Rien ici ne parle de tunnel : c'est
   * un canal, pas une liste.
   */
  const contexteAppairage = useMemo(
    () => ({
      serveurActif: Boolean(server?.running),
      // Le transport demandé est retenu : le QR de connexion d'un compte
      // reprend le même, sans connaître l'extension.
      demanderCode: async (mode: string, url?: string) => {
        const c = await core.pairingCode(mode as PairingMode, url);
        annoncerTransport(mode as PairingMode, url);
        return c;
      },
      // Le partage sortant appartient au service, pas au panneau : il doit
      // survivre a la fermeture de la fenetre, et c'est le service qui produit
      // ensuite le code correspondant. Une extension qui ouvrirait le sien
      // aurait un lien que le code ne porterait pas.
      relaisDisponibles: () => core.travelRelays(),
      etatPartage: () => core.travelStatus(),
      // `null` ferme le partage ; un identifiant de relais l'ouvre avec lui.
      reglerPartage: (relais: string | null) => core.setTravelMode(relais),
      // Guider un relais incomplet. Le panneau ne choisit pas l'adresse : il
      // nomme une page (`download` ou `login`) et l'hôte ouvre celle que le
      // relais déclare, jamais une URL quelconque.
      ouvrirPageRelais: async (relais: string, page: "download" | "login") => {
        const r = (await core.travelRelays()).find((x) => x.id === relais);
        const url = page === "download" ? r?.download_url : r?.login_url;
        if (!url) throw new Error("Aucune page officielle pour ce relais.");
        await ouvrirLien(url);
      },
      connecterRelais: (relais: string, jeton?: string) => core.travelRelaySignIn(relais, jeton),
      // Le même plein écran que le QR du réseau local, pour le code qu'un
      // panneau a reçu du service.
      agrandirCode: (svg: string) => {
        setQrApporte(svg);
        setEnlarged(true);
      },
      // Passer à un autre segment apporté par une extension, désigné par
      // l'identifiant qu'elle lui a donné dans son manifeste.
      choisirSegment: (id: string) => choisirRef.current(id),
    }),
    [server?.running],
  );

  const serverStopped = server !== null && !server.running;

  // Le contexte prêté aux panneaux est mémorisé : il passe par une référence
  // pour toujours voir les segments du moment.
  const choisirRef = useRef<(id: string) => void>(() => {});
  choisirRef.current = (id: string) => {
    const meme = choisi.apport?.extensionId;
    const cible =
      segments.find((m) => m.apport?.id === id && m.apport.extensionId === meme) ??
      segments.find((m) => m.apport?.id === id);
    if (cible) choisirSegment(cible.id);
  };

  return (
    <GroupeReglages
      titre="Relier un appareil"
      aide={
        serverStopped && natif
          ? "Choisissez d'abord un accès ci-dessus : le code à scanner apparaît aussitôt."
          : "Un code à scanner, rien à taper."
      }
      action={server?.running && <EtatPoint ton="actif">{choisi.label}</EtatPoint>}
    >
      <div key={mode} className={`locaryn-mode-${sens}`}>
        {/* ── Ce qu'une extension ajoute, c'est elle qui le dessine ──
            L'application ne connait ni son transport ni sa facon d'appairer :
            elle lui prete la place et le style de la carte, rien de plus. */}
        {choisi.apport && (
          <DynamicPluginWidget
            contribution={choisi.apport}
            className="locaryn-pairing-ext"
            context={contexteAppairage}
          />
        )}

        {/* ── Pendant la fabrication : le damier pulse, les étapes s'égrènent ── */}
        {(busy || (code && !pret)) && (
          <div className="locaryn-pair-making">
            <PairingCheckerboard />
            <PairingStepList steps={steps} current={step} />
          </div>
        )}

        {pret && code && (
          <div className="lo-appairage">
            <button
              type="button"
              className="lo-qr"
              onClick={() => setEnlarged(true)}
              title="Afficher le code en grand"
              aria-label="Afficher le code en grand"
              // biome-ignore lint/security/noDangerouslySetInnerHtml: le SVG est produit par le démon local et ne contient pas de script.
              dangerouslySetInnerHTML={{ __html: code.qr_svg }}
            />
            <div className="lo-regle-texte">
              <p className="lo-regle-aide">{CONSIGNE}</p>
              {refus ? (
                <p>Appareil refusé. Affichez un nouveau code pour recommencer.</p>
              ) : appairage?.announced ? (
                <AppareilAnnonce
                  appairage={appairage}
                  onRejeter={() => {
                    core
                      .rejectPairing()
                      .then(() => {
                        setRefus(true);
                        setAppairage(null);
                      })
                      .catch((e) => setError(String(e)));
                  }}
                />
              ) : (
                // Personne n'a encore scanné : on le dit, plutôt que de laisser
                // un blanc qui passerait pour une panne.
                <EtatPoint ton="actif">En attente du scan</EtatPoint>
              )}
              <div className="lo-barre">
                {(refus || appairage?.ttl_seconds === 0) && (
                  <button
                    type="button"
                    className="locaryn-btn-primary"
                    onClick={() => void charger()}
                  >
                    Nouveau code
                  </button>
                )}
                <button
                  type="button"
                  className="locaryn-btn-ghost"
                  onClick={() => setEnlarged(true)}
                >
                  Agrandir
                </button>
                <button
                  type="button"
                  className="locaryn-btn-ghost"
                  onClick={() =>
                    void ecrirePressePapiers(code.url)
                      .then(() => {
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1500);
                      })
                      .catch((e) => setError(String(e)))
                  }
                >
                  {copied ? "Adresse copiée" : "Copier l'adresse"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {enlarged && qrGrand && (
        <ModalShell
          label="Code à scanner"
          onClose={() => setEnlarged(false)}
          style={{ width: "min(560px, 90vw)" }}
        >
          <header className="lo-page-tete">
            <h3 className="lo-groupe-titre lo-regle-texte">Code à scanner</h3>
            <button
              type="button"
              className="lo-icone"
              onClick={() => setEnlarged(false)}
              aria-label="Fermer"
            >
              <Icon name="close" size={16} />
            </button>
          </header>
          <div
            className="lo-qr lo-qr-grand"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG local
            dangerouslySetInnerHTML={{ __html: qrGrand }}
          />
          <p className="lo-note">{CONSIGNE}</p>
        </ModalShell>
      )}

      {!busy && code && !code.qr_svg && (
        <p className="lo-alerte">Le service n'a pas renvoyé d'image QR.</p>
      )}
      {availabilityError && !server && <p className="lo-alerte">{availabilityError}</p>}
      {error && <div className="locaryn-vp-error">{error}</div>}
    </GroupeReglages>
  );
}

type AnnonceProps = { appairage: PairingState; onRejeter: () => void };

/** Un appareil a scanné : qui il dit être, d'où il vient, et le code à lui taper. */
function AppareilAnnonce({ appairage: a, onRejeter }: AnnonceProps) {
  return (
    <div className="lo-alerte" role="status">
      <strong>{`${a.device || "Un appareil"} veut se connecter`}</strong>
      <p className="lo-regle-aide">
        {`Depuis ${a.ip ?? "une adresse inconnue"}`}
        {a.announced_seconds_ago !== null && `, il y a ${a.announced_seconds_ago} s`}
      </p>
      {/* Le nom vient de l'appareil et n'est pas vérifiable ; l'adresse, elle,
          est constatée. Le dire évite de prendre une étiquette pour une identité. */}
      <p className="lo-regle-aide">Nom non vérifié : refusez si ce n'est pas le vôtre.</p>
      {a.pairing_code && (
        <>
          <p>Code à taper sur le téléphone</p>
          <output className="lo-code" data-no-translate>
            {a.pairing_code}
          </output>
          <p className="lo-regle-aide">
            {a.ttl_seconds > 0
              ? `Encore ${a.ttl_seconds} s, à usage unique.`
              : "Expiré : affichez un nouveau code."}
            {a.attempts > 0 && ` ${a.attempts} essai(s) manqué(s).`}
          </p>
        </>
      )}
      <button type="button" className="locaryn-btn-ghost locaryn-btn-danger" onClick={onRejeter}>
        Refuser cet appareil
      </button>
    </div>
  );
}
