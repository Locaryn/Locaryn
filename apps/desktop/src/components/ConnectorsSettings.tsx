import { type FormEvent, useCallback, useEffect, useState } from "react";
import { type ConnectorType, type ImportMcpResult, type McpServerInfo, core } from "../lib/core";
import { confirmer } from "../lib/dialog";
import { McpJsonImport } from "./McpJsonImport";
import { McpToolsDialog } from "./McpToolsDialog";
import { ModalShell } from "./ModalShell";
import { MenuActions } from "./reglages/MenuActions";
import {
  ChoixReglage,
  EtatPoint,
  GroupeReglages,
  LigneBascule,
  LigneReglage,
  type OptionChoix,
  RepliReglages,
} from "./reglages/Reglage";

/** L'entrée « personnalisé » du service : le bouton d'ajout la remplace. */
const MCP_CUSTOM_TYPE = "mcp_custom";

function isMcpType(type: ConnectorType): boolean {
  return type.category === "extension" || type.type_id.startsWith("mcp");
}

type EtatConnecteur = "connecte" | "attente" | "arrete";

/** Connecté, démarré mais son application n'est pas ouverte, ou arrêté. */
function etatMcp(m: McpServerInfo): EtatConnecteur {
  if (!m.running) return "arrete";
  return m.companion && !m.companion.running ? "attente" : "connecte";
}

const ORDRE_ETAT: Record<EtatConnecteur, number> = { connecte: 0, attente: 1, arrete: 2 };

/** Les connectés d'abord : ce sont ceux que le modèle peut utiliser. */
function trierMcp(liste: McpServerInfo[]): McpServerInfo[] {
  return [...liste].sort((a, b) => ORDRE_ETAT[etatMcp(a)] - ORDRE_ETAT[etatMcp(b)]);
}

/** L'état écrit en toutes lettres, pas seulement une couleur. */
function EtatMcp({ server }: { server: McpServerInfo }) {
  const etat = etatMcp(server);
  if (etat === "connecte") return <EtatPoint ton="actif">Connecté</EtatPoint>;
  if (etat === "arrete") return <EtatPoint>Arrêté</EtatPoint>;
  return <EtatPoint ton="alerte">{`${server.companion?.name ?? "Application"} fermé`}</EtatPoint>;
}

/** Ce que le connecteur apporte, ou ce qui l'empêche de répondre. */
function detailMcp(m: McpServerInfo): string {
  if (etatMcp(m) === "attente") {
    return `Ouvrez ${m.companion?.name ?? "l'application"} : ses outils répondront aussitôt.`;
  }
  if (!m.running) return m.target;
  if (m.tools.length === 0) return "Démarré, mais ce serveur n'annonce aucun outil.";
  const refuses = m.disabled_tools?.length ?? 0;
  const suite = m.tools.length > 3 ? "…" : "";
  const nombre = `${m.tools.length} outil${m.tools.length > 1 ? "s" : ""}`;
  return `${nombre}${refuses > 0 ? `, ${refuses} interdits` : ""} : ${m.tools.slice(0, 3).join(", ")}${suite}`;
}

function messageDe(e: unknown): string {
  return String(e).replace(/^Error:\s*/, "");
}

/** Les connecteurs, relus toutes les dix secondes et à chaque retour sur la
 *  fenêtre : un logiciel s'ouvre ou se ferme sans que l'application le sache. */
