//! La ligne de commande : options, sous-commandes, et leur aide en français.

use clap::error::{ContextKind, ContextValue, ErrorKind};
use clap::{
    Arg, ArgAction, ArgMatches, Args, Command, CommandFactory, FromArgMatches, Parser, Subcommand,
};
use locaryn_shared_types::TrustLevel;

const PERMISSIONS: &str = "aperçu, prudent, confiance, autonome ou tout";

#[derive(Parser)]
#[command(
    name = "locaryn",
    version,
    about = "Locaryn dans le terminal. Sans commande, ouvre l'agent dans le dossier courant."
)]
pub struct Cli {
    #[command(flatten)]
    pub cible: Cible,
    #[command(flatten)]
    pub conversation: Conversation,
    #[command(subcommand)]
    pub cmd: Option<Cmd>,
}

/// Le service à joindre.
#[derive(Args)]
pub struct Cible {
    /// Adresse du service (par défaut, celui de ce poste)
    #[arg(
        long,
        env = "LOCARYN_SERVER_URL",
        hide_env = true,
        value_name = "ADRESSE"
    )]
    pub server: Option<String>,
    /// Jeton d'accès, pour un serveur distant
    #[arg(long, env = "LOCARYN_TOKEN", hide_env = true, value_name = "JETON")]
    pub token: Option<String>,
    /// Empreinte attendue du certificat d'un serveur https (`AB:CD:…`)
    #[arg(
        long,
        env = "LOCARYN_TLS_FINGERPRINT",
        hide_env = true,
        value_name = "EMPREINTE"
    )]
    pub fingerprint: Option<String>,
}

/// Comment converser.
#[derive(Args, Clone, Default)]
pub struct Conversation {
    /// Poser une demande, afficher la réponse, puis quitter
    #[arg(
        short = 'p',
        long = "demande",
        visible_alias = "print",
        value_name = "TEXTE"
    )]
    pub demande: Option<String>,
    /// Reprendre une conversation par son identifiant
    #[arg(
        short = 'r',
        long = "resume",
        visible_alias = "reprendre",
        value_name = "ID"
    )]
    pub reprendre: Option<String>,
    /// Reprendre la dernière conversation de ce dossier
    #[arg(short = 'c', long = "continuer", conflicts_with = "reprendre")]
    pub continuer: bool,
    /// Ce que le modèle peut faire sans demander : aperçu, prudent, confiance, autonome, tout
    #[arg(long, value_name = "NIVEAU", value_parser = lire_la_permission)]
    pub permission: Option<TrustLevel>,
    /// Accepter les outils sans demander, sauf une commande qui écrirait hors du projet
    #[arg(long = "yes", visible_alias = "oui")]
    pub accepter: bool,
    /// Texte simple, sans zone redessinée : pour une sortie redirigée
    #[arg(long, global = true, env = "LOCARYN_PLAIN", hide_env = true)]
    pub plain: bool,
}

impl Conversation {
    /// `locaryn --yes chat` : ce qui précède la commande vaut aussi pour elle.
    pub fn completer(self, avant: Conversation) -> Self {
        let reprise = match self.reprendre.is_some() || self.continuer {
            true => (self.reprendre, self.continuer),
            false => (avant.reprendre, avant.continuer),
        };
        Self {
            demande: self.demande.or(avant.demande),
            reprendre: reprise.0,
            continuer: reprise.1,
            permission: self.permission.or(avant.permission),
            accepter: self.accepter || avant.accepter,
            plain: self.plain || avant.plain,
        }
    }
}

