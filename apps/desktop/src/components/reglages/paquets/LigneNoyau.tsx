import type { CoreSkillEntry, CoreState, CoreStatus, InstalledExtension } from "../../../lib/core";
import { useI18n } from "../../../lib/i18n";
import { type ActionMenu, MenuActions } from "../MenuActions";
import { EtatPoint, LigneReglage } from "../Reglage";
import { descriptionPaquet } from "./paquet";

const ETATS: Record<CoreState, { label: string; ton: "actif" | "repos" | "alerte" | "erreur" }> = {
  stopped: { label: "Arrêté", ton: "repos" },
  starting: { label: "Démarrage…", ton: "alerte" },
  running: { label: "En marche", ton: "actif" },
  external: { label: "Démarré ailleurs", ton: "repos" },
  error: { label: "Erreur", ton: "erreur" },
};

type Props = {
  noyau: InstalledExtension;
  statut: CoreStatus | undefined;
  occupe: boolean;
  /** Ses skills, une fois la liste ouverte. */
  skills: CoreSkillEntry[] | null;
  /** Le skill en cours d'installation. */
  skillOccupe: string | null;
  onAction: (action: "start" | "stop") => void;
  onSkills: () => void;
  onInstallerSkill: (slug: string) => void;
  /** Les gestes communs à tout paquet : régler, autorisations, désinstaller. */
  communes: ActionMenu[];
};

/** Un noyau : un autre cerveau pour les conversations qui le choisissent. */
export function LigneNoyau(props: Props) {
  const { noyau, statut, occupe, skills } = props;
  const { lang, t } = useI18n();
  const etat = statut?.state ?? "stopped";
  const enMarche = etat === "running";
  const nom = noyau.display_name || noyau.name;
  return (
    <>
      <LigneReglage
        nom={
          <span data-no-translate title={`v${noyau.version} · ${noyau.core?.driver ?? ""}`}>
            {nom}
          </span>
        }
        aide={
          <>
            <span className="lo-une-ligne" title={noyau.core?.api_url}>
              {descriptionPaquet(noyau, lang, t("Pas de description fournie."))}
            </span>
            {statut?.error && <span className="lo-erreur">{statut.error}</span>}
            {etat === "external" && (
              <span>Démarrez-le vous-même : Locaryn s'y connectera ensuite.</span>
            )}
          </>
        }
      >
        <EtatPoint ton={ETATS[etat].ton}>{ETATS[etat].label}</EtatPoint>
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={occupe || etat === "external"}
          onClick={() => props.onAction(enMarche ? "stop" : "start")}
        >
          {enMarche ? "Arrêter" : "Démarrer"}
        </button>
        <MenuActions
          label={`Autres actions pour ${nom}`}
          actions={[
            {
              icon: "extensions",
              label: skills ? "Masquer ses skills" : "Voir ses skills",
              onClick: props.onSkills,
            },
            ...props.communes,
          ]}
        />
      </LigneReglage>
      {skills && <Skills {...props} skills={skills} />}
    </>
  );
}

function Skills(props: Props & { skills: CoreSkillEntry[] }) {
  const { noyau, skills, skillOccupe, onInstallerSkill } = props;
  const { lang } = useI18n();
  const commande = noyau.core?.skills_install;
  if (skills.length === 0) return <p className="lo-vide">Aucun skill connu pour ce noyau.</p>;
  return (
    <div className="lo-repli-corps">
      {skills.map((s) => (
        <LigneReglage
          key={s.slug}
          nom={<span data-no-translate>{s.name}</span>}
          aide={
            <span title={commande?.replace("{{slug}}", s.slug)}>
              {[descriptionPaquet(s, lang, ""), s.verified ? "" : "non vérifié"]
                .filter(Boolean)
                .join(" · ")}
            </span>
          }
        >
          <button
            type="button"
            className="locaryn-btn-ghost"
            disabled={skillOccupe === s.slug}
            onClick={() => onInstallerSkill(s.slug)}
          >
            {skillOccupe === s.slug ? "Installation…" : "Installer"}
          </button>
        </LigneReglage>
      ))}
    </div>
  );
}
