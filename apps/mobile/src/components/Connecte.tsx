import { type ReactNode, useRef, useState } from "react";
import { useApports } from "../hooks/useApports";
import type { MobileStatus } from "../lib/core";
import { listerDestinations } from "../lib/destinations";
import { ArchivesScreen } from "./ArchivesScreen";
import { Bandeau } from "./Bandeau";
import { Chat, type Demande } from "./Chat";
import { ExtensionView } from "./ExtensionView";
import { Extensions } from "./Extensions";
import { FiguresScreen } from "./FiguresScreen";
import { MemoryScreen } from "./MemoryScreen";
import { Models } from "./Models";
import { type Depart, Settings } from "./Settings";
import { Studio } from "./Studio";

type Props = {
  status: MobileStatus;
  ecran: string;
  aller: (ecran: string) => void;
  revenir: () => void;
  onRepris: (s: MobileStatus) => void;
  onScanner: () => void;
  onQuitter: () => void;
  /** Un appairage en cours passe devant tout le reste. */
  devant: ReactNode;
};

/**
 * L'application une fois connectée : la conversation, et les écrans qui se
 * posent devant elle. Elle reste montée derrière eux, sans quoi une réponse en
 * cours se perdait dès qu'on ouvrait les réglages.
 */
export function Connecte(props: Props) {
  const { status, ecran, aller, revenir, onQuitter, onScanner, devant } = props;
  const { capacites, extensions, relire } = useApports(true);
  /** La rubrique où les réglages s'ouvriront. */
  const [depart, setDepart] = useState<Depart | null>(null);
  const [demande, setDemande] = useState<Demande | null>(null);
  const compte = useRef(0);

  const auChat = (quoi: Omit<Demande, "n">) => {
    compte.current += 1;
    setDemande({ n: compte.current, ...quoi });
    aller("chat");
  };
  const ouvrir = (id: string) => auChat({ ouvrir: id });
  const versEcran = (vers: string, rubrique: Depart | null = null) => {
    setDepart(rubrique);
    aller(vers);
  };

  function autre(): ReactNode {
    switch (ecran) {
      case "chat":
        return null;
      case "archives":
        return <ArchivesScreen onBack={revenir} onOpenChat={ouvrir} />;
      case "figures":
        return <FiguresScreen onBack={revenir} onOpenChat={ouvrir} />;
      case "studio":
        return <Studio onBack={revenir} extensions={extensions} />;
      case "extensions":
        return <Extensions onBack={revenir} onChanged={() => void relire()} />;
      case "models":
        return <Models onBack={revenir} />;
      case "memory":
        return <MemoryScreen onBack={revenir} />;
      case "settings":
        return (
          <Settings
            status={status}
            depart={depart}
            onBack={revenir}
            onQuitter={onQuitter}
            onAller={(vers, id) => versEcran(vers, { id, directe: false })}
            onOpenChat={ouvrir}
          />
        );
      default:
        return (
          <ExtensionView
            ecran={ecran}
            extensions={extensions}
            onBack={revenir}
            onNavigate={aller}
            onOpenChat={(ecrire) => auChat({ ecrire })}
          />
        );
    }
  }

  const pose = devant ?? autre();
  return (
    <>
      <Bandeau onRepris={props.onRepris} onScanner={onScanner} onReconnecter={onQuitter} />
      <div className="lm-scene" hidden={pose !== null}>
        <Chat
          status={status}
          actif={pose === null}
          demande={demande}
          destinations={listerDestinations(capacites, extensions)}
          extensions={extensions}
          onAller={(d) => versEcran(d)}
          onMiseAJour={() => versEcran("settings", { id: "about", directe: true })}
        />
      </div>
      {pose !== null && <div className="lm-scene">{pose}</div>}
    </>
  );
}
