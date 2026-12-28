import { type FormEvent, useCallback, useEffect, useState } from "react";
import { demanderConfirmation, empreinteDemandee } from "../lib/confirmEmpreinte";
import { ACTIVE_MODEL_CHANGED, type CloudModel, type ServeurModeles, core } from "../lib/core";
import { ServeursDuReseau } from "./ServeursDuReseau";
import { MenuActions } from "./reglages/MenuActions";
import { EtatPoint, GroupeReglages, LigneReglage, RepliReglages } from "./reglages/Reglage";

/**
 * Ajouter un PC, son identité vérifiée : au premier contact, le mot de passe ne
 * part qu'une fois l'empreinte comparée avec celle affichée sur l'autre écran.
 */
async function ajouterVerifie(adresse: string, identifiant: string, motDePasse: string) {
  try {
    return await core.serveurModelesAjouter(adresse, identifiant, motDePasse);
  } catch (e) {
    const empreinte = empreinteDemandee(e);
    if (!empreinte) throw e;
    if (!(await demanderConfirmation(empreinte))) {
      throw new Error("Ajout annulé : l'autre PC n'a pas été reconnu.");
    }
    return core.serveurModelesAjouter(adresse, identifiant, motDePasse, empreinte);
  }
}

/** Ce qu'on sait d'un PC ajouté une fois sa liste lue. */
interface EtatServeur {
  modeles: CloudModel[];
  erreur?: string;
  /** Le modèle de ce PC qui sert la conversation, s'il la sert. */
  actif: string | null;
}

/**
 * Emprunter le modèle d'un autre PC Locaryn, sans rien lui confier d'autre.
 *
 * « Se connecter à un serveur » envoie tout là-bas : conversations, projets,
 * fichiers, et les outils. Un MCP qui n'existe que sur ce poste — Roblox Studio
 * ouvert ici — y aurait été appelé pour rien. Ici, seul le calcul du modèle
 * part sur l'autre PC ; la boucle d'agent et ses outils restent ici.
 */
export function ModeleAutrePc() {
  const [serveurs, setServeurs] = useState<ServeurModeles[]>([]);
  const [etats, setEtats] = useState<Record<string, EtatServeur>>({});
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const recharger = useCallback(async () => {
    const [liste, catalogues] = await Promise.all([core.serveursModeles(), core.cloudProviders()]);
    setServeurs(liste);
    const suivants: Record<string, EtatServeur> = {};
    for (const s of liste) {
      const actif = catalogues.find((c) => c.id === s.id)?.active_model ?? null;
      try {
        suivants[s.id] = { modeles: await core.cloudProviderModels(s.id, true), actif };
      } catch (e) {
        suivants[s.id] = { modeles: [], actif, erreur: String(e) };
      }
    }
    setEtats(suivants);
  }, []);

  useEffect(() => {
    recharger().catch((e) => setErreur(String(e)));
  }, [recharger]);

  /** Un seul geste à la fois ; l'échec se dit, la liste se relit. */
  async function agir(qui: string, action: () => Promise<string | null>): Promise<boolean> {
    setOccupe(qui);
    setErreur(null);
    setInfo(null);
    try {
      setInfo(await action());
      await recharger();
      return true;
    } catch (e) {
      setErreur(String(e).replace(/^Error:\s*/, ""));
      return false;
    } finally {
      setOccupe(null);
    }
  }

  const utiliser = (s: ServeurModeles, modele: string) =>
    agir(s.id, async () => {
      await core.cloudProviderSelect(s.id, modele);
      window.dispatchEvent(new Event(ACTIVE_MODEL_CHANGED));
      return `La conversation utilise maintenant ${modele} sur ${s.nom}.`;
    });

  const revenirIci = () =>
    agir("local", async () => {
      const local = (await core.listProviders()).find((p) => p.kind === "local");
      if (!local) throw new Error("Aucun modèle n'est installé sur ce PC.");
      await core.setActiveProvider(local.id);
      window.dispatchEvent(new Event(ACTIVE_MODEL_CHANGED));
      return "La conversation utilise de nouveau le modèle de ce PC.";
    });

  const retirer = (s: ServeurModeles) =>
    agir(s.id, async () => {
      await core.serveurModelesRetirer(s.id);
      window.dispatchEvent(new Event(ACTIVE_MODEL_CHANGED));
      return null;
    });

  const ajouter = (adresse: string, identifiant: string, motDePasse: string) =>
    agir("ajout", async () => {
      const s = await ajouterVerifie(adresse, identifiant, motDePasse);
      return `${s.nom} est ajouté. Choisissez son modèle.`;
    });

  return (
    <GroupeReglages
      titre="Modèle d'un autre PC"
      aide="Un PC plus puissant calcule les réponses. Conversations, fichiers et outils restent ici."
    >
      {serveurs.map((s) => (
        <LigneServeur
          key={s.id}
          serveur={s}
          etat={etats[s.id]}
          occupe={occupe !== null}
          onUtiliser={(m) => void utiliser(s, m)}
          onRevenir={() => void revenirIci()}
          onRetirer={() => void retirer(s)}
        />
      ))}
      {info && (
        <p className="lo-regle-aide" aria-live="polite">
          {info}
        </p>
      )}
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      {serveurs.length > 0 && (
        <p className="lo-regle-aide">
          {`Les deux à la fois : gardez le modèle de ce PC et demandez-lui un sous-agent sur ${serveurs[0].nom}. Il calcule là-bas, ses outils travaillent ici.`}
        </p>
      )}
      <RepliReglages
        titre="Ajouter un PC"
        aide="Sur l'autre PC, ouvrez l'accès et créez un identifiant : son adresse s'y affiche."
      >
        <AjoutServeur occupe={occupe !== null} enCours={occupe === "ajout"} onAjouter={ajouter} />
      </RepliReglages>
    </GroupeReglages>
  );
}