#[derive(Subcommand)]
pub enum Cmd {
    /// Converser sans accès à vos fichiers
    Chat {
        #[command(flatten)]
        conversation: Conversation,
        /// Sans effet, comme avant : des scripts la passent encore.
        #[arg(long, hide = true, value_name = "NOM")]
        agent: Option<String>,
    },
    /// Dire où en est le service, et avec quel modèle
    Status,
    /// Gérer les projets
    Projects {
        #[command(subcommand)]
        action: ProjectsCmd,
    },
    /// Gérer les conversations du dossier courant
    Sessions {
        #[command(subcommand)]
        action: SessionsCmd,
    },
    /// Gérer les moteurs qui servent les modèles
    Provider {
        #[command(subcommand)]
        action: ProviderCmd,
    },
    /// Gérer les extensions
    Plugin {
        #[command(subcommand)]
        action: PluginCmd,
    },
    /// Gérer les serveurs MCP
    Mcp {
        #[command(subcommand)]
        action: McpCmd,
    },
    /// Gérer les noyaux alternatifs
    Cores {
        #[command(subcommand)]
        action: CoresCmd,
    },
    /// Joindre ce poste depuis l'extérieur, sans toucher au routeur
    Travel {
        #[command(subcommand)]
        action: Option<TravelCmd>,
    },
    /// Démarrer, arrêter et relire le service de ce poste
    Daemon {
        #[command(subcommand)]
        action: DaemonCmd,
    },
    /// Gérer les comptes (mode serveur)
    Users {
        #[command(subcommand)]
        action: UsersCmd,
    },
    /// Préparer la configuration à distribuer aux postes
    Provision {
        /// Adresse du serveur vue des postes : 192.168.1.10, 192.168.1.10:7474 ou une adresse complète
        #[arg(value_name = "ADRESSE")]
        url: String,
        /// Nom de l'organisation, affiché à la connexion
        #[arg(long, value_name = "NOM")]
        org: Option<String>,
        /// Note affichée sous le formulaire de connexion
        #[arg(long, value_name = "TEXTE")]
        note: Option<String>,
        /// Dossier où écrire le fichier (par défaut, le dossier courant)
        #[arg(long, value_name = "DOSSIER")]
        out: Option<String>,
    },
    /// Reprendre les réglages d'un autre outil (claude-code, cursor)
    Import {
        /// D'où ils viennent : claude-code ou cursor
        format: String,
        /// Le dossier à lire
        #[arg(value_name = "CHEMIN")]
        path: String,
        /// Dossier où écrire (par défaut ./.locaryn/imported)
        #[arg(long, value_name = "DOSSIER")]
        out: Option<String>,
    },
}

#[derive(Subcommand)]
pub enum ProjectsCmd {
    /// Lister les projets
    List,
    /// Ajouter un dossier
    Add {
        #[arg(value_name = "CHEMIN")]
        path: String,
        /// Permission de ses conversations : aperçu, prudent, confiance, autonome, tout
        #[arg(long, value_name = "NIVEAU", value_parser = lire_la_permission)]
        trust: Option<TrustLevel>,
    },
}

#[derive(Subcommand)]
pub enum SessionsCmd {
    /// Lister les conversations
    List,
    /// Changer ce que le modèle peut faire dans une conversation
    Trust {
        #[arg(value_name = "ID")]
        session: String,
        /// aperçu, prudent, confiance, autonome, tout, ou « projet » pour reprendre celle du projet
        #[arg(value_name = "NIVEAU")]
        level: String,
    },
    /// Créer une conversation
    New {
        /// La confier à un noyau alternatif (voir `locaryn cores list`)
        #[arg(long, value_name = "ID")]
        core: Option<String>,
    },
}

#[derive(Subcommand)]
pub enum CoresCmd {
    /// Lister les noyaux installés et leur état
    List,
    /// Démarrer un noyau et attendre qu'il réponde
    Start { id: String },
    /// Arrêter un noyau
    Stop { id: String },
}

#[derive(Subcommand)]
pub enum ProviderCmd {
    /// Lister les moteurs connus
    List,
    /// Choisir où tournent les modèles : auto, local ou distant
    Use {
        #[arg(value_name = "MODE")]
        target: String,
    },
    /// Vérifier que les moteurs répondent
    Health {
        /// Un seul moteur
        #[arg(value_name = "MOTEUR", default_value = "", hide_default_value = true)]
        id: String,
    },
    /// Démarrer un moteur
    Start {
        /// llama_cpp, lmstudio, vllm, open_ai_compat, airllm ou ext:<id>
        #[arg(value_name = "MOTEUR")]
        engine: String,
        /// Le modèle à charger
        #[arg(long, value_name = "NOM")]
        model: Option<String>,
    },
    /// Installer le moteur local (llama.cpp)
    Install,
}

#[derive(Subcommand)]
pub enum PluginCmd {
    /// Installer depuis un dossier, ou depuis le catalogue (propriétaire/dépôt)
    Install {
        #[arg(value_name = "SOURCE")]
        path: String,
        /// Portée : user, project ou global
        #[arg(
            long,
            default_value = "user",
            hide_default_value = true,
            value_name = "PORTÉE"
        )]
        scope: String,
    },
    /// Lister les extensions installées
    List,
    /// Activer une extension
    Enable { name: String },
    /// Désactiver une extension
    Disable { name: String },
    /// Retirer une extension
    Remove { name: String },
    /// Relire toutes les extensions
    Reload,
    /// Montrer ce qu'une extension demande, et ce qui lui est accordé
    Permissions { name: String },
    /// Accorder des permissions ; sans nom, toutes celles qu'elle demande
    Grant {
        name: String,
        /// Par exemple : mcp network files.read
        permissions: Vec<String>,
    },
}

