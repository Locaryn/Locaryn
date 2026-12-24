import {
  type PieceJointe,
  composerMessage,
  echecJournalise,
  splitReasoning,
  texteErreur,
} from "@locaryn/ui-core";
import { useEffect, useRef, useState } from "react";
import { type ChatStreamEvent, api } from "../lib/core";
import { appliquer, clore, messageEnvoye, nouvelId } from "../lib/fil";
import { notifyMessageReceived } from "../lib/notifications";
import { useDemandes } from "./useDemandes";
import type { Fil } from "./useFil";
import type { FileAttente } from "./useFileAttente";

/** Ce qu'on attend avant le premier mot. */
export type Phase = "charge" | "lit" | "resume" | "arrete";

type Options = {
  serveur: string;
  ephemere: boolean;
  /** L'autorisation choisie avant le premier message d'une conversation. */
  niveau: string | null;
  /** Rien n'est venu : le texte revient dans le champ plutôt que d'être perdu. */
  onPerdu: (texte: string, pieces: PieceJointe[]) => void;
  onFini: () => void;
};

/** Envoyer un message et suivre la réponse en direct, file comprise. */
export function useReponse(fil: Fil, attente: FileAttente, options: Options) {
  const [occupe, setOccupe] = useState(false);
  const [phase, setPhase] = useState<Phase>("lit");
  const [suivantes, setSuivantes] = useState<string[]>([]);
  const demandes = useDemandes();
  const arret = useRef(false);
  /** Un Stop tombé avant que le serveur ait commencé peut y rester sans effet :
   *  il repart une fois, au premier signe de la réponse elle-même. */
  const arretRedit = useRef(false);
  /** Ouvrir une autre conversation fait avancer ce numéro, et la réponse
   *  précédente cesse d'écrire ici : elle continue et s'enregistre là-bas. */
  const tour = useRef(0);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const suivre = (ev: ChatStreamEvent) => {
    if (ev.type === "session") {
      fil.suivreConversation(ev.id);
      // Arrêtée avant même d'avoir une conversation.
      if (arret.current) void arreter();
      return;
    }
    if (arret.current && !arretRedit.current && ev.type !== "loading") {
      arretRedit.current = true;
      void arreter();
    }
    if (ev.type === "loading") setPhase(arret.current ? "arrete" : "charge");
    else if (ev.type === "context_compaction") setPhase(ev.phase === "started" ? "resume" : "lit");
    else if (ev.type === "mail_read") {
      const lus = attente.fileRef.current.filter((q) => ev.ids.includes(q.id));
      for (const q of lus) attente.oter(q.id);
      fil.setMessages((m) => [
        ...m,
        ...lus.map((q) => ({ ...messageEnvoye(q.texte, []), luEnCours: true })),
      ]);
    } else {
      if (ev.type !== "log") setPhase(arret.current ? "arrete" : "lit");
      demandes.lire(ev, fil.couranteRef.current);
      fil.setMessages((m) => appliquer(m, ev));
    }
  };

  /** Les suites proposées sous la réponse : un appel discret. */
  const proposer = async (n: number, reponse: string, demande: string) => {
    const liste = await api
      .suggestFollowups(reponse, demande)
      .catch(echecJournalise("suggestions indisponibles"));
    if (liste && tour.current === n) setSuivantes(liste);
  };

  const envoyer = async (texte: string, pieces: PieceJointe[] = []) => {
    const n = ++tour.current;
    const { serveur, ephemere, niveau, onPerdu, onFini } = optionsRef.current;
    const envoye = { ...messageEnvoye(texte, pieces), id: nouvelId("u") };
    const images = pieces.filter((p) => p.genre === "image").map((p) => p.contenu);
    const depuis = fil.couranteRef.current;
    let brut = "";
    arret.current = false;
    arretRedit.current = false;
    fil.oublierCompte();
    fil.setErreur(null);
    fil.setMessages((m) => [...m, envoye]);
    setSuivantes([]);
    setPhase("lit");
    setOccupe(true);
    try {
      const recevoir = (ev: ChatStreamEvent) => {
        if (tour.current !== n) return;
        if (ev.type === "token") brut += ev.text;
        suivre(ev);
      };
      const id = await api.sendStream(
        composerMessage(texte, pieces),
        depuis,
        ephemere,
        recevoir,
        images.length > 0 ? images : undefined,
        depuis ? null : niveau,
      );
      const reponse = splitReasoning(brut).answer.trim();
      if (document.hidden && reponse) notifyMessageReceived(serveur, reponse);
      onFini();
      if (tour.current === n && reponse && !arret.current) void proposer(n, reponse, texte);
      await attente.reprendreLesRemis(id);
    } catch (e) {
      if (tour.current !== n) return;
      fil.setErreur(texteErreur(e));
      if (!brut) {
        fil.setMessages((m) => m.filter((x) => x.id !== envoye.id));
        onPerdu(texte, pieces);
      }
      await attente.reprendreLesRemis(fil.couranteRef.current);
    } finally {
      if (tour.current === n) {
        setOccupe(false);
        demandes.finir();
        fil.setMessages(clore);
      }
      if (arret.current && attente.fileRef.current.length > 0) attente.setPause(true);
    }
  };
  const envoyerRef = useRef(envoyer);
  envoyerRef.current = envoyer;

  // La file part d'elle-même, dans l'ordre, dès que le modèle est libre.
  const { file, pause, oter } = attente;
  useEffect(() => {
    if (occupe || pause) return;
    const prochain = file.find((m) => !m.remis);
    if (!prochain) return;
    oter(prochain.id);
    void envoyerRef.current(prochain.texte, prochain.pieces);
  }, [occupe, pause, file, oter]);

  /** Laisser la réponse en cours à sa conversation avant d'en changer. */
  const detacher = () => {
    tour.current += 1;
    setSuivantes([]);
    setOccupe(false);
    demandes.oublier();
    if (attente.fileRef.current.length > 0) attente.setPause(true);
  };

  const arreter = async () => {
    const id = fil.couranteRef.current;
    arret.current = true;
    setPhase("arrete");
    if (attente.fileRef.current.length > 0) attente.setPause(true);
    if (!id) return;
    await api.cancelMessage(id).catch((e) => fil.setErreur(texteErreur(e)));
  };

  return { occupe, phase, suivantes, setSuivantes, demandes, envoyer, arreter, detacher };
}

export type Reponse = ReturnType<typeof useReponse>;
