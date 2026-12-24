import { useCallback, useEffect, useState } from "react";
import { type CategorieDonnees, type DonneesLocaryn, core, formatBytes } from "../lib/core";
import { ModalShell } from "./ModalShell";
import { LigneReglage, RepliReglages } from "./reglages/Reglage";

/** Ce que chaque catégorie contient, dit simplement. */
const TEXTES: Record<CategorieDonnees, { titre: string; detail: string }> = {
  reglages: {
    titre: "Réglages et conversations",
    detail: "Conversations, comptes, clés, mémoire et morphs installés. Irrécupérable.",
  },
  modeles: {
    titre: "Modèles téléchargés",
    detail: "Il faudra les retélécharger pour s'en servir à nouveau.",
  },
  moteurs: {
    titre: "Moteurs et outils",
    detail: "Réinstallés automatiquement quand vous en avez besoin.",
  },
  creations: {
    titre: "Images, voix et pièces jointes",
    detail: "Ce que vous avez produit dans Locaryn. Irrécupérable.",
  },
};

function tailleLisible(d: DonneesLocaryn): string {
  if (d.dossiers.length === 0) return "rien";
  const valeur = formatBytes(d.octets);
  return d.complet ? valeur : `plus de ${valeur}`;
}

/**
 * Thème, langue, présentation déjà vue : ces réglages vivent dans la page, que
 * la commande d'effacement ne voit pas. Rend de quoi les remettre si
 * l'effacement ne part pas.
 */
function oublierReglagesDeLaPage(): () => void {
  const avant = Object.entries(localStorage);
  localStorage.clear();
  sessionStorage.clear();
  return () => {
    for (const [cle, valeur] of avant) localStorage.setItem(cle, String(valeur));
  };
}

/**
 * Remettre Locaryn à zéro sans le désinstaller : la personne coche ce qu'elle
 * efface, confirme, et l'application redémarre. Rien n'est coché d'avance.
 */
export function RemiseAZero() {
  const [donnees, setDonnees] = useState<DonneesLocaryn[] | null>(null);
  const [choix, setChoix] = useState<ReadonlySet<CategorieDonnees>>(new Set());
  const [confirmer, setConfirmer] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let annule = false;
    core
      .donneesLocaryn()
      .then((d) => !annule && setDonnees(d))
      .catch((e) => !annule && setErreur(String(e)));
    return () => {
      annule = true;
    };
  }, []);

  const basculer = useCallback((cle: CategorieDonnees) => {
    setChoix((avant) => {
      const apres = new Set(avant);
      if (!apres.delete(cle)) apres.add(cle);
      return apres;
    });
  }, []);

  async function effacer() {
    setEnCours(true);
    setErreur(null);
    const retablir = choix.has("reglages") ? oublierReglagesDeLaPage() : null;
    try {
      await core.remettreAZero([...choix]);
    } catch (e) {
      retablir?.();
      setErreur(String(e));
      setEnCours(false);
      setConfirmer(false);
    }
  }

  const choisies = (donnees ?? []).filter((d) => choix.has(d.cle));

  return (
    <RepliReglages
      titre="Remise à zéro"
      aide="Effacer ce que vous choisissez, garder le reste. L'application redémarre."
    >
      {donnees === null && !erreur && (
        <p className="lo-vide" role="status">
          Mesure des dossiers…
        </p>
      )}
      {(donnees ?? []).map((d) => (
        <LigneReglage
          key={d.cle}
          nom={TEXTES[d.cle].titre}
          pour={`raz-${d.cle}`}
          aide={TEXTES[d.cle].detail}
          avant={
            <span className="lo-case" title={d.dossiers.join("\n")}>
              <input
                id={`raz-${d.cle}`}
                type="checkbox"
                checked={choix.has(d.cle)}
                disabled={enCours || d.dossiers.length === 0}
                onChange={() => basculer(d.cle)}
              />
            </span>
          }
        >
          <span className="lo-valeur">{tailleLisible(d)}</span>
        </LigneReglage>
      ))}
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      <div className="lo-formulaire">
        <button
          type="button"
          className="locaryn-btn-ghost locaryn-btn-danger"
          disabled={choisies.length === 0 || enCours}
          onClick={() => setConfirmer(true)}
        >
          Effacer la sélection…
        </button>
      </div>
      {confirmer && (
        <Confirmation
          choisies={choisies}
          enCours={enCours}
          onAnnuler={() => setConfirmer(false)}
          onEffacer={effacer}
        />
      )}
    </RepliReglages>
  );
}

type ConfirmationProps = {
  choisies: DonneesLocaryn[];
  enCours: boolean;
  onAnnuler: () => void;
  onEffacer: () => void;
};

function Confirmation({ choisies, enCours, onAnnuler, onEffacer }: ConfirmationProps) {
  return (
    <ModalShell
      label="Confirmer la remise à zéro"
      role="alertdialog"
      onClose={() => !enCours && onAnnuler()}
    >
      <h3 className="lo-groupe-titre">Effacer définitivement ?</h3>
      {choisies.map((d) => (
        <LigneReglage
          key={d.cle}
          nom={TEXTES[d.cle].titre}
          compacte
          aide={
            <span data-no-translate>
              {d.dossiers.map((chemin) => (
                <span key={chemin} style={{ display: "block", overflowWrap: "anywhere" }}>
                  {chemin}
                </span>
              ))}
            </span>
          }
        >
          <span className="lo-valeur">{tailleLisible(d)}</span>
        </LigneReglage>
      ))}
      <p className="lo-regle-aide">
        Locaryn se ferme, efface ces données, puis se rouvre. Cette action ne s'annule pas.
      </p>
      <div className="lo-formulaire lo-fin">
        <button type="button" className="locaryn-btn-ghost" disabled={enCours} onClick={onAnnuler}>
          Annuler
        </button>
        <button
          type="button"
          className="locaryn-btn-ghost locaryn-btn-danger"
          disabled={enCours}
          onClick={onEffacer}
        >
          {enCours ? "Fermeture…" : "Effacer et redémarrer"}
        </button>
      </div>
    </ModalShell>
  );
}
