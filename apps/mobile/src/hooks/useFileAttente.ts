import { type PieceJointe, echecJournalise, echecVisible } from "@locaryn/ui-core";
import { type RefObject, useCallback, useMemo, useRef, useState } from "react";
import { api } from "../lib/core";
import { nouvelId } from "../lib/fil";

/** Un message écrit pendant que le modèle travaille. */
export type EnFile = {
  id: string;
  texte: string;
  pieces: PieceJointe[];
  remis: boolean;
  /** Il répond à cette conversation : ouvrir une autre ne l'y envoie pas. */
  conversation: string | null;
};

/** Les messages qui attendent la fin de la réponse, dans l'ordre. */
export function useFileAttente(courante: string | null, couranteRef: RefObject<string | null>) {
  const [tous, setFile] = useState<EnFile[]>([]);
  const file = useMemo(
    () => tous.filter((q) => q.conversation === null || q.conversation === courante),
    [tous, courante],
  );
  /** Après un Stop, la file attend la personne. */
  const [pause, setPause] = useState(false);
  const fileRef = useRef<EnFile[]>([]);
  fileRef.current = file;

  const marquer = useCallback((id: string, remis: boolean) => {
    setFile((f) => f.map((x) => (x.id === id ? { ...x, remis } : x)));
  }, []);
  const oter = useCallback((id: string) => setFile((f) => f.filter((x) => x.id !== id)), []);

  const ajouter = useCallback(
    (texte: string, pieces: PieceJointe[]): EnFile => {
      const conversation = couranteRef.current;
      const neuf = { id: nouvelId("q"), texte, pieces, remis: false, conversation };
      setFile((f) => [...f, neuf]);
      return neuf;
    },
    [couranteRef],
  );

  /** Remettre au modèle un message qu'il lira à sa prochaine étape. */
  const remettre = useCallback(
    async (q: EnFile) => {
      const id = couranteRef.current;
      if (!id) return;
      marquer(q.id, true);
      await api.depositMessage(id, q.id, q.texte).catch((e) => {
        marquer(q.id, false);
        echecVisible("Envoi")(e);
      });
    },
    [couranteRef, marquer],
  );

  const enTete = useCallback((q: EnFile) => {
    setFile((f) => [q, ...f.filter((x) => x.id !== q.id)]);
    setPause(false);
  }, []);

  const retirer = useCallback(
    async (q: EnFile) => {
      const id = couranteRef.current;
      if (q.remis && id) {
        const repris = await api.withdrawMessage(id, q.id).catch(echecVisible("Retrait"));
        // `false` : le modèle l'a déjà lu, il arrive dans le fil.
        if (!repris) return;
      }
      oter(q.id);
    },
    [couranteRef, oter],
  );

  /** La réponse est finie sans qu'un message remis ait été lu : il redevient
   *  un message en file, qui part normalement. */
  const reprendreLesRemis = useCallback(
    async (id: string | null) => {
      if (!id) return;
      for (const q of fileRef.current.filter((x) => x.remis)) {
        const repris = await api
          .withdrawMessage(id, q.id)
          .catch(echecJournalise("message remis non repris"));
        // Sans réponse du serveur, mieux vaut le renvoyer que le perdre.
        if (repris !== false) marquer(q.id, false);
      }
    },
    [marquer],
  );

  return {
    file,
    fileRef,
    pause,
    setPause,
    ajouter,
    remettre,
    enTete,
    oter,
    retirer,
    reprendreLesRemis,
  };
}

export type FileAttente = ReturnType<typeof useFileAttente>;
