import { Icon } from "@locaryn/ui-core";
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

/** Une réponse que le modèle propose. */
export type AttentionChoice = { id: string; label: string; hint: string | null };

/** Ce qui attend un regard ou une réponse. */
export type AttentionItem = {
  id: string;
  project_id: string | null;
  session_id: string | null;
  urgency: "question" | "erreur";
  title: string;
  detail: string | null;
  choices: AttentionChoice[];
  /** L'invite du champ libre. `null` : pas de champ. */
  free_text: string | null;
  asked_at: string;
  /** Une question a quelqu'un derrière ; une alerte n'a qu'à être vue. */
  blocking: boolean;
  /** Un mot de passe est demandé : champ masqué, réponse remise au coffre. */
  secret?: boolean;
};

/**
 * La question du modèle : un îlot posé au-dessus du champ de saisie.
 *
 * **Ce n'est pas une fenêtre modale, et c'est le point.** La personne n'est
 * peut-être pas devant l'écran, ou lit un autre projet, ou attend qu'un travail
 * de fond finisse. Elle peut naviguer, changer de conversation, revenir plus
 * tard : la question l'attend, et une pastille sur la conversation le rappelle.
 * « Passer » rend cette attente sans limite acceptable.
 *
 * Le focus n'est jamais volé : une personne en train d'écrire son message doit
 * pouvoir finir sa phrase. Les raccourcis (chiffres, flèches) ne valent donc
 * qu'une fois le focus dans l'îlot.
 *
 * L'appelant monte ce composant avec l'identifiant de la question pour clé :
 * une nouvelle question repart d'un champ vide, sans effet à écrire. Garder le
 * texte tapé pour une question précédente l'enverrait en réponse à une autre.
 */

type Reponse = { choice?: string | null; text?: string | null };

type Props = {
  /** La plus ancienne question ou alerte à régler. `null` : rien n'attend. */
  item: AttentionItem | null;
  onAnswer: (id: string, answer: Reponse) => void;
  onDismiss: (id: string) => void;
  /** Ce qu'il faut lire avant de répondre : une commande, les lignes changées. */
  children?: ReactNode;
};

/** Le temps de voir son choix se marquer avant que l'îlot ne se replie. */
const CONFIRMATION_MS = 260;

/** Le temps écoulé, en mots. L'horodatage est un nombre de secondes Unix. */
function depuis(secondes: string): string {
  const t = Number(secondes);
  if (!Number.isFinite(t) || t <= 0) return "";
  const ecart = Math.max(0, Math.floor(Date.now() / 1000 - t));
  // Une question fraîche n'a pas besoin de dire qu'elle l'est.
  if (ecart < 60) return "";
  if (ecart < 3600) return `il y a ${Math.floor(ecart / 60)} min`;
  if (ecart < 86_400) return `il y a ${Math.floor(ecart / 3600)} h`;
  return `il y a ${Math.floor(ecart / 86_400)} j`;
}

/** Envoie la réponse une seule fois, après l'avoir montrée retenue. */
function useReponse(id: string, onAnswer: Props["onAnswer"]) {
  const [retenu, setRetenu] = useState<string | null>(null);
  const minuterie = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(minuterie.current), []);
  const repondre = (marque: string, reponse: Reponse) => {
    if (retenu !== null) return;
    setRetenu(marque);
    minuterie.current = window.setTimeout(() => onAnswer(id, reponse), CONFIRMATION_MS);
  };
  return { retenu, repondre };
}

/** Flèches, Début, Fin et chiffres : la navigation d'une liste de réponses. */
function naviguer(e: KeyboardEvent<HTMLDivElement>): void {
  const lignes = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-ligne]")];
  if (lignes.length === 0) return;
  const dansUnChamp = e.target instanceof HTMLInputElement;
  const ici = lignes.indexOf(e.target as HTMLElement);
  const cibles: Record<string, number> = {
    ArrowDown: Math.min(ici + 1, lignes.length - 1),
    ArrowUp: Math.max(ici - 1, 0),
  };
  if (e.key in cibles) {
    e.preventDefault();
    lignes[cibles[e.key] ?? 0]?.focus();
  } else if (!dansUnChamp && /^[1-9]$/.test(e.key)) {
    const choix = e.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-ligne]");
    const bouton = choix[Number(e.key) - 1];
    if (!bouton) return;
    e.preventDefault();
    bouton.click();
  }
}

