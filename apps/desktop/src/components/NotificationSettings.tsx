import { type ReactNode, useCallback, useEffect, useState } from "react";
import {
  type NotificationGroup,
  type NotificationPrefs,
  type WindowPreferences,
  core,
} from "../lib/core";
import { jouerSon, oublierPreferences } from "../lib/osNotify";
import { useProfile } from "../lib/profile";
import { GroupeReglages, LigneBascule, LigneReglage, RepliReglages } from "./reglages/Reglage";

/**
 * Ce pour quoi l'application accepte de déranger.
 *
 * Les réglages vont par **groupe**, pas par événement. Une case par
 * notification aurait donné une page de trente interrupteurs que personne ne
 * lit ; six groupes se parcourent d'un coup d'œil, et chacun répond à la seule
 * question qu'on se pose : « est-ce que je veux être dérangé pour ça ? »
 *
 * Deux réglages traversent tous les groupes — ne prévenir que si la fenêtre
 * n'est pas au premier plan, et un seuil de durée en dessous duquel une tâche
 * se termine sans bruit. Ils sont rangés à part, parce qu'ils ne parlent pas de
 * *quoi* mais de *quand*.
 */

const GROUPES: { id: NotificationGroup; label: string; desc: string }[] = [
  { id: "approvals", label: "Approbations d'outil", desc: "Un outil attend votre accord." },
  {
    id: "downloads",
    label: "Téléchargements",
    desc: "Fin ou échec du téléchargement d'un modèle.",
  },
  {
    id: "long_tasks",
    label: "Tâches longues",
    desc: "Une réponse, un workflow ou une génération s'achève.",
  },
  {
    id: "model_lifecycle",
    label: "Modèles en mémoire",
    desc: "Le modèle a été déchargé après une longue inactivité.",
  },
  {
    id: "security",
    label: "Sécurité",
    desc: "Un appareil s'appaire, ou se connecte au mode serveur.",
  },
  {
    id: "maintenance",
    label: "Entretien",
    desc: "Mise à jour disponible, espace disque bas.",
  },
];

/** Les seuils proposés, en secondes. Au-delà d'une minute, on parle en minutes. */
const SEUILS = [0, 5, 20, 60, 300];

function libelleSeuil(s: number): string {
  if (s === 0) return "toujours prévenir";
  if (s < 60) return `au-delà de ${s} s`;
  return `au-delà de ${Math.round(s / 60)} min`;
}

function messageDe(e: unknown): string {
  return String(e).replace(/^Error:\s*/, "");
}

/** Lit un réglage du cœur, puis l'écrit : l'écran suit tout de suite, attendre
 *  le disque donnerait l'impression que le clic n'a pas porté. */
function useReglageDuCoeur<T>(lire: () => Promise<T>, ecrire: (v: T) => Promise<unknown>) {
  const [valeur, setValeur] = useState<T | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  // `lire` et `ecrire` sont des fonctions de module, stables.
  useEffect(() => {
    let vivant = true;
    lire()
      .then((v) => {
        if (vivant) setValeur(v);
      })
      .catch((e) => {
        if (vivant) setErreur(messageDe(e));
      });
    return () => {
      vivant = false;
    };
  }, [lire]);

  const changer = useCallback(
    async (suivant: T) => {
      setValeur(suivant);
      setErreur(null);
      try {
        await ecrire(suivant);
      } catch (e) {
        // Rien n'a été écrit : l'interrupteur revient où il était.
        setValeur(valeur);
        setErreur(messageDe(e));
      }
    },
    [ecrire, valeur],
  );
  return { valeur, erreur, changer };
}

const lirePrefs = () => core.notificationPrefs();
const ecrirePrefs = async (p: NotificationPrefs) => {
  await core.setNotificationPrefs(p);
  // Le cache de session doit lâcher, sinon le changement ne s'appliquerait
  // qu'au prochain lancement.
  oublierPreferences();
};
const lireFenetre = () => core.windowPreferences();
const ecrireFenetre = (p: WindowPreferences) => core.setWindowPreferences(p);

type VoletProps = {
  prefs: NotificationPrefs;
  changer: (suivant: Partial<NotificationPrefs>) => void;
};