type LigneServeurProps = {
  serveur: ServeurModeles;
  etat: EtatServeur | undefined;
  occupe: boolean;
  onUtiliser: (modele: string) => void;
  onRevenir: () => void;
  onRetirer: () => void;
};

function LigneServeur(props: LigneServeurProps) {
  const { serveur, etat, occupe, onUtiliser, onRevenir, onRetirer } = props;
  const [choix, setChoix] = useState<string | null>(null);
  const modeles = etat?.modeles ?? [];
  const valeur = choix ?? etat?.actif ?? modeles[0]?.id ?? "";
  const enService = Boolean(etat?.actif) && valeur === etat?.actif;
  const detail = !etat
    ? "Lecture de ses modèles…"
    : (etat.erreur ?? (modeles.length === 0 ? "Aucun modèle installé sur ce PC." : serveur.url));
  return (
    <LigneReglage nom={<span data-no-translate>{serveur.nom}</span>} aide={detail}>
      {modeles.length > 0 && (
        <>
          <select
            className="locaryn-select"
            value={valeur}
            disabled={occupe}
            onChange={(e) => setChoix(e.target.value)}
            aria-label={`Modèle de ${serveur.nom}`}
          >
            {modeles.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name || m.id}
              </option>
            ))}
          </select>
          {enService ? (
            <EtatPoint ton="actif">Utilisé</EtatPoint>
          ) : (
            <button
              type="button"
              className="locaryn-btn-ghost"
              disabled={occupe}
              onClick={() => onUtiliser(valeur)}
            >
              Utiliser
            </button>
          )}
        </>
      )}
      <MenuActions
        label={`Autres actions pour ${serveur.nom}`}
        actions={[
          ...(etat?.actif
            ? [
                {
                  icon: "laptop" as const,
                  label: "Revenir au modèle de ce PC",
                  disabled: occupe,
                  onClick: onRevenir,
                },
              ]
            : []),
          {
            icon: "trash",
            label: "Retirer ce PC",
            danger: true,
            disabled: occupe,
            onClick: onRetirer,
          },
        ]}
      />
    </LigneReglage>
  );
}

type AjoutProps = {
  occupe: boolean;
  enCours: boolean;
  onAjouter: (adresse: string, identifiant: string, motDePasse: string) => Promise<boolean>;
};

function AjoutServeur({ occupe, enCours, onAjouter }: AjoutProps) {
  const [adresse, setAdresse] = useState("");
  const [identifiant, setIdentifiant] = useState("");
  const [motDePasse, setMotDePasse] = useState("");

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!(await onAjouter(adresse, identifiant, motDePasse))) return;
    setAdresse("");
    setIdentifiant("");
    setMotDePasse("");
  }

  return (
    <form className="lo-formulaire" onSubmit={(e) => void valider(e)}>
      <ServeursDuReseau disabled={occupe} onChoisir={setAdresse} />
      <label>
        Adresse
        <input
          className="locaryn-input"
          placeholder="192.168.0.57:7474"
          value={adresse}
          disabled={occupe}
          onChange={(e) => setAdresse(e.target.value)}
        />
      </label>
      <label>
        Identifiant
        <input
          className="locaryn-input"
          value={identifiant}
          disabled={occupe}
          onChange={(e) => setIdentifiant(e.target.value)}
        />
      </label>
      <label>
        Mot de passe
        <input
          className="locaryn-input"
          type="password"
          value={motDePasse}
          disabled={occupe}
          onChange={(e) => setMotDePasse(e.target.value)}
        />
      </label>
      <button
        type="submit"
        className="locaryn-btn-primary"
        disabled={occupe || !adresse.trim() || !identifiant.trim() || !motDePasse}
      >
        {enCours ? "Connexion…" : "Ajouter ce PC"}
      </button>
    </form>
  );
}
