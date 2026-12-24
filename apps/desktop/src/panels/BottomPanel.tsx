import { Icon } from "@locaryn/ui-core";
import { useState } from "react";
import { Journal } from "../components/workspace/Journal";
import { PtyTerminal } from "../components/workspace/PtyTerminal";
import { TerminalConsole } from "../components/workspace/TerminalConsole";
import { useSessionWorkspace } from "../hooks/useSessionWorkspace";
import { isTauri } from "../lib/core";

type Props = { cwd: string | null; sessionId?: string | null; onFermer: () => void };

const ONGLETS = { terminal: "Terminal", logs: "Journaux" } as const;

export function BottomPanel({ cwd, sessionId, onFermer }: Props) {
  // Le vrai dossier de la conversation : pour une conversation libre, le
  // dossier temporaire que le service lui a créé.
  const resolvedCwd = useSessionWorkspace(sessionId, cwd);
  const [tab, setTab] = useState<keyof typeof ONGLETS>("terminal");

  return (
    <section className="lc-bas" aria-label="Terminal et journaux">
      <div className="lw-tabs" role="tablist" aria-label="Terminal et journaux">
        {(Object.keys(ONGLETS) as (keyof typeof ONGLETS)[]).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`lw-tab lw-tab-btn${tab === id ? " lw-tab-active" : ""}`}
            onClick={() => setTab(id)}
          >
            {ONGLETS[id]}
          </button>
        ))}
        <span className="lc-dossier" data-no-translate title={resolvedCwd ?? ""}>
          {resolvedCwd}
        </span>
        <button
          type="button"
          className="lw-icon-btn"
          aria-label="Masquer le terminal"
          title="Masquer le terminal"
          onClick={onFermer}
        >
          <Icon name="x" size={16} />
        </button>
      </div>
      <div className="lc-bas-corps">
        {/* Gardé monté quand on passe aux journaux : la sortie reste. */}
        <div hidden={tab !== "terminal"} className="lc-bas-terminal">
          {isTauri ? (
            <PtyTerminal cwd={resolvedCwd} visible={tab === "terminal"} />
          ) : (
            <TerminalConsole cwd={resolvedCwd} />
          )}
        </div>
        {tab === "logs" && <Journal />}
      </div>
    </section>
  );
}