#[derive(Subcommand)]
pub enum McpCmd {
    /// Lister les serveurs enregistrés
    List,
    /// Enregistrer un serveur
    Add {
        name: String,
        /// La commande à lancer entre guillemets, ou une adresse http(s)
        #[arg(value_name = "CIBLE")]
        target: String,
        /// Le démarrer en même temps que Locaryn
        #[arg(long)]
        auto: bool,
    },
    /// Oublier un serveur
    Remove { name: String },
    /// Le lancer une fois et lister ses outils, sans le garder
    #[command(visible_alias = "discover")]
    Test { name: String },
    /// Démarrer un serveur enregistré
    Start { name: String },
    /// L'arrêter
    Stop { name: String },
}

#[derive(Subcommand)]
pub enum TravelCmd {
    /// Ouvrir le tunnel et montrer le code à scanner
    On {
        /// cloudflare (sans compte), ngrok ou devtunnel
        #[arg(
            long,
            default_value = "cloudflare",
            hide_default_value = true,
            value_name = "SERVICE"
        )]
        via: String,
    },
    /// Fermer le tunnel
    Off,
    /// Montrer un nouveau code : ils expirent
    Qr,
    /// Montrer le code qui ramène un téléphone sur le réseau local
    Home,
}

#[derive(Subcommand)]
pub enum UsersCmd {
    /// Lister les comptes
    List,
    /// Créer un compte ; le mot de passe est lu au clavier
    Add {
        #[arg(value_name = "NOM")]
        username: String,
        /// Avec les droits d'administrateur
        #[arg(long)]
        admin: bool,
    },
    /// Émettre un certificat client (TLS mutuel)
    Cert {
        #[arg(value_name = "NOM")]
        username: String,
        /// Durée de validité, 365 jours par défaut
        #[arg(
            long,
            default_value = "365",
            hide_default_value = true,
            value_name = "JOURS"
        )]
        days: u32,
    },
    /// Désactiver un compte : ses jetons cessent aussitôt de fonctionner
    Disable {
        #[arg(value_name = "NOM")]
        username: String,
    },
    /// Réactiver un compte
    Enable {
        #[arg(value_name = "NOM")]
        username: String,
    },
}

#[derive(Subcommand)]
pub enum DaemonCmd {
    /// Démarrer le service en arrière-plan
    Start,
    /// Arrêter le service démarré par ce terminal
    Stop,
    /// Montrer ce que le service a écrit en dernier
    Logs {
        /// Nombre de lignes, 40 par défaut
        #[arg(
            long,
            default_value_t = 40,
            hide_default_value = true,
            value_name = "N"
        )]
        lines: usize,
    },
}

/// Une permission, par son nom français ou celui de l'interface de programmation.
pub fn lire_la_permission(s: &str) -> Result<TrustLevel, String> {
    Ok(match s.to_lowercase().as_str() {
        "aperçu" | "apercu" | "sandbox" => TrustLevel::Sandbox,
        "prudent" | "untrusted" => TrustLevel::Untrusted,
        "confiance" | "trusted" => TrustLevel::Trusted,
        "autonome" | "autonomous" => TrustLevel::Autonomous,
        "tout" | "unrestricted" => TrustLevel::Unrestricted,
        _ => {
            return Err(format!(
                "permission inconnue : {s} (attendu : {PERMISSIONS})"
            ))
        }
    })
}

/// Lire les arguments, ou afficher l'aide ou l'erreur et quitter.
pub fn lire() -> Cli {
    let lus = commande_en_francais().try_get_matches();
    let lus = lus.and_then(|m| match aide_demandee(&m) {
        Some(args) => commande_en_francais().try_get_matches_from(args),
        None => Ok(m),
    });
    let lus = lus.and_then(|m| Cli::from_arg_matches(&m));
    lus.unwrap_or_else(|e| match e.kind() {
        ErrorKind::DisplayHelp | ErrorKind::DisplayVersion => e.exit(),
        ErrorKind::DisplayHelpOnMissingArgumentOrSubcommand => e.exit(),
        _ => {
            eprintln!("{}", dire_l_erreur(&e));
            std::process::exit(2);
        }
    })
}

fn commande_en_francais() -> Command {
    franciser(Cli::command(), true)
}

