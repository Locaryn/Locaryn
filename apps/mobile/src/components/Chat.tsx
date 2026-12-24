import { type PieceJointe, agir, echecVisible, reculer, texteErreur } from "@locaryn/ui-core";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { useConversations } from "../hooks/useConversations";
import { useFil } from "../hooks/useFil";
import { type EnFile, useFileAttente } from "../hooks/useFileAttente";
import { useLargeEcran } from "../hooks/useLargeEcran";
import { useNiveau } from "../hooks/useNiveau";
import { useReponse } from "../hooks/useReponse";
import { type MobileStatus, type PhoneExtension, type QuestionModele, api } from "../lib/core";
import type { Destination } from "../lib/destinations";
import { useCoucheRetour } from "../lib/navigation";
import { texteDeReponse } from "../lib/question";
import { useLien } from "../lib/reachability";
import { Accueil } from "./chat/Accueil";
import { Autorisation } from "./chat/Autorisation";
import { BarreChat } from "./chat/BarreChat";
import { Composeur } from "./chat/Composeur";
import { Fil } from "./chat/Fil";
import { FileEnAttente } from "./chat/FileEnAttente";
import { Question } from "./chat/Question";
import { Historique } from "./historique/Historique";

/** Ce qu'un autre écran demande au chat. `n` distingue deux demandes égales. */
export type Demande = { n: number; ouvrir?: string; ecrire?: string };

type Props = {
  status: MobileStatus;
  /** Le chat reste monté derrière les autres écrans : une réponse en cours
   *  continue. Caché, il cesse seulement d'interroger le serveur. */
  actif: boolean;
  demande: Demande | null;
  destinations: Destination[];
  extensions: PhoneExtension[];
  onAller: (destination: string) => void;
  onMiseAJour: () => void;
};

/** L'état d'une conversation, et les gestes qui la font avancer. */
function useConversation({ status, actif, demande }: Props) {
  const [texte, setTexte] = useState("");
  const [pieces, setPieces] = useState<PieceJointe[]>([]);
  const [ephemere, setEphemere] = useState(false);
  const saisie = useRef<HTMLTextAreaElement>(null);
  /** Une réponse s'écrit ici : le fil ne se relit pas par-dessus. */
  const [enCours, setEnCours] = useState(false);

  const historique = useConversations(actif);
  const fil = useFil(actif && !enCours && !ephemere);
  const attente = useFileAttente(fil.courante, fil.couranteRef);
  const permission = useNiveau(fil.courante);
  const reponse = useReponse(fil, attente, {
    serveur: status.server_name ?? "Locaryn",
    ephemere,
    niveau: permission.avant,
    onPerdu: (t, p) => {
      setTexte((avant) => (avant ? `${t}\n${avant}` : t));
      setPieces((avant) => [...p, ...avant]);
    },
    onFini: () => {
      permission.oublier();
      // Une conversation éphémère n'apparaît nulle part.
      if (!ephemere) void historique.relire();
    },
  });
  useEffect(() => setEnCours(reponse.occupe), [reponse.occupe]);

  const ouvrir = (id: string) => {
    reponse.detacher();
    setEphemere(false);
    void fil.ouvrir(id);
    reponse.demandes.reprendre(id, () => fil.couranteRef.current === id);
  };
  const nouvelle = () => {
    reponse.detacher();
    fil.vider();
    setEphemere(false);
    permission.oublier();
  };

  /** Pendant une réponse, ou derrière une file, le message prend sa place dans
   *  la file : il ne la double jamais. */
  const envoyer = () => {
    const t = texte.trim();
    if (!t && pieces.length === 0) return;
    setTexte("");
    setPieces([]);
    if (reponse.occupe || attente.file.length > 0) {
      attente.ajouter(t, pieces);
      if (!reponse.occupe) attente.setPause(false);
      return;
    }
    void reponse.envoyer(t, pieces);
  };

  /** Reprendre le dernier message : il quitte la conversation avec sa réponse,
   *  sur le serveur aussi, et son texte revient dans le champ. */
  const modifier = async (rang: number) => {
    const id = fil.couranteRef.current;
    if (id) await api.rewindLastMessage(id);
    fil.oublierCompte();
    setTexte(fil.messages[rang].content);
    fil.setMessages((m) => m.slice(0, rang));
    reponse.setSuivantes([]);
    requestAnimationFrame(() => saisie.current?.focus());
  };

  /** Pendant une réponse, le modèle lit le message à sa prochaine étape ;
   *  sinon il part tout de suite, en tête. */
  const maintenant = (q: EnFile) => {
    // Une image ne se remet pas en cours de route : elle attend la suite.
    if (reponse.occupe && fil.couranteRef.current && q.pieces.length === 0) {
      void attente.remettre(q);
    } else attente.enTete(q);
  };

  const demandeRef = useRef({ ouvrir });
  demandeRef.current.ouvrir = ouvrir;
  useEffect(() => {
    if (demande?.ouvrir) demandeRef.current.ouvrir(demande.ouvrir);
    if (demande?.ecrire) setTexte(demande.ecrire);
  }, [demande]);

  return {
    texte,
    setTexte,
    pieces,
    setPieces,
    ephemere,
    setEphemere,
    saisie,
    historique,
    fil,
    attente,
    permission,
    reponse,
    ouvrir,
    nouvelle,
    envoyer,
    modifier,
    maintenant,
  };
}

