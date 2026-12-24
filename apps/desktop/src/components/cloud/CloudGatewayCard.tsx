import { Icon } from "@locaryn/ui-core";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type CloudProvider,
  type DiagnosticPasserelle,
  type EtapePasserelle,
  type GestePasserelle,
  core,
} from "../../lib/core";
import { echecVisible } from "../../lib/messages";
import { autoriserEtDemarrer } from "../../lib/passerelle";
import { ecrirePressePapiers } from "../../lib/pressePapiers";

/**
 * L'écran d'une passerelle qui tourne sur la machine.
 *
 * Il montrait « Éteinte », une clé « en attente » et une liste vide, sans dire
 * laquelle causait les autres. L'hôte rend maintenant la suite des étapes, et
 * une seule porte un bouton : la première qui bloque. L'écran relit l'état
 * tout seul, et relance quand l'obstacle a disparu.
 */

/** Relecture de l'état : serrée pendant un démarrage, calme ensuite. */
const RELECTURE_ACTIVE_MS = 2_000;
const RELECTURE_CALME_MS = 10_000;

const GESTES: Record<GestePasserelle, string> = {
  autoriser: "Autoriser et démarrer",
  demarrer: "Installer et démarrer",
  reparer: "Réparer l'installation",
  redemarrer: "Redémarrer la passerelle",
  tableau_de_bord: "Ouvrir le tableau de bord",
};

const MARQUES: Record<EtapePasserelle["etat"], string> = {
  ok: "Fait",
  en_cours: "En cours",
  attente: "À venir",
  erreur: "Bloqué",
};

function texte(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).replace(/^Error:\s*/, "");
}

/** Ce que dit l'étiquette en haut de la carte. */
function resume(d: DiagnosticPasserelle | null, occupe: boolean): string {
  if (!d) return "Vérification…";
  if (occupe) return "Préparation…";
  if (!d.running) return "Éteinte";
  return d.etapes.every((e) => e.etat === "ok") ? "Prête" : "En marche";
}

function LigneEtape({
  etape,
  occupe,
  onGeste,
}: {
  etape: EtapePasserelle;
  occupe: boolean;
  onGeste: (geste: GestePasserelle) => void;
}) {
  const { geste } = etape;
  const libelle =
    geste === "demarrer" && etape.id === "demarrage" ? "Démarrer la passerelle" : null;
  return (
    <li className="locaryn-passerelle-etape" data-etat={etape.etat}>
      <span className="locaryn-passerelle-marque" title={MARQUES[etape.etat]}>
        {etape.etat === "ok" && <Icon name="check" size={13} />}
        {etape.etat === "en_cours" && <span className="locaryn-passerelle-attente" />}
        <span className="locaryn-sr-only">{MARQUES[etape.etat]}</span>
      </span>
      <div className="locaryn-passerelle-texte">
        <strong>{etape.titre}</strong>
        {etape.detail && <span>{etape.detail}</span>}
      </div>
      {geste && (
        <button
          type="button"
          className={etape.etat === "ok" ? "locaryn-chip" : "locaryn-btn-primary"}
          onClick={() => onGeste(geste)}
          disabled={occupe}
        >
          {libelle ?? GESTES[geste]}
        </button>
      )}
    </li>
  );
}

/** Le mot de passe du tableau de bord, montré sur demande seulement. */
function MotDePasse({ provider }: { provider: CloudProvider }) {
  const [valeur, setValeur] = useState<string | null>(null);
  const [copie, setCopie] = useState(false);
  const [absent, setAbsent] = useState(false);

  async function montrer() {
    const lu = await core
      .cloudProviderDashboardPassword(provider.id)
      .catch(echecVisible("Lecture du mot de passe"));
    setValeur(lu);
    setAbsent(!lu);
  }

  async function copier() {
    if (!valeur) return;
    try {
      await ecrirePressePapiers(valeur);
      setCopie(true);
      window.setTimeout(() => setCopie(false), 1500);
    } catch (e) {
      echecVisible("Copie du mot de passe")(e);
    }
  }

  if (!valeur) {
    return (
      <button type="button" className="locaryn-chip" onClick={() => void montrer()}>
        {absent ? "Mot de passe créé au premier démarrage" : "Mot de passe du tableau de bord"}
      </button>
    );
  }
  return (
    <>
      <code className="locaryn-cloud-password">{valeur}</code>
      <button type="button" className="locaryn-chip" onClick={() => void copier()}>
        {copie ? "Copié" : "Copier"}
      </button>
      <button type="button" className="locaryn-chip" onClick={() => setValeur(null)}>
        Masquer
      </button>
    </>
  );
}

