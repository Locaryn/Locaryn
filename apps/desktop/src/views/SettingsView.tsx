import { Icon } from "@locaryn/ui-core";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { AboutSettings } from "../components/AboutSettings";
import { ApiKeysSettings } from "../components/ApiKeysSettings";
import { CautionSettings } from "../components/CautionSettings";
import { CoffreSettings } from "../components/CoffreSettings";
import { ConnectionSettings } from "../components/ConnectionSettings";
import { ConnectorsSettings } from "../components/ConnectorsSettings";
import { DecisionSettings } from "../components/DecisionSettings";
import { DefaultPermissionsSettings } from "../components/DefaultPermissionsSettings";
import { DeviceCompanionCard } from "../components/DeviceCompanionCard";
import { DevicesSecurity } from "../components/DevicesSecurity";
import { EngineSettings } from "../components/EngineSettings";
import { ExtensionsSettings } from "../components/ExtensionsSettings";
import { GitSettings } from "../components/GitSettings";
import { HuggingFaceSettings } from "../components/HuggingFaceSettings";
import { InterfaceModeSetting } from "../components/InterfaceModeSetting";
import { MemorySettings } from "../components/MemorySettings";
import { ModelPreferencesSettings } from "../components/ModelPreferencesSettings";
import { ModeleAutrePc } from "../components/ModeleAutrePc";
import { NotificationSettings } from "../components/NotificationSettings";
import { PairingCodes } from "../components/PairingCodes";
import { PerformancePanel } from "../components/PerformancePanel";
import { PhoneSimpleSettings } from "../components/PhoneSimpleSettings";
import {
  API_FOURNISSEUR_EVENT,
  OUVRIR_CLES_API_EVENT,
  ProviderApiSettings,
} from "../components/ProviderApiSettings";
import { SecretsSettings } from "../components/SecretsSettings";
import { ServerSettings } from "../components/ServerSettings";
import { StorageSettings } from "../components/StorageSettings";
import { WebPermissionsSettings } from "../components/WebPermissionsSettings";
import { DynamicPluginWidget } from "../components/extensions/DynamicPluginWidget";
import { RailReglages } from "../components/reglages/RailReglages";
import { VoletConversations } from "../components/reglages/VoletConversations";
import type { EntreeIndex } from "../components/reglages/indexReglages";
import {
  RUBRIQUES,
  type Rubrique,
  type RubriqueId,
  type RubriqueNative,
  SLOT_COMPTE,
  rubriquesDesExtensions,
} from "../components/reglages/rubriques";
import { useReglageCible } from "../components/reglages/useReglageCible";
import { useMachineAccount } from "../hooks/useMachineAccount";
import type { UseThemeReturn } from "../hooks/useTheme";
import { type InstalledExtension, type Project, type Session, core } from "../lib/core";
import { getPendingInstall, subscribeDeepLink } from "../lib/deepLink";
import { echecJournalise } from "../lib/messages";
import { useProfile } from "../lib/profile";
import { VUE_RECHOISIE } from "../lib/vues";
import { AccountView } from "./AccountView";
import { AppearancePane } from "./AppearancePane";
import { LanguagePane } from "./LanguagePane";
import { ProjectSettings } from "./ProjectSettings";

type Props = {
  theme: UseThemeReturn;
  projects: Project[];
  sessionsByProject: Record<string, Session[]>;
  standaloneSessions: Session[];
  /** Capacités des extensions actives ; Remote déverrouille le tunnel. */
  activeCapabilities?: string[];
  /** `account` : l'ancien nom de « Vous », que la navigation emploie encore. */
  initialSection?: RubriqueNative | "account";
  onOpenSession?: (session: Session) => void;
  onProjectArchived?: (p: Project) => void;
  /** Jump to the model marketplace (models are managed there, not here). */
  onOpenMarketplace?: () => void;
  /** Ouvre un écran de l'application (catalogues rangés ici en interface simplifiée). */
  onNavigate?: (view: string) => void;
};

const AUCUNE: readonly string[] = [];

function rubriqueDe(section: Props["initialSection"]): RubriqueNative {
  return section === undefined || section === "account" ? "profile" : section;
}

