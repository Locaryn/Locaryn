import { Icon, type IconName, echecVisible } from "@locaryn/ui-core";
import { type FormEvent, createContext, useContext, useEffect, useState } from "react";

/** Où en est une commande que le modèle a laissée ouverte. */
export type EtatCommandeOuverte = {
  state: "running" | "waiting" | "exited";
  seconds: number;
  question: string | null;
  /** Un mot de passe : champ masqué. */
  secret: boolean;
  /** Un menu : des flèches plutôt qu'un texte. */
  menu: boolean;
  /** Les dernières lignes affichées. */
  output: string;
};

/** Ce que l'écran peut faire d'une commande ouverte. Un client qui n'y a pas
 *  accès ne fournit rien : la carte montre alors le dernier état connu. */
export type AccesCommandes = {
  voir: (session: string) => Promise<EtatCommandeOuverte | null>;
  repondre: (session: string, reponse: { text?: string; keys?: string[] }) => Promise<void>;
  arreter: (session: string) => Promise<void>;
};

export const CommandesOuvertes = createContext<AccesCommandes | null>(null);

const RELECTURE_MS = 700;

/**
 * Suivre une commande laissée ouverte. `undefined` : rien à suivre, ou état
 * pas encore lu ; `null` : elle est finie.
 */
export function useCommandeOuverte(
  session: string | undefined,
): EtatCommandeOuverte | null | undefined {
  const acces = useContext(CommandesOuvertes);
  const [vue, setVue] = useState<EtatCommandeOuverte | null | undefined>(undefined);
  useEffect(() => {
    setVue(undefined);
    if (!session || !acces) return;
    let minuterie = 0;
    let parti = false;
    const relire = async () => {
      try {
        const lue = await acces.voir(session);
        if (parti) return;
        setVue(lue);
        if (!lue || lue.state === "exited") return;
      } catch (e) {
        console.warn("État de la commande illisible", e);
        return;
      }
      minuterie = window.setTimeout(relire, RELECTURE_MS);
    };
    void relire();
    return () => {
      parti = true;
      window.clearTimeout(minuterie);
    };
  }, [session, acces]);
  return vue;
}

/** Les touches d'un menu, dans l'ordre où on s'en sert. */
const TOUCHES: { touche: string; nom: string; icone?: IconName }[] = [
  { touche: "up", nom: "Monter", icone: "arrow-up" },
  { touche: "down", nom: "Descendre", icone: "arrow-down" },
  { touche: "space", nom: "Cocher" },
  { touche: "enter", nom: "Valider" },
];

function ReponseMenu({ taper }: { taper: (touche: string) => void }) {
  return (
    <div className="locaryn-cmd-touches">
      {TOUCHES.map(({ touche, nom, icone }) => (
        <button
          key={touche}
          type="button"
          className="locaryn-cmd-bouton"
          onClick={() => taper(touche)}
          title={nom}
          aria-label={nom}
        >
          {icone ? <Icon name={icone} size={14} /> : nom}
        </button>
      ))}
    </div>
  );
}

function ReponseTexte({ secret, envoyer }: { secret: boolean; envoyer: (texte: string) => void }) {
  const [texte, setTexte] = useState("");
  const valider = (e: FormEvent) => {
    e.preventDefault();
    envoyer(texte);
    setTexte("");
  };
  return (
    <form className="locaryn-cmd-saisie" onSubmit={valider}>
      <input
        type={secret ? "password" : "text"}
        value={texte}
        onChange={(e) => setTexte(e.target.value)}
        placeholder={secret ? "Mot de passe" : "Votre réponse"}
        aria-label="Répondre à la commande"
        autoComplete="off"
        spellCheck={false}
      />
      <button type="submit" className="locaryn-cmd-bouton">
        Répondre
      </button>
    </form>
  );
}

/** Répondre soi-même à la commande, ou l'arrêter. */
export function SuiteDeCommande({
  session,
  vue,
}: {
  session: string;
  vue: EtatCommandeOuverte;
}) {
  const acces = useContext(CommandesOuvertes);
  if (!acces || vue.state === "exited") return null;
  const envoyer = (reponse: { text?: string; keys?: string[] }) => {
    acces.repondre(session, reponse).catch(echecVisible("Réponse à la commande"));
  };
  return (
    <div className="locaryn-cmd-suite">
      {vue.state === "waiting" &&
        (vue.menu ? (
          <ReponseMenu taper={(touche) => envoyer({ keys: [touche] })} />
        ) : (
          <ReponseTexte
            key={vue.question}
            secret={vue.secret}
            envoyer={(text) => envoyer({ text })}
          />
        ))}
      <button
        type="button"
        className="locaryn-cmd-bouton is-arret"
        onClick={() => {
          acces.arreter(session).catch(echecVisible("Arrêt de la commande"));
        }}
      >
        Arrêter
      </button>
    </div>
  );
}