export function CloudGatewayCard({
  provider,
  onEtat,
}: {
  provider: CloudProvider;
  /** L'état a changé : en marche ou non, ou une liste de modèles différente. */
  onEtat?: (running: boolean) => void;
}) {
  const [diag, setDiag] = useState<DiagnosticPasserelle | null>(null);
  const [geste, setGeste] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [copie, setCopie] = useState(false);
  const [toutes, setToutes] = useState(false);
  /* Le rappel change d'identité à chaque rendu du parent : gardé hors des
     dépendances, sinon la relecture se relancerait sans fin. */
  const onEtatRef = useRef(onEtat);
  onEtatRef.current = onEtat;
  /* Prévenir quand la liste a bougé, pas à chaque relecture. */
  const vu = useRef("");
  const reprises = useRef(0);

  const lire = useCallback(async () => {
    try {
      const d = await core.cloudProviderDiagnostic(provider.id);
      setDiag(d);
      if (!d) return;
      const signature = `${d.running}/${d.modeles}/${d.gratuits}`;
      if (signature !== vu.current) onEtatRef.current?.(d.running);
      vu.current = signature;
    } catch (e) {
      setErreur(texte(e));
    }
  }, [provider.id]);

  const local = provider.is_local;
  const occupe = geste || diag?.busy === true;
  const actif = occupe || diag?.etapes.some((e) => e.etat === "en_cours") === true;
  useEffect(() => {
    if (!local) return;
    void lire();
    const t = window.setInterval(
      () => void lire(),
      actif ? RELECTURE_ACTIVE_MS : RELECTURE_CALME_MS,
    );
    return () => window.clearInterval(t);
  }, [local, actif, lire]);

  const faire = useCallback(
    async (demande: GestePasserelle | "arreter") => {
      setErreur(null);
      if (demande === "tableau_de_bord") {
        await core
          .cloudProviderOpenDashboard(provider.id)
          .catch(echecVisible("Ouverture du tableau de bord"));
        return;
      }
      setGeste(true);
      try {
        if (demande === "autoriser") await autoriserEtDemarrer(provider.extension_id, provider.id);
        else if (demande === "reparer") await core.cloudProviderRepair(provider.id);
        else if (demande === "arreter") await core.cloudProviderStop(provider.id);
        else {
          if (demande === "redemarrer") await core.cloudProviderStop(provider.id);
          await core.cloudProviderStart(provider.id);
        }
      } catch (e) {
        setErreur(texte(e));
      } finally {
        await lire();
        setGeste(false);
      }
    },
    [provider.id, provider.extension_id, lire],
  );

  /* L'obstacle a disparu (le port s'est libéré) : on relance, sans clic. Deux
     fois au plus, pour ne pas tourner en rond avec un programme qui revient. */
  const reprise = diag?.reprise === true && !occupe;
  useEffect(() => {
    if (!reprise || reprises.current >= 2) return;
    reprises.current += 1;
    void faire("demarrer");
  }, [reprise, faire]);

  async function copierDiagnostic() {
    if (!diag) return;
    try {
      await ecrirePressePapiers(diag.rapport);
      setCopie(true);
      window.setTimeout(() => setCopie(false), 1500);
    } catch (e) {
      echecVisible("Copie du diagnostic")(e);
    }
  }

  if (!local) return null;
  /* Tout va bien : seules comptent la liste des comptes et celle des modèles.
     Le reste se déplie. */
  const prete = !occupe && diag?.etapes.every((e) => e.etat === "ok") === true;
  const etapes = (diag?.etapes ?? []).filter(
    (e) => !prete || toutes || e.id === "comptes" || e.id === "modeles",
  );
  const tableauPropose = etapes.some((e) => e.geste === "tableau_de_bord");
  const running = diag?.running === true;
  /* L'échec d'un geste est déjà écrit dans son étape : le répéter en bas
     ferait croire à deux problèmes. */
  const erreurVue = erreur && !diag?.etapes.some((e) => e.detail.includes(erreur)) ? erreur : null;

  return (
    <div className="locaryn-card locaryn-cloud-gateway">
      <div className="locaryn-field-head" style={{ marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontSize: 13 }}>{provider.label} sur votre machine</h3>
        <span className={`locaryn-tag${running ? "" : " locaryn-tag-installed"}`}>
          {resume(diag, occupe)}
        </span>
      </div>

      {diag ? (
        <ol className="locaryn-passerelle-etapes">
          {etapes.map((e) => (
            <LigneEtape key={e.id} etape={e} occupe={occupe} onGeste={(g) => void faire(g)} />
          ))}
        </ol>
      ) : (
        <p className="locaryn-cloud-help">Vérification de {provider.label}…</p>
      )}

      {erreurVue && <div className="locaryn-cloud-error">{erreurVue}</div>}

      <div className="locaryn-cloud-key-row" style={{ marginTop: 12 }}>
        {running && provider.dashboard_url && (
          <>
            {!tableauPropose && (
              <button
                type="button"
                className="locaryn-chip"
                onClick={() => void faire("tableau_de_bord")}
              >
                Ouvrir le tableau de bord
              </button>
            )}
            <MotDePasse provider={provider} />
          </>
        )}
        {running && provider.can_stop && (
          <button
            type="button"
            className="locaryn-chip"
            onClick={() => void faire("arreter")}
            disabled={occupe}
          >
            Arrêter
          </button>
        )}
        <button
          type="button"
          className="locaryn-chip"
          onClick={() => void copierDiagnostic()}
          disabled={!diag}
          title="Copie l'état de chaque étape et les derniers messages, sans aucune clé"
        >
          {copie ? "Copié" : "Copier le diagnostic"}
        </button>
        {prete && (
          <button
            type="button"
            className="locaryn-chip"
            aria-expanded={toutes}
            onClick={() => setToutes((v) => !v)}
          >
            {toutes ? "Masquer les étapes" : "Voir les étapes"}
          </button>
        )}
      </div>
    </div>
  );
}