export function NotificationSettings() {
  const simple = useProfile().mode === "simple";
  const { valeur: prefs, erreur, changer } = useReglageDuCoeur(lirePrefs, ecrirePrefs);
  if (!prefs) {
    return erreur ? (
      <div className="locaryn-vp-error">{erreur}</div>
    ) : (
      <p className="lo-vide">Chargement des préférences…</p>
    );
  }
  const modifier = (p: Partial<NotificationPrefs>) => void changer({ ...prefs, ...p });
  return (
    <>
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      <LigneBascule
        nom="Notifications du système"
        aide="Éteintes, aucune bannière ne part ; la cloche de l'application garde tout."
        actif={prefs.enabled}
        onChange={(v) => modifier({ enabled: v })}
      />
      {prefs.enabled && <Sujets prefs={prefs} changer={modifier} />}
      <Repli simple={simple}>
        {prefs.enabled && <Moments prefs={prefs} changer={modifier} />}
        <BarreDesTaches prefs={prefs} changer={modifier} />
      </Repli>
      <LigneBascule
        nom="Sons"
        aide="Une réponse terminée, une question ou un accord demandé, même fenêtre ouverte."
        actif={prefs.sounds}
        onChange={(v) => modifier({ sounds: v })}
      >
        <button type="button" className="locaryn-btn-ghost" onClick={() => void jouerSon()}>
          Essayer
        </button>
      </LigneBascule>
      <Fermeture />
    </>
  );
}

function Repli({ simple, children }: { simple: boolean; children: ReactNode }) {
  if (!simple) return children;
  return <RepliReglages titre="Quand prévenir">{children}</RepliReglages>;
}

function Sujets({ prefs, changer }: VoletProps) {
  return (
    <GroupeReglages titre="Me prévenir pour">
      {GROUPES.map((g) => (
        <LigneBascule
          key={g.id}
          nom={g.label}
          aide={
            // Le seul cas où ne pas être prévenu arrête le travail.
            g.id === "approvals" && !prefs[g.id]
              ? "Sans cette bannière, un outil peut attendre votre accord sans que rien ne le signale."
              : g.desc
          }
          actif={prefs[g.id]}
          onChange={(v) => changer({ [g.id]: v })}
        />
      ))}
    </GroupeReglages>
  );
}

function Moments({ prefs, changer }: VoletProps) {
  return (
    <>
      <LigneBascule
        nom="Seulement en arrière-plan"
        aide="Rien ne part quand la fenêtre est devant vous."
        actif={prefs.only_when_hidden}
        onChange={(v) => changer({ only_when_hidden: v })}
      />
      <LigneReglage
        nom="Durée minimale d'une tâche"
        pour="notif-seuil"
        aide="Un échec prévient toujours, quelle que soit la durée."
      >
        <select
          id="notif-seuil"
          className="locaryn-select"
          value={String(prefs.min_duration_seconds)}
          onChange={(e) => changer({ min_duration_seconds: Number(e.target.value) })}
        >
          {SEUILS.map((s) => (
            <option key={s} value={String(s)}>
              {libelleSeuil(s)}
            </option>
          ))}
        </select>
      </LigneReglage>
    </>
  );
}

function BarreDesTaches({ prefs, changer }: VoletProps) {
  return (
    <LigneBascule
      nom="Barre des tâches"
      aide="L'icône montre l'avancement d'un téléchargement."
      actif={prefs.taskbar_progress}
      onChange={(v) => changer({ taskbar_progress: v })}
    />
  );
}

/** La croix range la fenêtre dans la zone de notification par défaut. */
function Fermeture() {
  const { valeur, erreur, changer } = useReglageDuCoeur(lireFenetre, ecrireFenetre);
  return (
    <>
      <LigneBascule
        nom="La croix ferme Locaryn"
        aide="Sinon, la fenêtre se range près de l'horloge et les tâches continuent."
        actif={valeur?.quit_on_close ?? false}
        disabled={valeur === null}
        onChange={(v) => void changer({ quit_on_close: v })}
      />
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
    </>
  );
}