function LigneChoix(props: {
  rang: number;
  choix: AttentionItem["choices"][number];
  retenu: boolean;
  onChoisir: () => void;
}) {
  const { rang, choix, retenu, onChoisir } = props;
  return (
    <button
      type="button"
      className="locaryn-ilot-choix"
      data-ligne
      data-retenu={retenu}
      onClick={onChoisir}
    >
      <span className="locaryn-ilot-rang" aria-hidden="true">
        {retenu ? <Icon name="check" size={13} /> : rang}
      </span>
      <span className="locaryn-ilot-texte">
        <span className="locaryn-ilot-label">{choix.label}</span>
        {choix.hint && <span className="locaryn-ilot-precision">{choix.hint}</span>}
      </span>
    </button>
  );
}

function LigneLibre(props: { invite: string; secret: boolean; onEnvoyer: (t: string) => void }) {
  const { invite, secret, onEnvoyer } = props;
  const [libre, setLibre] = useState("");
  // Un mot de passe garde ses espaces : on n'y touche pas.
  const texte = secret ? libre : libre.trim();
  return (
    <form
      className="locaryn-ilot-libre"
      onSubmit={(e) => {
        e.preventDefault();
        if (texte) onEnvoyer(texte);
      }}
    >
      <span className="locaryn-ilot-rang" aria-hidden="true">
        <Icon name={secret ? "lock" : "edit"} size={13} />
      </span>
      <input
        data-ligne
        type={secret ? "password" : "text"}
        autoComplete={secret ? "off" : undefined}
        value={libre}
        placeholder={invite}
        aria-label={invite}
        onChange={(e) => setLibre(e.target.value)}
      />
      {texte && (
        <button type="submit" className="locaryn-btn-primary locaryn-ilot-envoi">
          {secret ? "Ranger dans le coffre" : "Répondre"}
        </button>
      )}
    </form>
  );
}

export function AttentionStrip({ item, ...actions }: Props) {
  return item ? <IlotQuestion item={item} {...actions} /> : null;
}

function IlotQuestion({ item, onAnswer, onDismiss, children }: Props & { item: AttentionItem }) {
  const { retenu, repondre } = useReponse(item.id, onAnswer);
  const erreur = item.urgency === "erreur";
  const quand = depuis(item.asked_at);
  return (
    <div
      className="locaryn-ilot"
      data-urgence={item.urgency}
      data-repondu={retenu !== null}
      // `region` et non `alertdialog` : rien n'est modal, et le lecteur
      // d'écran ne doit pas annoncer un piège de focus qui n'existe pas.
      role="region"
      aria-label={erreur ? "Quelque chose est cassé" : "Le modèle vous demande quelque chose"}
      onKeyDown={naviguer}
    >
      <div className="locaryn-ilot-tete">
        {erreur && (
          <span className="locaryn-ilot-alerte">
            <Icon name="warning" size={16} />
          </span>
        )}
        <p className="locaryn-ilot-titre">{item.title}</p>
        {quand && <span className="locaryn-ilot-quand">{quand}</span>}
        {/* Une alerte se ferme, une question se passe : « Fermer » laisserait
            croire qu'on répondra plus tard à une question abandonnée. */}
        <button
          type="button"
          className="locaryn-ilot-passer"
          title={
            item.blocking
              ? "Écarter sans répondre — le modèle continuera avec l'option la plus prudente"
              : undefined
          }
          onClick={() => onDismiss(item.id)}
        >
          {item.blocking ? "Passer" : "Fermer"}
        </button>
      </div>
      {item.detail && <p className="locaryn-ilot-detail">{item.detail}</p>}
      {children}
      {item.choices.map((c, i) => (
        <LigneChoix
          key={c.id}
          rang={i + 1}
          choix={c}
          retenu={retenu === c.id}
          onChoisir={() => repondre(c.id, { choice: c.id })}
        />
      ))}
      {item.free_text && (
        <LigneLibre
          invite={item.free_text}
          secret={item.secret === true}
          onEnvoyer={(text) => repondre("", { text })}
        />
      )}
    </div>
  );
}