/// `locaryn help mcp add` se relit `locaryn mcp add --help`.
fn aide_demandee(m: &ArgMatches) -> Option<Vec<String>> {
    let mut args = vec!["locaryn".to_string()];
    let mut etage = m.subcommand();
    while let Some((nom, m)) = etage {
        if nom == "help" {
            let suite = m.get_many::<String>("commande").unwrap_or_default();
            args.extend(suite.cloned());
            args.push("--help".into());
            return Some(args);
        }
        args.push(nom.to_string());
        etage = m.subcommand();
    }
    None
}

/// clap écrit ses titres en anglais : on pose les nôtres, à tous les étages.
fn franciser(c: Command, racine: bool) -> Command {
    let mut c = c
        .disable_help_flag(true)
        .disable_help_subcommand(true)
        .disable_version_flag(true)
        .arg(
            Arg::new("aide")
                .short('h')
                .long("help")
                .help("Afficher cette aide")
                .action(ArgAction::Help),
        );
    if racine {
        c = c.arg(
            Arg::new("version")
                .short('V')
                .long("version")
                .help("Afficher la version")
                .action(ArgAction::Version),
        );
    }
    if c.get_subcommands().next().is_some() {
        c = c.subcommand(
            Command::new("help")
                .about("Afficher l'aide d'une commande")
                .hide(!racine)
                .arg(Arg::new("commande").num_args(0..).value_name("COMMANDE")),
        );
    }
    let mut modele = String::from("{about}\n\nUtilisation : {usage}");
    if c.get_positionals().next().is_some() {
        modele.push_str("\n\nArguments\n{positionals}");
    }
    if c.get_subcommands().next().is_some() {
        modele.push_str("\n\nCommandes\n{subcommands}");
    }
    modele.push_str("\n\nOptions\n{options}");
    let noms: Vec<String> = c
        .get_subcommands()
        .map(|s| s.get_name().to_string())
        .collect();
    c = c.help_template(modele).subcommand_value_name("COMMANDE");
    for nom in noms {
        c = c.mut_subcommand(nom, |s| franciser(s, false));
    }
    c
}

/// Une erreur de saisie, en français, avec de quoi la corriger.
fn dire_l_erreur(e: &clap::Error) -> String {
    let lire = |genre| match e.get(genre) {
        Some(ContextValue::String(s)) => s.clone(),
        Some(ContextValue::Strings(l)) => l.join(", "),
        _ => String::new(),
    };
    let argument = lire(ContextKind::InvalidArg);
    let valeur = lire(ContextKind::InvalidValue);
    let mut dit = match e.kind() {
        ErrorKind::InvalidSubcommand => {
            format!(
                "Commande inconnue : {}",
                lire(ContextKind::InvalidSubcommand)
            )
        }
        ErrorKind::MissingSubcommand => "Il manque une commande.".to_string(),
        ErrorKind::UnknownArgument => format!("Option inconnue : {argument}"),
        ErrorKind::MissingRequiredArgument => format!("Il manque : {argument}"),
        ErrorKind::ArgumentConflict => {
            format!("{argument} ne va pas avec {}", lire(ContextKind::PriorArg))
        }
        ErrorKind::InvalidValue | ErrorKind::ValueValidation if valeur.is_empty() => {
            format!("Il manque la valeur de {argument}")
        }
        ErrorKind::InvalidValue | ErrorKind::ValueValidation => {
            let raison = std::error::Error::source(e).map(|s| format!(" ({s})"));
            format!(
                "Valeur refusée pour {argument} : {valeur}{}",
                raison.unwrap_or_default()
            )
        }
        _ => e.to_string(),
    };
    let proche = [ContextKind::SuggestedSubcommand, ContextKind::SuggestedArg]
        .into_iter()
        .map(lire)
        .find(|s| !s.is_empty());
    if let Some(p) = proche {
        dit.push_str(&format!("\nVouliez-vous dire : {p} ?"));
    }
    dit.push_str("\n`locaryn --help` montre ce qui est possible.");
    dit
}

#[cfg(test)]
mod tests {
    use super::*;

    fn erreur(args: &[&str]) -> String {
        let e = commande_en_francais()
            .try_get_matches_from(args)
            .expect_err("doit être refusé");
        dire_l_erreur(&e)
    }

    #[test]
    fn la_commande_est_coherente() {
        commande_en_francais().debug_assert();
    }