function useConnecteurs() {
  const [serveurs, setServeurs] = useState<McpServerInfo[]>([]);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const relire = useCallback(async () => {
    try {
      setServeurs(await core.listMcpServers());
    } catch (e) {
      // Relue toutes les dix secondes : vider la liste sur une lecture manquée
      // fermait le réglage des outils en cours.
      console.warn("[Connecteurs] liste illisible, la précédente reste affichée :", e);
    }
  }, []);
  useEffect(() => {
    void relire();
    const id = window.setInterval(() => void relire(), 10_000);
    const auRetour = () => void relire();
    window.addEventListener("focus", auRetour);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", auRetour);
    };
  }, [relire]);

  async function agir(nom: string, action: () => Promise<unknown>) {
    setOccupe(nom);
    setErreur(null);
    try {
      await action();
    } catch (e) {
      setErreur(messageDe(e));
    } finally {
      await relire();
      setOccupe(null);
    }
  }
  return { serveurs, setServeurs, occupe, erreur, setErreur, relire, agir };
}

export function ConnectorsSettings() {
  const { serveurs, setServeurs, occupe, erreur, setErreur, relire, agir } = useConnecteurs();
  const [ajout, setAjout] = useState(false);
  // Le connecteur dont on règle les outils (liste, cases à cocher).
  const [reglage, setReglage] = useState<string | null>(null);
  const regle = serveurs.find((s) => s.name === reglage);

  const basculer = (m: McpServerInfo) =>
    agir(m.name, () => (m.running ? core.stopMcpServer(m.name) : core.startMcpServer(m.name)));
  async function retirer(m: McpServerInfo) {
    if (!(await confirmer(`Retirer « ${m.name} » ?`))) return;
    await agir(m.name, () => core.removeMcpServer(m.name));
  }
  function importes(r: ImportMcpResult) {
    setServeurs(r.servers);
    setErreur(r.errors.length > 0 ? r.errors.join(" ") : null);
    setAjout(false);
  }

  return (
    <>
      <GroupeReglages
        repere="Connecteurs"
        aide="Des outils et des données de l'extérieur, mis à la disposition du modèle."
        action={
          <button type="button" className="locaryn-btn-primary" onClick={() => setAjout(true)}>
            Ajouter
          </button>
        }
      >
        {erreur && <div className="locaryn-vp-error">{erreur}</div>}
        {serveurs.length === 0 && <p className="lo-vide">Aucun connecteur pour l'instant.</p>}
        {trierMcp(serveurs).map((m) => (
          <LigneConnecteur
            key={m.name}
            serveur={m}
            occupe={occupe === m.name}
            onBasculer={() => void basculer(m)}
            onOutils={() => setReglage(m.name)}
            onRetirer={() => void retirer(m)}
          />
        ))}
      </GroupeReglages>
      <Allegement onErreur={setErreur} />
      <Idees />

      {regle && (
        <McpToolsDialog
          server={regle}
          onClose={() => setReglage(null)}
          onChanged={() => void relire()}
        />
      )}
      {ajout && (
        <AjoutConnecteur
          onImportes={importes}
          onAjoute={() => {
            setAjout(false);
            void relire();
          }}
          onErreur={setErreur}
          onFermer={() => setAjout(false)}
        />
      )}
    </>
  );
}

type LigneConnecteurProps = {
  serveur: McpServerInfo;
  occupe: boolean;
  onBasculer: () => void;
  onOutils: () => void;
  onRetirer: () => void;
};

function LigneConnecteur(props: LigneConnecteurProps) {
  const { serveur: m, occupe, onBasculer, onOutils, onRetirer } = props;
  const variables = Object.keys(m.env ?? {});
  return (
    <LigneReglage
      nom={<span data-no-translate>{m.name}</span>}
      aide={
        <span title={[m.transport, m.target, ...variables.map((v) => `${v}=…`)].join("\n")}>
          {detailMcp(m)}
        </span>
      }
    >
      <EtatMcp server={m} />
      <button type="button" className="locaryn-btn-ghost" disabled={occupe} onClick={onBasculer}>
        {m.running ? "Arrêter" : "Démarrer"}
      </button>
      <MenuActions
        label={`Autres actions pour ${m.name}`}
        actions={[
          { icon: "sliders", label: "Choisir ses outils", onClick: onOutils },
          { icon: "trash", label: "Retirer", danger: true, disabled: occupe, onClick: onRetirer },
        ]}
      />
    </LigneReglage>
  );
}

/** Éteint, le modèle reçoit d'un coup toutes les commandes des connecteurs ;
 *  allumé, une ligne par connecteur, et ses commandes à la demande. */
function Allegement({ onErreur }: { onErreur: (message: string) => void }) {
  const [actif, setActif] = useState<boolean | null>(null);
  useEffect(() => {
    core
      .outilsAlleges()
      .then(setActif)
      .catch((e: unknown) => console.warn("réglage des outils illisible :", e));
  }, []);
  return (
    <LigneBascule
      nom="Catalogue allégé"
      aide="Pour les petits modèles, qui se perdent dans une longue liste de commandes."
      plus="Le modèle reçoit d'abord une ligne par connecteur : son nom, ce qu'il fait, combien de commandes. Il charge un connecteur entier quand la demande le désigne. Ceux que vous citez avec « @ » et les outils intégrés restent toujours chargés."
      actif={actif === true}
      disabled={actif === null}
      onChange={(v) => {
        core
          .definirOutilsAlleges(v)
          .then(setActif)
          .catch((e) => onErreur(messageDe(e)));
      }}
    />
  );
}

/** Ce qui existe, avec la commande à reprendre : une liste d'idées, l'ajout
 *  passe toujours par la même porte. */
function Idees() {
  const [types, setTypes] = useState<ConnectorType[]>([]);
  useEffect(() => {
    core
      .listConnectorTypes()
      .then(setTypes)
      .catch((e) => console.warn("[Connecteurs] catalogue illisible :", e));
  }, []);
  const utiles = types.filter(
    (t) => t.type_id !== MCP_CUSTOM_TYPE && (t.category === "connector" || isMcpType(t)),
  );
  if (utiles.length === 0) return null;
  return (
    <RepliReglages titre="Idées de connecteurs" aide="Ce qui existe, et la commande à reprendre.">
      {utiles.map((t) => (
        <LigneReglage
          key={t.type_id}
          nom={<span data-no-translate>{t.display_name}</span>}
          aide={
            <>
              <span>{t.summary}</span>
              {t.install_hint && (
                <>
                  <br />
                  <code data-no-translate>{t.install_hint}</code>
                </>
              )}
            </>
          }
        >
          {!isMcpType(t) && <EtatPoint>Bientôt</EtatPoint>}
        </LigneReglage>
      ))}
    </RepliReglages>
  );
}

const MODES: OptionChoix<"json" | "form">[] = [
  { value: "json", label: "Coller du JSON" },
  { value: "form", label: "Formulaire" },
];

type AjoutProps = {
  onImportes: (r: ImportMcpResult) => void;
  onAjoute: () => void;
  onErreur: (message: string) => void;
  onFermer: () => void;
};

function AjoutConnecteur({ onImportes, onAjoute, onErreur, onFermer }: AjoutProps) {
  const [mode, setMode] = useState<"json" | "form">("json");
  return (
    <ModalShell label="Ajouter un connecteur" onClose={onFermer} style={{ maxWidth: 540 }}>
      <h3 className="lo-groupe-titre">Ajouter un connecteur</h3>
      <div className="lo-formulaire">
        <ChoixReglage label="Mode d'ajout" valeur={mode} options={MODES} onChange={setMode} />
      </div>
      {mode === "json" ? (
        <McpJsonImport onDone={onImportes} onCancel={onFermer} />
      ) : (
        <FormulaireConnecteur onAjoute={onAjoute} onErreur={onErreur} onFermer={onFermer} />
      )}
    </ModalShell>
  );
}

/** Les variables d'environnement écrites en JSON, ou la raison du refus. */
function lireVariables(texte: string): { env: Record<string, string> } | { erreur: string } {
  if (!texte.trim()) return { env: {} };
  let lu: unknown;
  try {
    lu = JSON.parse(texte);
  } catch (e) {
    return { erreur: `JSON invalide — attendu un objet, ex. { "API_KEY": "…" } (${messageDe(e)})` };
  }
  if (typeof lu !== "object" || lu === null || Array.isArray(lu)) {
    return { erreur: 'JSON invalide — attendu un objet, ex. { "API_KEY": "…" }' };
  }
  const env: Record<string, string> = {};
  for (const [cle, valeur] of Object.entries(lu)) {
    if (typeof valeur !== "string") {
      return { erreur: "JSON invalide — attendu un objet dont les valeurs sont des chaînes." };
    }
    env[cle] = valeur;
  }
  return { env };
}

function FormulaireConnecteur({
  onAjoute,
  onErreur,
  onFermer,
}: Pick<AjoutProps, "onAjoute" | "onErreur" | "onFermer">) {
  const [nom, setNom] = useState("");
  const [transport, setTransport] = useState<"stdio" | "http">("stdio");
  const [cible, setCible] = useState("");
  const [variables, setVariables] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const local = transport === "stdio";

  // Le nom devient un segment des noms d'outils que voit le modèle
  // (`mcp__<nom>__<outil>`) : la même règle que Rust, dite à la frappe.
  const propre = nom.trim();
  const nomInvalide = propre !== "" && !/^[A-Za-z0-9_-]+$/.test(propre);

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    const lues = lireVariables(variables);
    if ("erreur" in lues) {
      setErreur(lues.erreur);
      return;
    }
    setOccupe(true);
    setErreur(null);
    try {
      await core.addMcpServer({
        name: propre,
        transport,
        target: cible.trim(),
        env: lues.env,
        autoStart: true,
      });
      // Enregistré même s'il ne démarre pas : la liste dira pourquoi.
      await core.startMcpServer(propre).catch((err) => onErreur(messageDe(err)));
      onAjoute();
    } catch (err) {
      setErreur(messageDe(err));
      setOccupe(false);
    }
  }

  return (
    <form className="lo-formulaire" onSubmit={(e) => void enregistrer(e)}>
      <label>
        Nom
        <input
          className="locaryn-input"
          placeholder="graphify"
          value={nom}
          onChange={(e) => setNom(e.target.value)}
        />
      </label>
      <label>
        Type
        <select
          className="locaryn-select"
          value={transport}
          onChange={(e) => setTransport(e.target.value === "http" ? "http" : "stdio")}
        >
          <option value="stdio">Commande locale</option>
          <option value="http">Adresse HTTP</option>
        </select>
      </label>
      {nomInvalide && (
        <div className="locaryn-vp-error">
          Le nom ne peut contenir que des lettres, des chiffres, « - » et « _ ».
        </div>
      )}
      <label className="lo-large">
        {local ? "Commande à lancer" : "Adresse du serveur"}
        <input
          className="locaryn-input"
          placeholder={
            local
              ? "npx -y @modelcontextprotocol/server-filesystem D:/Documents"
              : "https://exemple.com/mcp"
          }
          value={cible}
          onChange={(e) => setCible(e.target.value)}
        />
      </label>
      <label className="lo-large">
        Variables d'environnement, en JSON : la place d'une clé d'API
        <textarea
          className="locaryn-input"
          rows={3}
          placeholder={'{ "API_KEY": "votre-clé" }'}
          value={variables}
          onChange={(e) => {
            setVariables(e.target.value);
            setErreur(null);
          }}
        />
      </label>
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      <div className="lo-large lo-fin">
        <button type="button" className="locaryn-btn-ghost" onClick={onFermer}>
          Annuler
        </button>
        <button
          type="submit"
          className="locaryn-btn-primary"
          disabled={occupe || !propre || nomInvalide || !cible.trim()}
        >
          {occupe ? "Démarrage…" : "Ajouter"}
        </button>
      </div>
    </form>
  );
}