/** Les extensions installées, relues quand l'une d'elles change. */
function useExtensionsInstallees(): InstalledExtension[] {
  const [extensions, setExtensions] = useState<InstalledExtension[]>([]);
  useEffect(() => {
    let annule = false;
    const lire = () => {
      core
        .listExtensions()
        .then((liste) => {
          if (!annule) setExtensions(liste);
        })
        .catch((e) => {
          console.warn("[Réglages] extensions illisibles :", e);
          if (!annule) setExtensions([]);
        });
    };
    lire();
    window.addEventListener("locaryn:extensions-changed", lire);
    return () => {
      annule = true;
      window.removeEventListener("locaryn:extensions-changed", lire);
    };
  }, []);
  return extensions;
}

/** L'API fournisseur allumée fait apparaître la rubrique des clés. */
function useApiAllumee(): boolean {
  const [allumee, setAllumee] = useState(false);
  useEffect(() => {
    let annule = false;
    const lire = () => {
      core
        .providerApiStatus()
        .then((e) => {
          if (!annule) setAllumee(e.enabled);
        })
        .catch(echecJournalise("SettingsView : providerApiStatus"));
    };
    lire();
    window.addEventListener(API_FOURNISSEUR_EVENT, lire);
    return () => {
      annule = true;
      window.removeEventListener(API_FOURNISSEUR_EVENT, lire);
    };
  }, []);
  return allumee;
}

/** La rubrique ouverte, et ce qui l'ouvre depuis le reste de l'application. */
function useRubriqueOuverte(initialSection: Props["initialSection"]) {
  const [rubrique, setRubrique] = useState<RubriqueId>(rubriqueDe(initialSection));
  // Fenêtre étroite : la liste et le volet se relaient. Au large, cet état ne
  // change rien, d'où le pilotage par un attribut laissé au CSS.
  const [voletOuvert, setVoletOuvert] = useState(false);

  useEffect(() => {
    if (initialSection) setRubrique(rubriqueDe(initialSection));
  }, [initialSection]);

  useEffect(() => {
    const ouvrirCles = () => {
      setRubrique("api-keys");
      setVoletOuvert(true);
    };
    const installer = () => {
      if (!getPendingInstall()) return;
      setRubrique("extensions");
      setVoletOuvert(true);
    };
    const surRechoix = (e: Event) => {
      if ((e as CustomEvent<string>).detail === "settings") setVoletOuvert(false);
    };
    installer();
    const quitterLien = subscribeDeepLink(installer);
    window.addEventListener(OUVRIR_CLES_API_EVENT, ouvrirCles);
    window.addEventListener(VUE_RECHOISIE, surRechoix);
    return () => {
      quitterLien();
      window.removeEventListener(OUVRIR_CLES_API_EVENT, ouvrirCles);
      window.removeEventListener(VUE_RECHOISIE, surRechoix);
    };
  }, []);

  const ouvrir = (id: RubriqueId) => {
    setRubrique(id);
    setVoletOuvert(true);
  };
  return { rubrique, setRubrique, voletOuvert, setVoletOuvert, ouvrir };
}

export function SettingsView(props: Props) {
  const simple = useProfile().mode === "simple";
  const compte = useMachineAccount();
  const extensions = useExtensionsInstallees();
  const apiAllumee = useApiAllumee();
  const { rubrique, setRubrique, voletOuvert, setVoletOuvert, ouvrir } = useRubriqueOuverte(
    props.initialSection,
  );
  const [cible, setCible] = useState<{ nom: string; fois: number } | null>(null);
  useReglageCible(cible);

  // Une rubrique sans objet ici : ni affichée, ni trouvée par la recherche.
  const absentes = useMemo(() => {
    const s = new Set<RubriqueNative>();
    if (!compte) s.add("devices");
    if (!apiAllumee) s.add("api-keys");
    return s;
  }, [compte, apiAllumee]);
  const apportees = useMemo(() => rubriquesDesExtensions(extensions), [extensions]);
  const natives = RUBRIQUES.filter((r) => !absentes.has(r.id));
  const principales: Rubrique[] = natives.filter((r) => !simple || r.simple);
  principales.splice(-1, 0, ...apportees);
  const autres = natives.filter((r) => !r.simple);
  const courante = [...natives, ...apportees].find((r) => r.id === rubrique);

  // La rubrique d'une extension retirée, d'un compte délié ou d'une API
  // éteinte disparaît : on revient à soi plutôt que de montrer un volet vide.
  const perdue = courante === undefined && rubrique !== "api-keys";
  useEffect(() => {
    if (perdue) setRubrique("profile");
  }, [perdue, setRubrique]);

  function ouvrirReglage(e: EntreeIndex) {
    ouvrir(e.rubrique);
    setCible((avant) => ({ nom: e.nom, fois: (avant?.fois ?? 0) + 1 }));
  }

  return (
    <section className="lo-reglages" data-volet={voletOuvert ? "ouvert" : "ferme"}>
      <RailReglages
        courante={rubrique}
        principales={principales}
        autres={autres}
        absentes={absentes}
        capacites={props.activeCapabilities ?? AUCUNE}
        onRubrique={ouvrir}
        onReglage={ouvrirReglage}
        onNavigate={props.onNavigate}
      />
      <div className="lo-volet" key={rubrique}>
        <div className="lo-volet-contenu">
          <button type="button" className="lo-volet-retour" onClick={() => setVoletOuvert(false)}>
            <Icon name="back" size={16} /> Réglages
          </button>
          <h2 className="lo-volet-titre">{courante?.label ?? "Clés d'API"}</h2>
          <Volet rubrique={rubrique} courante={courante} ouvrir={ouvrir} {...props} />
        </div>
      </div>
    </section>
  );
}