    #[test]
    fn l_aide_est_en_francais_a_tous_les_etages() {
        let mut c = commande_en_francais();
        c.build();
        let mut aides = vec![c.render_help().to_string()];
        for s in c.get_subcommands_mut() {
            aides.push(s.render_help().to_string());
        }
        for a in aides {
            for mot in ["Usage", "Commands", "Print", "Options:", "Arguments:"] {
                assert!(!a.contains(mot), "« {mot} » dans :\n{a}");
            }
        }
    }

    #[test]
    fn une_erreur_se_dit_en_francais() {
        let e = erreur(&["locaryn", "statu"]);
        assert!(
            e.starts_with("Commande inconnue : statu\nVouliez-vous dire : status ?"),
            "{e}"
        );
        assert!(erreur(&["locaryn", "projects", "add"]).starts_with("Il manque : <CHEMIN>"));
        let e = erreur(&["locaryn", "--permission", "x"]);
        assert!(e.contains("permission inconnue : x"), "{e}");
    }

    fn lire(args: &[&str]) -> Cli {
        let m = commande_en_francais()
            .try_get_matches_from(args)
            .expect("lisible");
        Cli::from_arg_matches(&m).expect("complet")
    }

    /// Les options de `chat`, une fois complétées par celles qui le précèdent.
    fn lire_chat(args: &[&str]) -> Conversation {
        let c = lire(args);
        match c.cmd {
            Some(Cmd::Chat { conversation, .. }) => conversation.completer(c.conversation),
            _ => panic!("chat attendu"),
        }
    }

    #[test]
    fn les_options_de_conversation_se_lisent_partout() {
        let c = lire(&["locaryn", "-p", "bonjour", "--permission", "autonome"]);
        assert_eq!(c.conversation.demande.as_deref(), Some("bonjour"));
        assert_eq!(c.conversation.permission, Some(TrustLevel::Autonomous));
        assert!(!c.conversation.accepter);
        let c = lire(&["locaryn", "--print", "bonjour", "--yes"]);
        assert_eq!(c.conversation.demande.as_deref(), Some("bonjour"));
        assert!(c.conversation.accepter);
        let c = lire(&["locaryn", "chat", "--resume", "abc"]);
        assert!(
            matches!(c.cmd, Some(Cmd::Chat { conversation: o, .. }) if o.reprendre.as_deref() == Some("abc"))
        );
    }

    #[test]
    fn les_options_avant_chat_valent_pour_lui() {
        assert!(lire_chat(&["locaryn", "--plain", "chat"]).plain);
        assert!(lire_chat(&["locaryn", "chat", "--plain"]).plain);
        let c = lire_chat(&["locaryn", "-p", "bonjour", "--yes", "--resume", "a", "chat"]);
        assert_eq!(c.demande.as_deref(), Some("bonjour"));
        assert_eq!(c.reprendre.as_deref(), Some("a"));
        assert!(c.accepter && !c.plain);
        // Ce qui suit la commande l'emporte.
        let c = lire_chat(&["locaryn", "-c", "-p", "un", "chat", "-r", "b", "-p", "deux"]);
        assert_eq!(c.demande.as_deref(), Some("deux"));
        assert_eq!(c.reprendre.as_deref(), Some("b"));
        assert!(!c.continuer);
    }

    #[test]
    fn les_formes_de_la_0_4_74_restent_acceptees() {
        assert!(matches!(
            lire(&["locaryn", "status", "--plain"]).cmd,
            Some(Cmd::Status)
        ));
        lire_chat(&["locaryn", "chat", "--agent", "x"]);
    }

    #[test]
    fn help_montre_l_aide_de_la_commande() {
        let aide = |args: &[&str]| {
            let m = commande_en_francais().try_get_matches_from(args);
            let args = aide_demandee(&m.expect("lisible")).expect("une aide");
            commande_en_francais()
                .try_get_matches_from(args)
                .expect_err("une aide ou une erreur")
        };
        for args in [
            &["locaryn", "help", "mcp", "add"][..],
            &["locaryn", "mcp", "help", "add"],
        ] {
            let e = aide(args);
            assert_eq!(e.kind(), ErrorKind::DisplayHelp);
            assert!(e.to_string().starts_with("Enregistrer un serveur"), "{e}");
        }
        assert_eq!(aide(&["locaryn", "help"]).kind(), ErrorKind::DisplayHelp);
        let e = dire_l_erreur(&aide(&["locaryn", "help", "statu"]));
        assert!(e.starts_with("Commande inconnue : statu"), "{e}");
        let m = commande_en_francais().try_get_matches_from(["locaryn", "status"]);
        assert_eq!(aide_demandee(&m.expect("lisible")), None);
    }
}