type Conversation = ReturnType<typeof useConversation>;

/** Ce qui attend une réponse de la personne, juste au-dessus du champ. */
function Demandes({ c }: { c: Conversation }) {
  const { demandes, occupe, envoyer } = c.reponse;
  const accord = demandes.accords[0];
  const courante = c.fil.courante;
  if (accord) {
    return (
      <Autorisation
        key={accord.call_id}
        demande={accord}
        suivantes={demandes.accords.length - 1}
        onTrancher={demandes.trancher}
        onAutonome={courante ? () => c.permission.poser("autonomous") : undefined}
      />
    );
  }
  const auService = (q: QuestionModele, reponse: Parameters<typeof demandes.repondre>[1]) =>
    void demandes.repondre(q.id, reponse).catch((e) => c.fil.setErreur(texteErreur(e)));
  return (
    <Question
      question={demandes.question}
      onPasser={(q) => (q.attendue ? auService(q, null) : demandes.setQuestion(null))}
      onRepondre={(q, reponse) => {
        if (q.attendue) return auService(q, reponse);
        const texte = reponse.text ?? reponse.choice;
        if (!texte) return;
        demandes.setQuestion(null);
        const message = texteDeReponse(q, texte);
        // Pendant la réponse, le modèle la lit à sa prochaine étape.
        if (occupe) void c.attente.remettre(c.attente.ajouter(message, []));
        else void envoyer(message);
      }}
    />
  );
}

/** React 18 ne connaît pas encore `inert` : l'attribut se pose tel quel. */
const inerte = (oui: boolean) => (oui ? { inert: "" } : {});

/**
 * Le clavier du tiroir ouvert : il prend le focus et le rend en se fermant, et
 * Échap recule d'un cran, comme le retour d'Android — une sélection en cours
 * s'annule avant que le tiroir ne se ferme.
 */
function useClavierDuTiroir(ouvert: boolean, tiroir: RefObject<HTMLElement>): void {
  useEffect(() => {
    if (!ouvert) return;
    const avant = document.activeElement;
    tiroir.current?.focus({ preventScroll: true });
    const surTouche = (e: KeyboardEvent) => {
      // Une feuille ouverte depuis le tiroir se pose devant lui, avec son Échap.
      const devant = e.target instanceof Element && e.target.closest(".lm-voile") !== null;
      if (e.key === "Escape" && !devant) agir(() => reculer(1));
    };
    document.addEventListener("keydown", surTouche);
    return () => {
      document.removeEventListener("keydown", surTouche);
      if (avant instanceof HTMLElement && avant.isConnected) avant.focus({ preventScroll: true });
    };
  }, [ouvert, tiroir]);
}

/**
 * La conversation. Tout le travail se fait sur la machine à l'autre bout : ici,
 * un fil et un champ. L'historique est celui du serveur, donc celui de
 * l'ordinateur : une phrase écrite ici se lit là-bas, et l'inverse.
 */
