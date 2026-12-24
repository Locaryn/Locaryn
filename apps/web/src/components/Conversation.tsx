import { AttentionStrip, CommandesOuvertes } from "@locaryn/ui-chat";
import { Icon, echecVisible } from "@locaryn/ui-core";
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import {
  type EtatFil,
  FIL_VIDE,
  accesCommandes,
  accorder,
  arreter,
  compresser,
  creer,
  envoyer,
  filDe,
  ouvrir,
  quitter,
  repondreQuestion,
  retirerDeLaFile,
  revenir,
  viderFile,
} from "../lib/conversation";
import { TACTILE, useMedia } from "../lib/etats";
import { useMagasin } from "../lib/magasin";
import { Accord } from "./Accord";
import { Fil } from "./Fil";
import { FileAttente } from "./FileAttente";
import { Installation } from "./Installation";
import { LigneSaisie, useAutorisation } from "./LigneSaisie";
import { type Brouillon, Saisie, lirePieces } from "./Saisie";

const IDEES = [
  "Explique-moi un sujet simplement",
  "Aide-moi à écrire un message",
  "Compare deux solutions et donne ton avis",
];

const VIERGE: Brouillon = { texte: "", pieces: [] };
/** Ce qu'on était en train d'écrire, conversation par conversation. */
const brouillons = new Map<string, Brouillon>();

function useBrouillon(cle: string): [Brouillon, (b: Brouillon) => void] {
  const [, redessiner] = useState(0);
  return [
    brouillons.get(cle) ?? VIERGE,
    (b) => {
      brouillons.set(cle, b);
      redessiner((n) => n + 1);
    },
  ];
}

/** Le nom du modèle en service, relu quand on revient sur la page ; `undefined` avant de le savoir. */
function useModele(): string | null | undefined {
  const [modele, setModele] = useState<string | null>();
  useEffect(() => {
    const lire = () => {
      if (!document.hidden) api.activeModel().then(setModele, echecVisible("Lecture du modèle"));
    };
    lire();
    document.addEventListener("visibilitychange", lire);
    return () => document.removeEventListener("visibilitychange", lire);
  }, []);
  return modele;
}

/** Ouvre la conversation, et la relit quand on revient sur l'onglet. */
function useOuverture(id: string | null): void {
  useEffect(() => {
    if (!id) return;
    const rouvrir = () => {
      if (!document.hidden) void ouvrir(id);
    };
    rouvrir();
    document.addEventListener("visibilitychange", rouvrir);
    return () => {
      document.removeEventListener("visibilitychange", rouvrir);
      quitter(id);
    };
  }, [id]);
}

/** Déposer des fichiers n'importe où sur la conversation. */
function useDepot(onFichiers: (f: File[]) => void) {
  const [survole, setSurvole] = useState(false);
  const porteDesFichiers = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");
  return {
    survole,
    gestes: {
      onDragOver: (e: React.DragEvent) => {
        if (!porteDesFichiers(e)) return;
        e.preventDefault();
        setSurvole(true);
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSurvole(false);
      },
      onDrop: (e: React.DragEvent) => {
        if (!porteDesFichiers(e)) return;
        e.preventDefault();
        setSurvole(false);
        onFichiers([...e.dataTransfer.files]);
      },
    },
  };
}

function Accueil({ projet, onIdee }: { projet: string | null; onIdee: (t: string) => void }) {
  return (
    <div className="locaryn-accueil">
      <h1>{projet ? `Que voulez-vous faire dans ${projet} ?` : "Que voulez-vous faire ?"}</h1>
      {IDEES.map((idee) => (
        <button
          key={idee}
          type="button"
          className="locaryn-accueil-idee"
          onClick={() => onIdee(idee)}
        >
          <span>{idee}</span>
          <Icon name="arrow-right" size={16} />
        </button>
      ))}
      <Installation />
    </div>
  );
}

/** L'accord à demander maintenant : celui de la réponse, sinon d'un sous-agent. */
function prochainAccord({ accords, equipe }: EtatFil) {
  if (accords[0]) return { demande: accords[0] };
  for (const agent of equipe) if (agent.accord) return { demande: agent.accord, agent };
  return null;
}