type VoletProps = Props & {
  rubrique: RubriqueId;
  courante?: Rubrique;
  ouvrir: (id: RubriqueId) => void;
};

/** Le contenu d'une rubrique : chacune assemble les volets qui la composent. */
function Volet({ rubrique, courante, ouvrir, ...props }: VoletProps): ReactNode {
  const compte = useMachineAccount();
  if (courante?.contribution) {
    return (
      <DynamicPluginWidget
        contribution={courante.contribution}
        context={{ surface: SLOT_COMPTE }}
      />
    );
  }
  if (courante?.enAttente) return <DeviceCompanionCard extension={courante.enAttente} />;
  switch (rubrique) {
    case "profile":
      return <AccountView onServeurDistant={() => ouvrir("server")} />;
    case "devices":
      return compte && <DevicesSecurity account={compte} />;
    case "appearance":
      return (
        <>
          <InterfaceModeSetting />
          <AppearancePane theme={props.theme} />
          <LanguagePane />
        </>
      );
    case "models":
      return <ModelPreferencesSettings activeCapabilities={props.activeCapabilities} />;
    case "permissions":
      return (
        <>
          <DefaultPermissionsSettings />
          <WebPermissionsSettings />
        </>
      );
    case "notifications":
      return <NotificationSettings />;
    case "memory":
      return <MemorySettings />;
    case "conversations":
      return (
        <VoletConversations
          projects={props.projects}
          sessionsByProject={props.sessionsByProject}
          standaloneSessions={props.standaloneSessions}
          onOpenSession={props.onOpenSession}
        />
      );
    default:
      return <VoletTechnique rubrique={rubrique} {...props} />;
  }
}

/** Ce qui touche à la machine, au moteur et aux échanges avec l'extérieur. */
function VoletTechnique({ rubrique, ...props }: Props & { rubrique: RubriqueId }): ReactNode {
  switch (rubrique) {
    case "phone":
      return <PhoneSimpleSettings />;
    case "storage":
      return <StorageSettings onOpenMarketplace={props.onOpenMarketplace} />;
    case "engine":
      return (
        <>
          <EngineSettings activeCapabilities={props.activeCapabilities} />
          <HuggingFaceSettings />
        </>
      );
    case "performance":
      return (
        <>
          <PerformancePanel />
          <CautionSettings />
          <DecisionSettings />
        </>
      );
    case "projects":
      return (
        <>
          <ProjectSettings projects={props.projects} onArchived={props.onProjectArchived} />
          <GitSettings />
        </>
      );
    case "extensions":
      return <ExtensionsSettings />;
    case "connectors":
      return <ConnectorsSettings />;
    case "secrets":
      return (
        <>
          <SecretsSettings />
          <CoffreSettings />
        </>
      );
    case "server":
      return (
        <>
          <ServerSettings />
          <PairingCodes />
          <ProviderApiSettings />
          <ModeleAutrePc />
          <ConnectionSettings />
        </>
      );
    case "api-keys":
      return <ApiKeysSettings />;
    default:
      return <AboutSettings />;
  }
}