export function Chat(props: Props) {
  const { status, actif, extensions, onAller } = props;
  const c = useConversation(props);
  const large = useLargeEcran();
  const [tiroir, setTiroir] = useState(false);
  const devant = tiroir && !large;
  const tiroirRef = useRef<HTMLDivElement>(null);
  useCoucheRetour(devant, () => setTiroir(false));
  useClavierDuTiroir(devant, tiroirRef);

  const { fil, historique, reponse } = c;
  const serveur = status.server_name ?? "Locaryn";
  const neuve = fil.messages.length === 0 && !fil.courante;
  const joint = useLien() === "ok" ? "Connecté" : "Ne répond pas";
  const lieu = status.travelling ? "À distance" : neuve ? joint : serveur;
  const titre = historique.liste?.find((x) => x.id === fil.courante)?.title;
  const puis = (geste: () => void) => () => {
    setTiroir(false);
    geste();
  };
  const allerRef = useRef(onAller);
  allerRef.current = onAller;
  const aller = useCallback((d: string) => allerRef.current(d), []);

  return (
    <div className="lm-chat" data-large={large}>
      <div ref={tiroirRef} className="lm-tiroir" data-ouvert={tiroir || large} tabIndex={-1}>
        <button
          type="button"
          tabIndex={-1}
          className="lm-tiroir-voile"
          aria-label="Fermer l'historique"
          onClick={() => setTiroir(false)}
        />
        <Historique
          ouvert={actif && (tiroir || large)}
          conversations={historique.liste}
          erreur={historique.erreur}
          courante={fil.courante}
          destinations={props.destinations}
          onOuvrir={(id) => puis(() => c.ouvrir(id))()}
          onNouvelle={puis(c.nouvelle)}
          onAller={(d) => puis(() => onAller(d))()}
          onFermer={() => setTiroir(false)}
          relire={historique.relire}
        />
      </div>
      <div className="lm-ecran" {...inerte(devant)}>
        <BarreChat
          titre={neuve ? serveur : (titre ?? (c.ephemere ? "Éphémère" : "Conversation"))}
          lieu={lieu}
          onHistorique={
            large
              ? undefined
              : () => {
                  setTiroir(true);
                  void historique.relire();
                }
          }
          ephemere={
            neuve ? { actif: c.ephemere, basculer: () => c.setEphemere((v) => !v) } : undefined
          }
          onNouvelle={neuve ? undefined : c.nouvelle}
          conversation={fil.courante}
          occupe={reponse.occupe}
          actif={actif}
          onCompressee={() => fil.courante && c.ouvrir(fil.courante)}
          extensions={extensions}
          onAller={aller}
          onMiseAJour={props.onMiseAJour}
        />
        <Fil
          messages={fil.messages}
          conversation={fil.courante}
          ouverture={fil.ouverture}
          occupe={reponse.occupe}
          phase={reponse.phase}
          suivantes={reponse.suivantes}
          erreur={fil.erreur}
          accueil={
            <Accueil
              serveur={serveur}
              ephemere={c.ephemere}
              onIdee={(t) => {
                c.setTexte(t);
                c.saisie.current?.focus();
              }}
            />
          }
          onSuivante={(t) => void reponse.envoyer(t)}
          onModifier={(rang) => void c.modifier(rang).catch(echecVisible("Modification"))}
          onReprendre={
            fil.courante && fil.messages.length === 0
              ? () => fil.courante && void fil.ouvrir(fil.courante)
              : undefined
          }
        />
        <div className="lm-bas">
          <Demandes c={c} />
          <FileEnAttente attente={c.attente} occupe={reponse.occupe} onMaintenant={c.maintenant} />
          <Composeur
            saisie={c.saisie}
            texte={c.texte}
            setTexte={c.setTexte}
            pieces={c.pieces}
            setPieces={c.setPieces}
            occupe={reponse.occupe}
            ephemere={c.ephemere}
            niveau={c.permission.niveau}
            onNiveau={c.permission.poser}
            extensions={extensions}
            onEnvoyer={c.envoyer}
            onArreter={() => void reponse.arreter()}
            onAller={aller}
          />
        </div>
      </div>
    </div>
  );
}