interface Props {
  /** `null` : l'accueil, la conversation naît au premier message. */
  id: string | null;
  projet: { id: string; name: string } | null;
  onCreee: (id: string) => void;
  onModeles: () => void;
  /** Supprimée depuis un autre appareil, ou jamais connue. */
  onAbsente: () => void;
}

export function Conversation({ id, projet, onCreee, onModeles, onAbsente }: Props) {
  const fil = id ? filDe(id) : FIL_VIDE;
  const etat = useMagasin(fil);
  const [brouillon, setBrouillon] = useBrouillon(id ?? "accueil");
  const [creation, setCreation] = useState(false);
  const autorisation = useAutorisation(id, onAbsente);
  const modele = useModele();
  const tactile = useMedia(TACTILE);
  useOuverture(id);
  const commandes = useMemo(() => (id ? accesCommandes(id) : null), [id]);
  const accord = prochainAccord(etat);

  const ajouter = async (fichiers: File[]) => {
    const pieces = [...brouillon.pieces, ...(await lirePieces(fichiers))];
    setBrouillon({ ...brouillon, pieces });
  };
  const depot = useDepot((f) => void ajouter(f));

  async function envoyerMessage({ texte, pieces }: Brouillon) {
    if (id) {
      envoyer(id, texte.trim(), pieces);
      return true;
    }
    setCreation(true);
    try {
      const neuve = await creer(projet?.id);
      await autorisation.reporter(neuve);
      envoyer(neuve, texte.trim(), pieces);
      onCreee(neuve);
      return true;
    } catch (e) {
      echecVisible("Création de la conversation")(e);
      return false;
    } finally {
      setCreation(false);
    }
  }
  const envoyerBrouillon = async () => {
    if (await envoyerMessage(brouillon)) setBrouillon(VIERGE);
  };
  const modifier = async () => {
    const texte = id && (await revenir(id));
    if (texte) setBrouillon({ texte, pieces: [] });
  };

  return (
    <section className="locaryn-chat" aria-label="Conversation" {...depot.gestes}>
      {depot.survole && (
        <div className="locaryn-depot" aria-hidden="true">
          <div className="locaryn-depot-carte">
            <Icon name="download-simple" size={28} />
            <strong>Déposez vos fichiers</strong>
            <span>Images, PDF, textes, code : ils seront joints au message.</span>
          </div>
        </div>
      )}
      <CommandesOuvertes.Provider value={commandes}>
        <Fil
          id={id}
          etat={etat}
          accueil={
            <Accueil
              projet={projet?.name ?? null}
              onIdee={(texte) => void envoyerMessage({ texte, pieces: [] })}
            />
          }
          onSuite={(texte) => void envoyerMessage({ texte, pieces: [] })}
          onModifier={() => void modifier()}
        />
      </CommandesOuvertes.Provider>
      <div className="locaryn-composer">
        {id && accord && (
          <Accord
            key={`${accord.agent?.id}:${accord.demande.call_id}`}
            demande={accord.demande}
            agent={accord.agent?.nom}
            onRepondre={(oui, portee) =>
              void accorder(id, accord.demande, oui, portee, accord.agent?.id)
            }
          />
        )}
        {id && !accord && (
          <AttentionStrip
            key={etat.question?.id}
            item={etat.question}
            onAnswer={(question, reponse) => void repondreQuestion(id, question, reponse)}
            onDismiss={(question) => void repondreQuestion(id, question, null)}
          />
        )}
        {id && (
          <FileAttente
            file={etat.file}
            occupe={etat.reponse !== "repos"}
            onRetirer={(m) => void retirerDeLaFile(id, m)}
            onEnvoyer={() => void viderFile(id)}
          />
        )}
        <Saisie
          brouillon={brouillon}
          onChange={setBrouillon}
          reponse={etat.reponse}
          creation={creation}
          tactile={tactile}
          onEnvoyer={() => void envoyerBrouillon()}
          onArreter={() => id && void arreter(id)}
        >
          <LigneSaisie
            modele={modele}
            onModele={onModeles}
            niveau={autorisation.niveau}
            onNiveau={(n) => void autorisation.changer(n)}
            contexte={etat.contexte}
            onCompresser={() => id && void compresser(id)}
          />
        </Saisie>
      </div>
    </section>
  );
}
