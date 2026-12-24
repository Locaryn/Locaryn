import { texteErreur } from "@locaryn/ui-core";
import { useCallback, useRef, useState } from "react";
import { type Message, api } from "../lib/core";
import { messageRelu } from "../lib/fil";
import { useRythme } from "./useRythme";

const RELECTURE_MS = 3000;

/** La conversation à l'écran : ses messages, son ouverture, sa relecture. */
export function useFil(suivre: boolean) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [courante, setCourante] = useState<string | null>(null);
  const [ouverture, setOuverture] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  /** L'erreur montrée vient de la lecture : la suivante, réussie, l'efface.
   *  Celle d'un envoi reste jusqu'au prochain, sinon elle passait en trois
   *  secondes sans qu'on ait pu la lire. */
  const lectureRatee = useRef(false);
  const couranteRef = useRef<string | null>(null);
  /** Les tours du serveur déjà montrés. `null` : une réponse vient de se jouer
   *  ici, son compte se reprendra à la prochaine lecture. */
  const connus = useRef<number | null>(null);

  const suivreConversation = useCallback((id: string | null) => {
    couranteRef.current = id;
    setCourante(id);
  }, []);

  const ouvrir = useCallback(
    async (id: string) => {
      suivreConversation(id);
      setMessages([]);
      setErreur(null);
      lectureRatee.current = false;
      setOuverture(true);
      try {
        const tours = await api.loadConversation(id);
        if (couranteRef.current !== id) return;
        setMessages(tours.map(messageRelu));
        connus.current = tours.length;
      } catch (e) {
        if (couranteRef.current !== id) return;
        lectureRatee.current = true;
        setErreur(texteErreur(e));
      } finally {
        if (couranteRef.current === id) setOuverture(false);
      }
    },
    [suivreConversation],
  );

  const vider = useCallback(() => {
    suivreConversation(null);
    setMessages([]);
    setErreur(null);
    setOuverture(false);
    connus.current = null;
  }, [suivreConversation]);

  const oublierCompte = useCallback(() => {
    connus.current = null;
  }, []);

  /** Ce que l'ordinateur a écrit depuis dans la même conversation. */
  const relire = useCallback(async () => {
    const id = couranteRef.current;
    if (!id) return;
    const avant = connus.current;
    try {
      const tours = await api.loadConversation(id);
      if (couranteRef.current !== id || connus.current !== avant) return;
      connus.current = tours.length;
      if (lectureRatee.current) setErreur(null);
      lectureRatee.current = false;
      if (avant === null || tours.length === avant) return;
      const neufs = tours.map(messageRelu);
      setMessages((m) => (tours.length < avant ? neufs : [...m, ...neufs.slice(avant)]));
    } catch (e) {
      // Le bandeau de connexion le dit déjà ; la prochaine lecture retentera.
      console.warn("conversation non relue :", e);
    }
  }, []);
  useRythme(relire, RELECTURE_MS, suivre && courante !== null && !ouverture);

  return {
    messages,
    setMessages,
    courante,
    couranteRef,
    suivreConversation,
    ouverture,
    erreur,
    setErreur,
    ouvrir,
    vider,
    oublierCompte,
  };
}

export type Fil = ReturnType<typeof useFil>;
