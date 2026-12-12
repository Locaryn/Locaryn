//! Locaryn CLI — a thin client over the local daemon (or the remote server).
//!
//! Usage:
//!   locaryn                      — the agent, in the current directory
//!   locaryn chat                 — plain conversation, no file access
//!   locaryn status
//!   locaryn projects add <path>
//!   locaryn plugin install <path>
//!   locaryn import claude-code <path>

use clap::{Parser, Subcommand};
use locaryn_sdk::LocarynClient;
use std::io::BufRead;

mod ecran;
mod user_path;

#[derive(Parser)]
#[command(
    name = "locaryn",
    version,
    about = "Locaryn — agentic coding platform CLI"
)]
struct Cli {
    /// Daemon / server base URL. Defaults to the local daemon.
    #[arg(long, env = "LOCARYN_SERVER_URL")]
    server: Option<String>,
    /// Bearer token (remote server only).
    #[arg(long, env = "LOCARYN_TOKEN")]
    token: Option<String>,
    /// Certificate fingerprint to expect from an https server (`AB:CD:…`).
    /// Defaults to the deployment file, or to this machine's own certificate
    /// when the server is local.
    #[arg(long, env = "LOCARYN_TLS_FINGERPRINT")]
    fingerprint: Option<String>,
    /// Interface texte simple, sans cadre ni zone redessinée — pour un
    /// terminal qui ne l'affiche pas bien, ou une sortie redirigée.
    #[arg(long, global = true, env = "LOCARYN_PLAIN")]
    plain: bool,
    /// Run one request non-interactively in the current directory, print the
    /// answer, and exit (`locaryn -p "fix the failing test"`).
    #[arg(short = 'p', long = "print", value_name = "PROMPT")]
    print: Option<String>,
    /// Approve every tool call without asking (for scripts and benchmarks).
    /// A command that writes outside the project is still refused.
    #[arg(long)]
    yes: bool,
    /// Without a subcommand, Locaryn opens its agent in the current directory.
    #[command(subcommand)]
    cmd: Option<Cmd>,
}

#[derive(Subcommand)]
enum Cmd {
    /// Show status: mode, provider, daemon, projects.
    Status,
    /// Manage projects.
    Projects {
        #[command(subcommand)]
        action: ProjectsCmd,
    },
    /// Manage sessions.
    Sessions {
        #[command(subcommand)]
        action: SessionsCmd,
    },
    /// Manage alternate cores (OpenClaw, Hermes Agent…).
    Cores {
        #[command(subcommand)]
        action: CoresCmd,
    },
    /// Plain conversation, with no access to your files.
    Chat {
        /// Resume an existing session.
        #[arg(long)]
        resume: Option<String>,
        /// Use a specific agent profile.
        #[arg(long)]
        agent: Option<String>,
    },
    /// Manage providers.
    Provider {
        #[command(subcommand)]
        action: ProviderCmd,
    },
    /// Manage plugins / extensions.
    Plugin {
        #[command(subcommand)]
        action: PluginCmd,
    },
    /// Manage MCP servers.
    Mcp {
        #[command(subcommand)]
        action: McpCmd,
    },
    /// Reach this machine from elsewhere, without touching the router.
    Travel {
        #[command(subcommand)]
        action: Option<TravelCmd>,
    },
    /// Import a foreign bundle (claude-code, cursor, continue, cline).
    Import {
        /// Source format.
        format: String,
        /// Source path.
        path: String,
        /// Output directory (defaults to ./.locaryn/).
        #[arg(long)]
        out: Option<String>,
    },
    /// Produce a ready-to-distribute client configuration.
    Provision {
        /// Server address as employees will reach it: 192.168.1.10,
        /// 192.168.1.10:7474 or a full URL.
        url: String,
        /// Organisation name, shown on the sign-in screen.
        #[arg(long)]
        org: Option<String>,
        /// Note displayed under the sign-in form.
        #[arg(long)]
        note: Option<String>,
        /// Where to write the file. Defaults to the current directory.
        #[arg(long)]
        out: Option<String>,
    },
    /// Manage accounts (shared-server mode).
    Users {
        #[command(subcommand)]
        action: UsersCmd,
    },
    /// Manage the local daemon.
    Daemon {
        #[command(subcommand)]
        action: DaemonCmd,
    },
}

#[derive(Subcommand)]
enum ProjectsCmd {
    List,
    Add {
        path: String,
        #[arg(long, default_value = "untrusted")]
        trust: String,
    },
}

#[derive(Subcommand)]
enum SessionsCmd {
    List,
    /// Change what the model may do in one conversation.
    Trust {
        session: String,
        /// trusted | untrusted | sandbox | inherit (back to the project's).
        level: String,
    },
    New {
        /// Confier la conversation à un noyau alternatif (id d'extension,
        /// tel que `locaryn cores list` l'affiche).
        #[arg(long)]
        core: Option<String>,
    },
}

#[derive(Subcommand)]
enum CoresCmd {
    /// List installed cores and their state.
    List,
    /// Start a core: launch its process and wait for its health check.
    Start { id: String },
    /// Stop a running core.
    Stop { id: String },
}

#[derive(Subcommand)]
enum ProviderCmd {
    List,
    Use {
        target: String,
    },
    Health {
        #[arg(default_value = "")]
        id: String,
    },
    Start {
        engine: String,
        #[arg(long)]
        model: Option<String>,
    },
    /// Install the local inference engine (llama-server), pinned build.
    Install,
}

#[derive(Subcommand)]
enum PluginCmd {
    Install {
        path: String,
        #[arg(long, default_value = "user")]
        scope: String,
    },
    List,
    Enable {
        name: String,
    },
    Disable {
        name: String,
    },
    Remove {
        name: String,
    },
    Reload,
    /// Show what an extension asks for, and what has been granted.
    Permissions {
        name: String,
    },
    /// Grant permissions to an extension. With none named, grants everything
    /// it requests. Without this, a server with no desktop app has no way to
    /// let an extension's MCP server start.
    Grant {
        name: String,
        /// e.g. `mcp network files.read` — see `plugin permissions`.
        permissions: Vec<String>,
    },
}

#[derive(Subcommand)]
enum McpCmd {
    /// List the registered servers.
    List,
    /// Register a server. `target` is the command to run, or an http(s) URL.
    Add {
        name: String,
        target: String,
        /// Start it whenever Locaryn starts.
        #[arg(long)]
        auto: bool,
    },
    /// Unregister a server.
    Remove { name: String },
    /// Run a server once and print the tools it announces, without keeping
    /// it. This is how you check a command before relying on it.
    Test { name: String },
    /// Start a registered server in the running daemon.
    Start { name: String },
    /// Stop it.
    Stop { name: String },
    /// Alias of `test`, kept because the protocol calls it discovery.
    Discover { name: String },
}

#[derive(Subcommand)]
enum TravelCmd {
    /// Open the tunnel and show the code to scan.
    On {
        /// cloudflare (aucun compte), ngrok, ou devtunnel.
        #[arg(long, default_value = "cloudflare")]
        via: String,
    },
    /// Close it.
    Off,
    /// Show the code again — they expire.
    Qr,
    /// Show the code that puts a phone back on the local network.
    Home,
}

#[derive(Subcommand)]
enum UsersCmd {
    /// List accounts.
    List,
    /// Create an account. The password is read from standard input.
    Add {
        username: String,
        /// Grant administrator rights.
        #[arg(long)]
        admin: bool,
    },
    /// Issue a client certificate for mutual TLS. Prints where it was saved.
    Cert {
        username: String,
        /// Validity in days.
        #[arg(long, default_value = "365")]
        days: u32,
    },
    /// Disable an account: its tokens stop working at once.
    Disable { username: String },
    /// Re-enable a disabled account.
    Enable { username: String },
}

#[derive(Subcommand)]
enum DaemonCmd {
    /// Start the local service in the background.
    Start,
    /// Stop the service this machine started.
    Stop,
    /// Show what the service last wrote.
    Logs {
        /// How many lines to show.
        #[arg(long, default_value_t = 40)]
        lines: usize,
    },
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    // Le serveur range ces connexions sous « terminal ».
    locaryn_sdk::secure_client::set_client_name("Cli");
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("warn")),
        )
        .with_target(false)
        .init();

    // Appelé par l'installeur Windows, avant tout le reste (pas de daemon).
    if let Some(code) = user_path::depuis_les_arguments() {
        std::process::exit(code);
    }

    let cli = Cli::parse();
    let plain = cli.plain;

    let cfg = locaryn_config::load(None)?;
    // La cible est ce poste quand rien d'autre n'est désigné : le service
    // local peut alors être démarré à la volée.
    let cible_locale = cli.server.is_none() && LocarynClient::stored_session().is_none();
    let (base_url, token) = if let Some(server) = cli.server {
        (server, cli.token)
    } else if let Some(stored) = LocarynClient::stored_session() {
        (stored.server_url, cli.token.or(Some(stored.token)))
    } else {
        (cfg.connection.local_url.clone(), cli.token)
    };
    // Le service de ce poste est en mode serveur (l'application de bureau
    // l'expose au réseau) : il demande un compte à chaque requête. Le jeton
    // du poste, écrit dans son dossier de données, en tient lieu ici.
    let token = token.or_else(|| cible_locale.then(|| jeton_du_poste(&cfg)).flatten());
    let client = build_client(&base_url, token, cli.fingerprint)?;

    // Most commands talk to the daemon, so an unreachable one is the single
    // most likely first-run failure. A raw reqwest chain tells the user nothing
    // they can act on; name the cause and the fix instead.
    //
    // The exceptions work on files rather than on a running service, and
    // refusing them would be gratuitous — `mcp add` and `mcp test` in
    // particular are what someone runs *before* starting anything.
    let needs_daemon = !matches!(
        cli.cmd,
        Some(Cmd::Daemon { .. }) | Some(Cmd::Users { .. }) | Some(Cmd::Provision { .. })
    ) && !matches!(
        cli.cmd,
        Some(Cmd::Mcp {
            action: McpCmd::List
                | McpCmd::Add { .. }
                | McpCmd::Remove { .. }
                | McpCmd::Test { .. }
                | McpCmd::Discover { .. }
        })
    );
    // `locaryn` tapé dans un terminal doit ouvrir l'agent, pas expliquer
    // comment démarrer un service : sur ce poste, on le démarre.
    // Le port répond, mais pas en HTTP : c'est le mode serveur de
    // l'application, en HTTPS sur le même port. On lui parle en HTTPS (certificat
    // de cette machine) au lieu de lancer un second service — Windows le
    // laissait écouter sur 127.0.0.1 à côté de celui sur 0.0.0.0, et les deux
    // se partageaient les requêtes.
    let mut client = client;
    let mut base_url = base_url;
    if cible_locale && client.health().await.is_err() && port_local_occupe(&base_url) {
        let https = base_url.replacen("http://", "https://", 1);
        if let Ok(c) = build_client(&https, client.token().map(str::to_string), None) {
            if c.health().await.is_ok() {
                client = c;
                base_url = https;
            }
        }
    }
    if needs_daemon
        && cible_locale
        && client.health().await.is_err()
        && !port_local_occupe(&base_url)
        && daemon_binary().is_some()
    {
        eprintln!("Démarrage du service Locaryn local…");
        if let Err(e) = daemon_start(&client, &base_url).await {
            eprintln!("{e}");
        }
    }
    if needs_daemon && client.health().await.is_err() {
        anyhow::bail!(
            "Aucun service Locaryn n'écoute sur {base_url}.\n\
             Démarrez-le avec `locaryn daemon start`, ou lancez l'application Locaryn \
             (son mode serveur expose la même interface).\n\
             Pour viser une autre machine : `locaryn --server http://IP:7474 …`"
        );
    }

    if let Some(prompt) = cli.print {
        // `locaryn -p "…"` : une demande, sa réponse sur la sortie standard.
        let session_id = resolve_session(&client, None, true).await?;
        let reglage = Tour {
            show_reasoning: false,
            auto_yes: cli.yes,
            silencieux: true,
        };
        let reponse = run_turn(&client, &session_id, &prompt, &reglage).await?;
        println!("{}", reponse.trim());
        return Ok(());
    }

    let Some(cmd) = cli.cmd else {
        // Bare `locaryn`: the agent, working in the current directory.
        return converse(&client, None, None, true, plain, cli.yes).await;
    };

    match cmd {
        Cmd::Status => print_status(&client).await,
        Cmd::Projects { action } => match action {
            ProjectsCmd::List => {
                let ps = client.list_projects().await?;
                println!("{:<36} {:<24} {:<10}", "ID", "NAME", "TRUST");
                for p in ps {
                    println!(
                        "{:<36} {:<24} {:<10}",
                        p.id,
                        p.name,
                        format!("{:?}", p.trust_level).to_lowercase()
                    );
                }
                Ok(())
            }
            ProjectsCmd::Add { path, trust } => {
                let t = parse_trust(&trust)?;
                // Le chemin est résolu ici, pas envoyé tel quel : un « . »
                // désignerait le dossier courant du *service*, pas celui de la
                // personne. C'est aussi ce qui donne un vrai nom de dossier —
                // `Path::new(".").file_name()` ne renvoie rien, et le projet
                // s'appelait « project ».
                let resolved = std::fs::canonicalize(&path)
                    .map_err(|e| anyhow::anyhow!("chemin introuvable : {path} ({e})"))?;
                let display = resolved
                    .to_string_lossy()
                    .trim_start_matches(r"\\?\")
                    .replace('\\', "/");
                let name = resolved
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("projet")
                    .to_string();
                let p = client.create_project(&display, &name, t).await?;
                println!("projet ajouté : {} ({})", p.name, p.id);
                Ok(())
            }
        },
        // Les sessions appartiennent à un projet ; sans `--project`, c'est
        // celui du dossier courant, comme pour le reste de la CLI. Ces deux
        // commandes se contentaient d'annoncer qu'elles restaient à écrire.
        Cmd::Sessions { action } => {
            let project = project_for_cwd(&client).await?;
            match action {
                SessionsCmd::Trust { session, level } => {
                    let trust = match level.to_lowercase().as_str() {
                        "inherit" => None,
                        other => Some(parse_trust(other)?),
                    };
                    let out = client.set_session_trust(&session, trust).await?;
                    println!("permissions effectives : {}", out["effective"]);
                    Ok(())
                }
                SessionsCmd::List => {
                    let sessions = client.list_sessions(&project.id.to_string()).await?;
                    if sessions.is_empty() {
                        println!("Aucune session dans {}.", project.name);
                        return Ok(());
                    }
                    println!("{:<38} {:<20} TITRE", "ID", "CRÉÉE LE");
                    for s in sessions {
                        println!(
                            "{:<38} {:<20} {}",
                            s.id,
                            s.created_at.format("%d/%m/%Y %H:%M"),
                            s.title.as_deref().unwrap_or("—")
                        );
                    }
                    Ok(())
                }
                SessionsCmd::New { core } => {
                    let s = client
                        .create_session_with_core(&project.id.to_string(), core.as_deref())
                        .await?;
                    match &core {
                        Some(c) => println!(
                            "session créée dans {} (noyau {}) : {}",
                            project.name, c, s.id
                        ),
                        None => println!("session créée dans {} : {}", project.name, s.id),
                    }
                    Ok(())
                }
            }
        }
        Cmd::Cores { action } => cores_cmd(action, &client).await,
        Cmd::Chat { resume, agent } => {
            converse(&client, resume, agent, false, plain, cli.yes).await
        }
        Cmd::Provider { action } => match action {
            ProviderCmd::List => {
                let ps = client.list_providers().await?;
                for p in ps {
                    println!(
                        "{:?} {:?} {} active={}",
                        p.kind, p.engine, p.endpoint, p.is_active
                    );
                }
                Ok(())
            }
            ProviderCmd::Use { target } => {
                let mode = match target.as_str() {
                    "auto" => locaryn_shared_types::ConnectionMode::Auto,
                    "local" => locaryn_shared_types::ConnectionMode::Local,
                    "remote" => locaryn_shared_types::ConnectionMode::Remote,
                    _ => anyhow::bail!("invalid mode: {target} (use auto|local|remote)"),
                };
                let p = client.switch_provider(mode).await?;
                println!("switched to {:?} {:?}", p.kind, p.engine);
                Ok(())
            }
            ProviderCmd::Health { id } => {
                let status = client.supervisor_status().await?;
                let rows = status.as_array().cloned().unwrap_or_default();
                let rows: Vec<_> = rows
                    .into_iter()
                    .filter(|r| {
                        id.is_empty() || r["engine"].as_str().unwrap_or("").contains(id.as_str())
                    })
                    .collect();
                if rows.is_empty() {
                    println!("Aucun moteur ne correspond à « {id} ».");
                    return Ok(());
                }
                println!(
                    "{:<14} {:<28} {:<8} PROCESSUS",
                    "MOTEUR", "ADRESSE", "SANTÉ"
                );
                for r in rows {
                    println!(
                        "{:<14} {:<28} {:<8} {}",
                        r["engine"].as_str().unwrap_or("?"),
                        r["endpoint"].as_str().unwrap_or("?"),
                        if r["healthy"] == true { "ok" } else { "muet" },
                        if r["child_alive"] == true {
                            "lancé par Locaryn"
                        } else {
                            "non lancé ici"
                        }
                    );
                }
                Ok(())
            }
            ProviderCmd::Install => {
                println!("Téléchargement du moteur local (llama.cpp, build épinglée)…");
                let path = locaryn_provider_supervisor::runtime_install::install_llama_runtime(
                    Some(&|done, total| {
                        if total > 0 && done % (8 * 1024 * 1024) < 65536 {
                            let pct = done as f64 / total as f64 * 100.0;
                            println!("  {pct:.0} % ({} Mo)", done / 1_048_576);
                        }
                    }),
                )
                .await?;
                println!("Moteur installé : {}", path.display());
                println!("Il démarrera tout seul à la prochaine conversation.");
                Ok(())
            }
            ProviderCmd::Start { engine, model } => {
                let e = parse_engine(&engine)?;
                let out = client.start_local(e, model.as_deref()).await?;
                println!(
                    "{} démarré sur {}",
                    out["engine"].as_str().unwrap_or("moteur"),
                    out["endpoint"].as_str().unwrap_or("?")
                );
                Ok(())
            }
        },
        // Ces commandes passent par le service, comme l'application : c'est lui
        // qui tient le registre. Elles imprimaient auparavant « enabled x »
        // sans rien appeler — un succès annoncé qui n'avait jamais eu lieu.
        Cmd::Plugin { action } => match action {
            PluginCmd::Install { path, scope } => {
                // Chemin résolu pour la même raison que `projects add` : le
                // service ne partage pas le dossier courant de la CLI.
                let source = match std::fs::canonicalize(&path) {
                    Ok(p) => p
                        .to_string_lossy()
                        .trim_start_matches(r"\\?\")
                        .replace('\\', "/"),
                    // Pas un chemin local : c'est un `owner/repo` du catalogue.
                    Err(_) => path.clone(),
                };
                let ext = client.install_extension(&source, &scope).await?;
                let name = ext["name"].as_str().unwrap_or("extension");
                let version = ext["version"].as_str().unwrap_or("?");
                println!("installée : {name} v{version}");
                let caps = ext["capabilities"]
                    .as_array()
                    .map(|a| {
                        a.iter()
                            .filter_map(|c| c.as_str())
                            .collect::<Vec<_>>()
                            .join(", ")
                    })
                    .unwrap_or_default();
                if !caps.is_empty() {
                    println!("apporte : {caps}");
                }
                let pending = ext["permissions"]
                    .as_array()
                    .map(|a| a.iter().filter(|p| p["granted"] != true).count())
                    .unwrap_or(0);
                if pending > 0 {
                    println!("{pending} permission(s) en attente d'accord — activez-la depuis l'application.");
                }
                Ok(())
            }
            PluginCmd::List => {
                let exts = client.list_extensions().await?;
                if exts.is_empty() {
                    println!("Aucune extension installée.");
                    return Ok(());
                }
                println!("{:<24} {:<10} {:<9} APPORTE", "NOM", "VERSION", "ÉTAT");
                for e in exts {
                    println!(
                        "{:<24} {:<10} {:<9} {}",
                        e.name,
                        e.version,
                        if e.enabled { "active" } else { "inactive" },
                        e.capabilities.join(", ")
                    );
                }
                Ok(())
            }
            PluginCmd::Enable { name } => {
                client.set_extension_enabled(&name, true).await?;
                println!("{name} : activée");
                Ok(())
            }
            PluginCmd::Disable { name } => {
                client.set_extension_enabled(&name, false).await?;
                println!("{name} : désactivée");
                Ok(())
            }
            PluginCmd::Remove { name } => {
                client.remove_extension(&name).await?;
                println!("{name} : retirée");
                Ok(())
            }
            PluginCmd::Permissions { name } => {
                let v = client.get_extension_permissions(&name).await?;
                let (requested, granted) = permission_lists(&v);
                if requested.is_empty() {
                    println!("{name} ne demande aucune permission.");
                }
                for (perm, reason) in requested {
                    let mark = if granted.contains(&perm) {
                        "accordée"
                    } else {
                        "en attente"
                    };
                    println!("{perm:<12} {mark:<11} {reason}");
                }
                Ok(())
            }
            PluginCmd::Grant { name, permissions } => {
                let wanted = if permissions.is_empty() {
                    let v = client.get_extension_permissions(&name).await?;
                    permission_lists(&v).0.into_iter().map(|(p, _)| p).collect()
                } else {
                    permissions
                };
                for perm in &wanted {
                    client.set_extension_permission(&name, perm, true).await?;
                    println!("{name} : {perm} accordée");
                }
                if wanted.is_empty() {
                    println!("{name} : rien à accorder.");
                }
                Ok(())
            }
            PluginCmd::Reload => {
                let out = client.reload_extensions().await?;
                let n = out["results"].as_array().map(|a| a.len()).unwrap_or(0);
                println!("{n} extension(s) rechargée(s)");
                Ok(())
            }
        },
        Cmd::Mcp { action } => mcp_cmd(action, &client).await,
        Cmd::Travel { action } => travel_cmd(action, &client).await,
        Cmd::Import { format, path, out } => {
            let out = out.unwrap_or_else(|| "./.locaryn/imported".into());
            let out_path = std::path::Path::new(&out);
            let summary = match format.as_str() {
                "claude-code" | "claude_code" => locaryn_extensions::registry::import_claude_code(
                    std::path::Path::new(&path),
                    out_path,
                )?,
                "cursor" => locaryn_extensions::registry::import_cursor(
                    std::path::Path::new(&path),
                    out_path,
                )?,
                other => {
                    anyhow::bail!("unsupported import format: {other} (try claude-code|cursor)")
                }
            };
            println!(
                "imported {format}: {} agents, {} commands, {} skills, {} hooks, {} rules, {} mcp → {out}",
                summary.agents, summary.commands, summary.skills, summary.hooks_files,
                summary.rules_files, summary.mcp_servers
            );
            Ok(())
        }
        Cmd::Provision {
            url,
            org,
            note,
            out,
        } => provision_cmd(url, org, note, out).await,
        Cmd::Users { action } => users_cmd(action).await,
        Cmd::Daemon { action } => match action {
            DaemonCmd::Start => daemon_start(&client, &base_url).await,
            DaemonCmd::Stop => daemon_stop(),
            DaemonCmd::Logs { lines } => daemon_logs(lines),
        },
    }
}

/// Où trouver `locaryn-daemon`.
///
/// À côté de la CLI d'abord : c'est ainsi que les installeurs les posent — le
/// paquet serveur met les deux dans le même `bin`, et l'application de bureau
/// emporte le service à côté de son propre exécutable. Puis le dossier parent,
/// pour un `cargo build` local, puis le PATH pour une installation manuelle.
fn daemon_binary() -> Option<std::path::PathBuf> {
    let name = if cfg!(windows) {
        "locaryn-daemon.exe"
    } else {
        "locaryn-daemon"
    };
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for candidate in [dir.join(name), dir.join("..").join(name)] {
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }
    if locaryn_config::program_exists(name) {
        return Some(std::path::PathBuf::from(locaryn_config::resolve_program(
            name,
        )));
    }
    None
}

/// Le port de `base_url` est-il déjà pris sur cette machine ? Un service y
/// écoute peut-être autrement qu'on ne l'interroge (HTTPS du mode serveur).
fn port_local_occupe(base_url: &str) -> bool {
    let port = base_url
        .rsplit(':')
        .next()
        .and_then(|p| p.trim_end_matches('/').parse::<u16>().ok())
        .unwrap_or(7474);
    std::net::TcpStream::connect_timeout(
        &std::net::SocketAddr::from(([127, 0, 0, 1], port)),
        std::time::Duration::from_millis(300),
    )
    .is_ok()
}

fn daemon_log_path() -> std::path::PathBuf {
    locaryn_config::global_dir().join("logs").join("daemon.log")
}

fn daemon_pid_path() -> std::path::PathBuf {
    locaryn_config::global_dir().join("daemon.pid")
}

/// Démarre le service en arrière-plan et n'annonce le succès qu'une fois qu'il
/// répond vraiment.
///
/// Un `spawn` qui rend la main tout de suite dirait « démarré » alors que le
/// processus peut mourir dans la seconde — port déjà pris, base illisible. On
/// attend donc la première réponse de santé, et à défaut on montre ce que le
/// service a écrit avant de s'arrêter.
async fn daemon_start(client: &LocarynClient, base_url: &str) -> anyhow::Result<()> {
    if client.health().await.is_ok() {
        println!("Le service répond déjà sur {base_url}.");
        return Ok(());
    }
    if port_local_occupe(base_url) {
        anyhow::bail!(
            "Le port de {base_url} est déjà pris — sans doute par le mode serveur de              l'application (HTTPS). Un second service n'y démarre pas : arrêtez le premier              (Réglages → Serveur, ou `locaryn-server stop`) si vous voulez celui-ci."
        );
    }

    let Some(bin) = daemon_binary() else {
        anyhow::bail!(
            "`locaryn-daemon` est introuvable à côté de la CLI et dans le PATH.\n\
             Installez le paquet serveur, ou lancez `cargo run -p locaryn-daemon` \
             depuis les sources."
        );
    };

    let log_path = daemon_log_path();
    if let Some(parent) = log_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let out = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&log_path)?;
    let err = out.try_clone()?;

    let mut command = std::process::Command::new(&bin);
    command
        .stdin(std::process::Stdio::null())
        .stdout(out)
        .stderr(err);
    // Sans cela, Windows ouvre une fenêtre de console qui reste au premier plan
    // le temps que le service vit.
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt as _;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let child = command
        .spawn()
        .map_err(|e| anyhow::anyhow!("impossible de démarrer {} : {e}", bin.display()))?;
    let pid = child.id();
    let _ = std::fs::write(daemon_pid_path(), pid.to_string());

    for _ in 0..40 {
        tokio::time::sleep(std::time::Duration::from_millis(250)).await;
        if client.health().await.is_ok() {
            println!("Service démarré (pid {pid}) — {base_url}");
            println!("Journal : {}", log_path.display());
            return Ok(());
        }
    }

    anyhow::bail!(
        "Le service a été lancé (pid {pid}) mais n'a pas répondu sur {base_url} en dix secondes.\n\
         Dernières lignes de {} :\n{}",
        log_path.display(),
        tail_of(&log_path, 15).unwrap_or_else(|| "(journal vide)".into())
    );
}

/// Arrête le service démarré depuis cette machine.
fn daemon_stop() -> anyhow::Result<()> {
    let pid_path = daemon_pid_path();
    let Ok(raw) = std::fs::read_to_string(&pid_path) else {
        println!("Aucun service démarré par `locaryn daemon start` sur cette machine.");
        return Ok(());
    };
    let pid: u32 = raw
        .trim()
        .parse()
        .map_err(|_| anyhow::anyhow!("{} ne contient pas un pid", pid_path.display()))?;

    let stopped = if cfg!(windows) {
        std::process::Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .output()
    } else {
        std::process::Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .output()
    }
    .map_err(|e| anyhow::anyhow!("impossible d'arrêter le pid {pid} : {e}"))?;

    let _ = std::fs::remove_file(&pid_path);
    if stopped.status.success() {
        println!("Service arrêté (pid {pid}).");
    } else {
        // Le cas courant : le service n'existe plus depuis un redémarrage. Le
        // dire plutôt que d'afficher une erreur système que personne ne lira.
        println!("Aucun processus {pid} en cours — le fichier de pid était périmé, il est retiré.");
    }
    Ok(())
}

/// Affiche la fin du journal du service.
fn daemon_logs(lines: usize) -> anyhow::Result<()> {
    let path = daemon_log_path();
    match tail_of(&path, lines) {
        Some(text) => {
            println!("{}\n─── {}", text.trim_end(), path.display());
            Ok(())
        }
        None => {
            println!(
                "Aucun journal à {}.\n\
                 Le service n'écrit dans un fichier que lorsqu'il est démarré par \
                 `locaryn daemon start` ; lancé à la main, il écrit dans son terminal.",
                path.display()
            );
            Ok(())
        }
    }
}

fn tail_of(path: &std::path::Path, lines: usize) -> Option<String> {
    let text = std::fs::read_to_string(path).ok()?;
    if text.trim().is_empty() {
        return None;
    }
    let kept: Vec<&str> = text.lines().rev().take(lines).collect();
    Some(kept.into_iter().rev().collect::<Vec<_>>().join("\n"))
}

async fn print_status(client: &LocarynClient) -> anyhow::Result<()> {
    let h = client.health().await?;
    println!("Locaryn status");
    println!("  server  : {}", client.base_url());
    println!("  version : {}", h.version);
    println!("  mode    : {:?}", h.mode);
    if let Some(p) = h.active_provider {
        println!(
            "  provider: {:?} {:?} {} model={:?}",
            p.kind, p.engine, p.endpoint, p.model
        );
    }
    Ok(())
}

/// Resolve the session to talk in: the one asked for, or a fresh one in the
/// project covering the current directory.
///
/// The previous version posted to an all-zero session id, so nothing was ever
/// stored and the agent had no project context to work from.
/// Le projet qui couvre le dossier courant, créé au besoin.
///
/// Le plus long chemin l'emporte : un projet imbriqué prime sur son parent.
async fn project_for_cwd(client: &LocarynClient) -> anyhow::Result<locaryn_shared_types::Project> {
    let cwd = std::env::current_dir()?;
    let cwd_str = cwd.to_string_lossy().replace('\\', "/");
    let projects = client.list_projects().await?;
    if let Some(p) = projects
        .iter()
        .filter(|p| {
            let root = p.path.replace('\\', "/");
            cwd_str == root || cwd_str.starts_with(&format!("{root}/"))
        })
        .max_by_key(|p| p.path.len())
        .cloned()
    {
        return Ok(p);
    }
    let name = cwd
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "projet".into());
    Ok(client
        .create_project(&cwd_str, &name, locaryn_shared_types::TrustLevel::Untrusted)
        .await?)
}

pub(crate) async fn resolve_session(
    client: &LocarynClient,
    resume: Option<String>,
    agentic: bool,
) -> anyhow::Result<String> {
    if let Some(id) = resume {
        let s = client.get_session(&id).await?;
        eprintln!("reprise de la session {}", s.id);
        return Ok(s.id.to_string());
    }

    if !agentic {
        // The container the desktop uses for chats that belong to no project.
        // Its path is a marker, not a directory, so the runtime stays in plain
        // conversation mode.
        const FREE: &str = "__locaryn_free_chats__";
        let projects = client.list_projects().await?;
        let free = match projects.iter().find(|p| p.path == FREE) {
            Some(p) => p.clone(),
            None => {
                client
                    .create_project(
                        FREE,
                        "Conversations libres",
                        locaryn_shared_types::TrustLevel::Sandbox,
                    )
                    .await?
            }
        };
        let session = client.create_session(&free.id.to_string()).await?;
        return Ok(session.id.to_string());
    }

    let cwd = std::env::current_dir()?;
    let cwd_str = cwd.to_string_lossy().replace('\\', "/");
    let projects = client.list_projects().await?;
    // Longest matching root wins, so a nested project beats its parent.
    let project = projects
        .iter()
        .filter(|p| {
            let root = p.path.replace('\\', "/");
            cwd_str == root || cwd_str.starts_with(&format!("{root}/"))
        })
        .max_by_key(|p| p.path.len())
        .cloned();

    let project = match project {
        Some(p) => {
            eprintln!("projet : {} ({})", p.name, p.path);
            p
        }
        None => {
            let p = client
                // Name it after the directory, as the desktop does.
                .create_project(
                    &cwd_str,
                    cwd.file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_else(|| "projet".into())
                        .as_str(),
                    locaryn_shared_types::TrustLevel::Untrusted,
                )
                .await?;
            eprintln!("nouveau projet : {} ({})", p.name, p.path);
            p
        }
    };

    let session = client.create_session(&project.id.to_string()).await?;
    Ok(session.id.to_string())
}

/// One interactive loop for both modes.
///
/// `agentic` decides which project the session belongs to, and that is what
/// gives the runtime a workspace: a real directory turns on the tool loop, the
/// internal free-chat container leaves it off.
async fn converse(
    client: &LocarynClient,
    resume: Option<String>,
    agent: Option<String>,
    agentic: bool,
    plain: bool,
    auto_yes: bool,
) -> anyhow::Result<()> {
    use std::io::IsTerminal as _;

    let mut session_id = resolve_session(client, resume, agentic).await?;
    // Un vrai terminal : l'interface (cadre de saisie, ligne d'état, outils
    // résumés). Sinon, avec --plain, ou avec --yes (scripts), la boucle texte
    // ci-dessous.
    if !plain && !auto_yes && std::io::stdout().is_terminal() && std::io::stdin().is_terminal() {
        return ecran::converser(client, session_id, agentic).await;
    }
    if let Some(a) = &agent {
        println!("[agent : {a}]");
    }
    if agentic {
        println!("Agent Locaryn — il peut lire et modifier les fichiers de ce dossier.");
    } else {
        println!("Conversation simple — aucun accès à vos fichiers.");
    }
    println!("/aide pour les commandes · Ctrl+C arrête la réponse en cours\n");

    // Off by default: on a reasoning model the scratchpad is several times the
    // length of the reply, and it is not what the user asked for.
    let mut reglage = Tour {
        show_reasoning: false,
        auto_yes,
        silencieux: false,
    };
    let mut lines = std::io::BufReader::new(std::io::stdin()).lines();

    loop {
        print!("> ");
        std::io::Write::flush(&mut std::io::stdout())?;
        let Some(Ok(line)) = lines.next() else { break };
        let line = line.trim().to_string();
        if line.is_empty() {
            continue;
        }
        match line.as_str() {
            "/exit" | "/quit" | "/quitter" => break,
            "/aide" | "/help" => {
                println!(
                    "  /nouveau   nouvelle conversation\n  \
                     /think     afficher ou masquer le raisonnement\n  \
                     /oui       accepter les outils sans demander (bascule)\n  \
                     /quitter   quitter\n"
                );
                continue;
            }
            "/think" => {
                reglage.show_reasoning = !reglage.show_reasoning;
                println!(
                    "raisonnement : {}\n",
                    if reglage.show_reasoning {
                        "affiché"
                    } else {
                        "masqué"
                    }
                );
                continue;
            }
            "/oui" | "/yes" => {
                reglage.auto_yes = !reglage.auto_yes;
                println!(
                    "outils : {}\n",
                    if reglage.auto_yes {
                        "acceptés sans demander"
                    } else {
                        "accord demandé"
                    }
                );
                continue;
            }
            "/nouveau" | "/new" | "/clear" => {
                session_id = resolve_session(client, None, agentic).await?;
                println!("nouvelle conversation\n");
                continue;
            }
            _ => {}
        }
        run_turn(client, &session_id, &line, &reglage).await?;
    }
    Ok(())
}

/// Comment un tour s'affiche et se décide.
struct Tour {
    show_reasoning: bool,
    /// Accepter les appels d'outils sans demander.
    auto_yes: bool,
    /// Mode `-p` : rien que la réponse sur la sortie standard, la trace des
    /// outils sur l'erreur standard.
    silencieux: bool,
}

/// Un tour : envoyer, afficher le flux, répondre aux accords. Ctrl+C arrête
/// la réponse en cours sans quitter. Rend la réponse, sans le raisonnement.
async fn run_turn(
    client: &LocarynClient,
    session_id: &str,
    line: &str,
    reglage: &Tour,
) -> anyhow::Result<String> {
    use futures::StreamExt;
    use locaryn_agent_runtime::reasoning::{peek, split_reasoning};

    let mut stream = client.send_message(session_id, line).await?;
    // Accumulate rather than printing tokens directly: a `<think>` block
    // only reveals itself once its tag is complete, so raw passthrough
    // would leak the opening tag before we could suppress it.
    let mut full = String::new();
    let mut printed = 0usize;
    let mut thinking_shown = false;
    let mut outils: std::collections::HashMap<String, String> = Default::default();
    let afficher = !reglage.silencieux;

    loop {
        let ev = tokio::select! {
            ev = stream.next() => ev,
            _ = tokio::signal::ctrl_c() => {
                let _ = client.cancel_session(session_id).await;
                eprintln!("\n  (arrêté)");
                break;
            }
        };
        let Some(ev) = ev else { break };
        match ev? {
            locaryn_events::StreamEvent::Token { text } => {
                full.push_str(&text);
                if !afficher {
                    continue;
                }
                let split = split_reasoning(&full);

                if split.in_progress && !reglage.show_reasoning {
                    // One rewritten status line, so the scratchpad shows
                    // activity without scrolling the terminal away.
                    let p = peek(&split.reasoning, 68);
                    print!("\r\x1b[2K  réflexion… {p}");
                    std::io::Write::flush(&mut std::io::stdout())?;
                    thinking_shown = true;
                    continue;
                }
                if thinking_shown {
                    print!("\r\x1b[2K");
                    thinking_shown = false;
                    if reglage.show_reasoning && !split.reasoning.is_empty() {
                        println!("[raisonnement]\n{}\n", split.reasoning);
                    }
                }
                // Emit only what is new, so re-splitting never reprints.
                if split.answer.len() > printed {
                    print!("{}", &split.answer[printed..]);
                    std::io::Write::flush(&mut std::io::stdout())?;
                    printed = split.answer.len();
                }
            }
            locaryn_events::StreamEvent::ToolCall {
                call_id,
                tool,
                args,
                ..
            } => {
                if thinking_shown {
                    print!("\r\x1b[2K");
                    thinking_shown = false;
                }
                eprintln!("\n  · {tool} {}", resume_args(&args));
                outils.insert(call_id, tool);
            }
            locaryn_events::StreamEvent::ToolResult {
                call_id,
                ok,
                output,
                ..
            } => {
                if !ok {
                    let nom = outils.get(&call_id).cloned().unwrap_or_default();
                    let premiere: String = output
                        .lines()
                        .next()
                        .unwrap_or("")
                        .trim()
                        .chars()
                        .take(160)
                        .collect();
                    eprintln!("    ✗ {nom} : {premiere}");
                }
            }
            // Sans ceci, un noyau ou un moteur qui échoue ne laissait qu'une
            // réponse vide : le message d'erreur existait, la CLI le jetait.
            locaryn_events::StreamEvent::Log {
                level: locaryn_events::LogLevel::Warn | locaryn_events::LogLevel::Error,
                msg,
                ..
            } => {
                if thinking_shown {
                    print!("\r\x1b[2K");
                    thinking_shown = false;
                }
                eprintln!("\n  ! {msg}");
            }
            locaryn_events::StreamEvent::ToolApproval {
                call_id,
                tool,
                args,
                reason,
                diff,
                is_remote,
                hors_projet,
                ..
            } => {
                if thinking_shown {
                    print!("\r\x1b[2K");
                    thinking_shown = false;
                }
                if let (true, Some(chemin)) = (reglage.auto_yes, &hors_projet) {
                    // `--yes` accepte ce qui reste dans le projet. Écrire
                    // ailleurs se décide à la main : relancer sans `--yes`.
                    eprintln!(
                        "  ! refusé : la commande écrirait hors du projet ({chemin}). \
                         Relancez sans --yes pour en décider."
                    );
                    if let Err(e) = client.answer_approval(&call_id, &tool, false, "once").await {
                        eprintln!("    refus non transmis : {e}");
                    }
                } else if reglage.auto_yes {
                    if let Err(e) = client.answer_approval(&call_id, &tool, true, "once").await {
                        eprintln!("    accord non transmis : {e}");
                    }
                } else {
                    ask_approval(
                        client,
                        &call_id,
                        &tool,
                        &args,
                        &reason,
                        diff.as_deref(),
                        is_remote,
                    )
                    .await?;
                }
            }
            locaryn_events::StreamEvent::MessageEnd { .. } => {
                if thinking_shown {
                    print!("\r\x1b[2K");
                }
                if afficher {
                    println!("\n");
                }
            }
            _ => {}
        }
    }
    Ok(split_reasoning(&full).answer.to_string())
}

/// Les arguments d'un appel d'outil, en une ligne courte : le chemin ou la
/// commande d'abord, c'est ce qu'on veut voir défiler.
fn resume_args(args: &serde_json::Value) -> String {
    let cle = ["path", "file", "command", "cmd", "pattern", "query", "url"]
        .iter()
        .find_map(|k| args.get(*k).and_then(|v| v.as_str()));
    let texte = match cle {
        Some(v) => v.to_string(),
        None => match serde_json::to_string(args).unwrap_or_default() {
            t if t == "{}" => String::new(),
            t => t,
        },
    };
    let court: String = texte.chars().take(100).collect();
    if texte.chars().count() > 100 {
        format!("{court}…")
    } else {
        court
    }
}

/// Poser la question d'un appel d'outil à la personne au clavier, et
/// transmettre sa réponse au serveur. Sans réponse lisible on refuse : un
/// terminal qui se ferme ne doit rien autoriser.
async fn ask_approval(
    client: &LocarynClient,
    call_id: &str,
    tool: &str,
    args: &serde_json::Value,
    reason: &str,
    diff: Option<&str>,
    is_remote: bool,
) -> anyhow::Result<()> {
    let remote = if is_remote {
        " (agit sur une autre machine)"
    } else {
        ""
    };
    eprintln!("\n  ? {tool} demande votre accord{remote}");
    let first_line = reason.lines().next().unwrap_or("");
    if !first_line.is_empty() {
        eprintln!("    {first_line}");
    }
    let shown = serde_json::to_string(args).unwrap_or_default();
    if shown.chars().count() > 300 {
        let cut: String = shown.chars().take(300).collect();
        eprintln!("    arguments : {cut}…");
    } else if shown != "{}" {
        eprintln!("    arguments : {shown}");
    }
    if let Some(diff) = diff {
        eprintln!("    aperçu :\n{diff}");
    }
    eprint!("    [o] une fois   [s] cette session   [t] toujours   [n] refuser  > ");
    std::io::Write::flush(&mut std::io::stderr())?;
    let answer = tokio::task::spawn_blocking(|| {
        let mut line = String::new();
        std::io::stdin().read_line(&mut line).map(|_| line)
    })
    .await??;
    let (allow, scope) = match answer.trim().to_lowercase().as_str() {
        "o" | "oui" | "y" | "yes" => (true, "once"),
        "s" | "session" => (true, "session"),
        "t" | "toujours" | "a" | "always" => (true, "always"),
        _ => (false, "once"),
    };
    // Une réponse tardive (délai dépassé, question déjà tranchée) n'est pas une
    // raison de quitter la conversation : on le dit et on continue.
    match client.answer_approval(call_id, tool, allow, scope).await {
        Ok(()) => eprintln!("    {}", if allow { "autorisé" } else { "refusé" }),
        Err(e) => eprintln!("    réponse non prise en compte : {e}"),
    }
    Ok(())
}

/// Permission names as the API expects them (`files.read`), from the
/// `{ "permissions": { "requested": [...], "granted": [...] } }` answer, whose
/// names come back in their Rust form (`FilesRead`).
fn permission_lists(v: &serde_json::Value) -> (Vec<(String, String)>, Vec<String>) {
    fn wire(name: &str) -> String {
        match name {
            "FilesRead" => "files.read".into(),
            "FilesWrite" => "files.write".into(),
            other => other.to_lowercase(),
        }
    }
    let field = |key: &str| {
        v["permissions"][key]
            .as_array()
            .cloned()
            .unwrap_or_default()
    };
    let requested = field("requested")
        .iter()
        .filter_map(|r| {
            Some((
                wire(r["permission"].as_str()?),
                r["reason"].as_str().unwrap_or("").to_string(),
            ))
        })
        .collect();
    let granted = field("granted")
        .iter()
        .filter_map(|g| g["permission"].as_str().or_else(|| g.as_str()).map(wire))
        .collect();
    (requested, granted)
}

/// Client for `base_url`. Plain http keeps the default client; https is checked
/// against a pinned fingerprint, because the certificate a Locaryn server
/// generates is self-signed and no public authority can vouch for it.
fn build_client(
    base_url: &str,
    token: Option<String>,
    fingerprint: Option<String>,
) -> anyhow::Result<LocarynClient> {
    if !base_url.starts_with("https://") {
        return Ok(LocarynClient::new(base_url, token)?);
    }
    let is_local = ["://127.0.0.1", "://localhost", "://[::1]"]
        .iter()
        .any(|h| base_url.contains(h));
    let fingerprint = fingerprint
        .or_else(|| {
            locaryn_config::provision::load()
                .ok()
                .flatten()
                .and_then(|p| p.certificate_fingerprint)
        })
        .or_else(|| {
            if is_local {
                certificate_fingerprint()
            } else {
                None
            }
        });
    let http = locaryn_sdk::secure_client::build(
        None,
        None,
        fingerprint.as_deref(),
        std::time::Duration::from_secs(30),
    )
    .map_err(|e| anyhow::anyhow!(e))?;
    Ok(LocarynClient::with_client(base_url, token, http)?)
}

/// Read the certificate this server presents, so clients can pin it.
///
/// Without the fingerprint a client facing a self-signed certificate has only
/// two options: refuse every connection, or accept any certificate at all. The
/// second is what makes an interception trivial.
fn certificate_fingerprint() -> Option<String> {
    let cfg = locaryn_config::load(None).ok()?;
    let data_dir = donnees_du_poste(&cfg);
    // Le certificat émis par l'autorité de ce serveur d'abord : c'est celui
    // que présente le mode serveur. L'auto-signé ne sert qu'en son absence —
    // l'épingler à sa place faisait refuser le service de ce poste.
    let (emis, _) = locaryn_config::mtls::server_cert_paths(&data_dir);
    let pem = std::fs::read_to_string(emis)
        .or_else(|_| std::fs::read_to_string(data_dir.join("tls").join("daemon-cert.pem")))
        .ok()?;
    locaryn_config::provision::certificate_fingerprint(&pem)
}

fn donnees_du_poste(cfg: &locaryn_config::Config) -> std::path::PathBuf {
    cfg.daemon
        .data_dir
        .clone()
        .unwrap_or_else(locaryn_config::default_data_dir)
}

/// Le jeton que le service de ce poste a écrit en démarrant en mode serveur.
fn jeton_du_poste(cfg: &locaryn_config::Config) -> Option<String> {
    let brut =
        std::fs::read_to_string(locaryn_config::cli_token_file(&donnees_du_poste(cfg))).ok()?;
    let jeton = brut.trim().to_string();
    (!jeton.is_empty()).then_some(jeton)
}

async fn provision_cmd(
    url: String,
    org: Option<String>,
    note: Option<String>,
    out: Option<String>,
) -> anyhow::Result<()> {
    let cfg = locaryn_config::load(None)?;
    let server_url = locaryn_config::provision::normalise_url(&url, cfg.daemon.port)
        .map_err(|e| anyhow::anyhow!(e))?;

    let fingerprint = certificate_fingerprint();
    if fingerprint.is_none() {
        eprintln!(
            "Aucun certificat trouvé sur cette machine : le fichier est écrit sans empreinte.\n\
             Générez-la en démarrant le serveur une fois, puis relancez cette commande — sans \
             elle les clients ne peuvent pas distinguer votre serveur d'un autre."
        );
    }

    // The authority travels with the file. It is public — it vouches for
    // others rather than authorising anything — and without it a phone cannot
    // check that a scanned pairing code came from this deployment.
    let data_dir = cfg
        .daemon
        .data_dir
        .clone()
        .unwrap_or_else(locaryn_config::default_data_dir);
    let authority_pem = locaryn_config::mtls::authority(&data_dir)
        .map(|a| a.cert_pem)
        .ok();
    if authority_pem.is_none() {
        eprintln!(
            "Autorité locale introuvable : le fichier est écrit sans elle. Les téléphones 
             ne pourront pas vérifier les codes du mode voyage."
        );
    }

    let p = locaryn_config::provision::Provisioning {
        server_url: server_url.clone(),
        organisation: org.unwrap_or_default(),
        certificate_fingerprint: fingerprint,
        authority_pem,
        note: note.unwrap_or_default(),
        // Un fichier de déploiement n'a pas de chemin d'accès unique choisi à
        // la génération — contrairement au code scanné, qui sait par quel
        // canal il vient d'être produit.
        access_mode: None,
        login_code: None,
        login: false,
        local_url: None,
    };
    let dir = std::path::PathBuf::from(out.unwrap_or_else(|| ".".into()));
    let path = locaryn_config::provision::write(&dir, &p).map_err(|e| anyhow::anyhow!(e))?;

    println!("Configuration écrite : {}", path.display());
    println!("Serveur : {server_url}");
    println!();
    println!("À distribuer aux postes, avec l'installeur :");
    println!("  • placez ce fichier à côté du .msi, ou");
    println!("  • déposez-le dans C:\\ProgramData\\Locaryn\\ sur chaque poste");
    println!();
    println!("Les employés n'auront qu'à ouvrir l'application et saisir leurs identifiants.");
    Ok(())
}

/// Open the same database the daemon uses.
async fn open_users() -> anyhow::Result<locaryn_storage::users::UserRepo> {
    let cfg = locaryn_config::load(None)?;
    let data_dir = cfg
        .daemon
        .data_dir
        .clone()
        .unwrap_or_else(locaryn_config::default_data_dir);
    let pool = locaryn_storage::open(&data_dir.join("locaryn.db")).await?;
    Ok(locaryn_storage::users::UserRepo::new(pool))
}

/// MCP servers.
///
/// Reading and writing the registry happens locally, against the same
/// `mcp.json` the application uses, so it works on a machine where the daemon
/// is not running. Only start and stop need the daemon: a server is a child
/// process, and a command that exits would take it with it.
async fn mcp_cmd(action: McpCmd, client: &LocarynClient) -> anyhow::Result<()> {
    use locaryn_mcp::{build_client, McpConfig, McpServerEntry, Transport};

    let path = locaryn_mcp::config_path(locaryn_shared_types::ExtensionScope::Global, None);
    let load = || McpConfig::load(&path).unwrap_or_default();

    match action {
        McpCmd::List => {
            let cfg = load();
            if cfg.mcp_servers.is_empty() {
                println!("Aucun serveur MCP enregistré.");
                println!("  locaryn mcp add <nom> \"npx -y @modelcontextprotocol/server-filesystem /chemin\"");
                return Ok(());
            }
            let mut names: Vec<_> = cfg.mcp_servers.keys().cloned().collect();
            names.sort();
            println!("{:<20} {:<8} CIBLE", "NOM", "AUTO");
            for n in names {
                let e = &cfg.mcp_servers[&n];
                let target = match e.transport {
                    Transport::Stdio => {
                        let mut p = vec![e.command.clone().unwrap_or_default()];
                        p.extend(e.args.clone());
                        p.join(" ")
                    }
                    Transport::Http => e.url.clone().unwrap_or_default(),
                };
                println!(
                    "{:<20} {:<8} {}",
                    n,
                    if e.auto_start { "oui" } else { "non" },
                    target
                );
            }
            println!("\nFichier : {}", path.display());
            Ok(())
        }

        McpCmd::Add { name, target, auto } => {
            anyhow::ensure!(
                name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'),
                "le nom préfixe les outils vus par le modèle : lettres, chiffres, « - » et « _ » uniquement"
            );
            let mut cfg = load();
            anyhow::ensure!(
                !cfg.mcp_servers.contains_key(&name),
                "« {name} » existe déjà"
            );

            let entry = if target.starts_with("http://") || target.starts_with("https://") {
                McpServerEntry {
                    command: None,
                    args: Vec::new(),
                    env: Default::default(),
                    url: Some(target.clone()),
                    headers: Default::default(),
                    transport: Transport::Http,
                    auto_start: auto,
                    scope: None,
                    owner: None,
                    disabled_tools: Vec::new(),
                }
            } else {
                let mut parts = target.split_whitespace().map(str::to_string);
                let command = parts.next().unwrap_or_default();
                anyhow::ensure!(!command.is_empty(), "commande vide");
                McpServerEntry {
                    command: Some(command),
                    args: parts.collect(),
                    env: Default::default(),
                    url: None,
                    headers: Default::default(),
                    transport: Transport::Stdio,
                    auto_start: auto,
                    scope: None,
                    owner: None,
                    disabled_tools: Vec::new(),
                }
            };
            cfg.mcp_servers.insert(name.clone(), entry);
            if let Some(dir) = path.parent() {
                std::fs::create_dir_all(dir).ok();
            }
            cfg.save(&path)?;
            println!("« {name} » enregistré dans {}", path.display());
            println!("Vérifiez-le avec :  locaryn mcp test {name}");
            Ok(())
        }

        McpCmd::Remove { name } => {
            let mut cfg = load();
            anyhow::ensure!(
                cfg.mcp_servers.remove(&name).is_some(),
                "« {name} » n'est pas enregistré"
            );
            cfg.save(&path)?;
            println!("« {name} » retiré.");
            Ok(())
        }

        McpCmd::Test { name } | McpCmd::Discover { name } => {
            let cfg = load();
            let entry = cfg
                .mcp_servers
                .get(&name)
                .ok_or_else(|| anyhow::anyhow!("« {name} » n'est pas enregistré"))?;
            let c = build_client(entry);
            let caps = c
                .discover()
                .await
                .map_err(|e| anyhow::anyhow!("{name} n'a pas répondu : {e}"))?;
            let _ = c.shutdown().await;

            if caps.tools.is_empty() {
                println!("{name} répond, mais n'annonce aucun outil.");
            } else {
                println!("{} outil(s) :", caps.tools.len());
                for t in &caps.tools {
                    match &t.description {
                        Some(d) => {
                            let line: String = d
                                .lines()
                                .next()
                                .unwrap_or_default()
                                .chars()
                                .take(70)
                                .collect();
                            println!("  {:<28} {}", t.name, line);
                        }
                        None => println!("  {}", t.name),
                    }
                }
            }
            if !caps.resources.is_empty() {
                println!("{} ressource(s).", caps.resources.len());
            }
            Ok(())
        }

        McpCmd::Start { name } => {
            client.start_mcp(&name).await.map_err(|e| {
                anyhow::anyhow!(
                    "{e}. Le serveur Locaryn doit tourner pour héberger un serveur MCP."
                )
            })?;
            println!("« {name} » démarré.");
            Ok(())
        }

        McpCmd::Stop { name } => {
            client.stop_mcp(&name).await?;
            println!("« {name} » arrêté.");
            Ok(())
        }
    }
}

/// Noyaux alternatifs (OpenClaw, Hermes…).
///
/// Tout passe par le daemon : c'est lui qui supervise les processus (D4), le
/// desktop garde l'installation. `sessions new --core` s'appuie sur les mêmes
/// routes pour confier une conversation à un noyau.
async fn cores_cmd(action: CoresCmd, client: &LocarynClient) -> anyhow::Result<()> {
    match action {
        CoresCmd::List => {
            let rows = client.list_cores().await?;
            let rows = rows.as_array().cloned().unwrap_or_default();
            if rows.is_empty() {
                println!("Aucun noyau alternatif installé.");
                println!(
                    "Installez-en un depuis Réglages → Extensions → Découvrir (OpenClaw, Hermes)."
                );
                return Ok(());
            }
            println!("{:<38} {:<26} {:<12} DRIVER", "ID", "NOM", "ÉTAT");
            for r in rows {
                let etat = r["state"].as_str().unwrap_or("?");
                println!(
                    "{:<38} {:<26} {:<12} {}",
                    r["id"].as_str().unwrap_or("?"),
                    r["name"].as_str().unwrap_or("?"),
                    etat,
                    r["driver"].as_str().unwrap_or("?")
                );
                if let Some(e) = r["error"].as_str().filter(|e| !e.is_empty()) {
                    println!("  {e}");
                }
            }
            Ok(())
        }
        CoresCmd::Start { id } => {
            let out = client.core_start(&id).await?;
            println!("noyau {id} : {}", out["state"].as_str().unwrap_or("?"));
            if let Some(e) = out["error"].as_str().filter(|e| !e.is_empty()) {
                println!("  {e}");
            }
            Ok(())
        }
        CoresCmd::Stop { id } => {
            let out = client.core_stop(&id).await?;
            println!("noyau {id} : {}", out["state"].as_str().unwrap_or("?"));
            Ok(())
        }
    }
}

/// Travel mode.
///
/// Everything goes through the daemon: the tunnel is a child process that has
/// to outlive this command, which exits in a second.
async fn travel_cmd(action: Option<TravelCmd>, client: &LocarynClient) -> anyhow::Result<()> {
    /// Print the code full width, with what it is for above it.
    fn show(link: &str, title: &str, footer: &str) -> anyhow::Result<()> {
        let code = locaryn_travel::qr::terminal(link).map_err(|e| anyhow::anyhow!("{e}"))?;
        println!();
        println!("  {title}");
        println!();
        for l in code.lines() {
            println!("  {l}");
        }
        println!();
        println!("  {footer}");
        println!();
        Ok(())
    }

    match action.unwrap_or(TravelCmd::Qr) {
        TravelCmd::On { via } => {
            let st = client.set_travel(Some(&via)).await?;
            let link = st
                .get("link")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow::anyhow!("le serveur n'a pas renvoyé de lien"))?;
            show(
                link,
                "Scannez ce code avec l'appareil photo du téléphone :",
                "Ce code expire dans 10 minutes. Pour en réafficher un : locaryn travel qr",
            )
        }

        TravelCmd::Off => {
            client.set_travel(None).await?;
            println!("Mode voyage désactivé.");
            println!("Sur le téléphone, scannez le code de retour : locaryn travel home");
            Ok(())
        }

        TravelCmd::Qr => {
            let st = client.travel_status().await?;
            if !st.get("active").and_then(|v| v.as_bool()).unwrap_or(false) {
                match st.get("blocker").and_then(|v| v.as_str()) {
                    Some(b) => println!("Mode voyage inactif : {b}"),
                    None => {
                        println!("Mode voyage inactif.");
                        println!("Pour l'activer :  locaryn travel on --via cloudflare");
                    }
                }
                return Ok(());
            }
            let link = st
                .get("link")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow::anyhow!("aucun lien disponible"))?;
            let via = st.get("provider").and_then(|v| v.as_str()).unwrap_or("?");
            show(
                link,
                &format!("Mode voyage actif via {via}. Scannez :"),
                "Ce code expire dans 10 minutes.",
            )
        }

        TravelCmd::Home => {
            let body = client.travel_home().await?;
            let link = body
                .get("link")
                .and_then(|v| v.as_str())
                .ok_or_else(|| anyhow::anyhow!("aucun lien disponible"))?;
            show(
                link,
                "Scannez pour revenir au réseau local :",
                "À faire une fois rentré ; le téléphone se reconfigure tout seul.",
            )
        }
    }
}

async fn users_cmd(action: UsersCmd) -> anyhow::Result<()> {
    use locaryn_storage::users::Role;
    let repo = open_users().await?;
    match action {
        UsersCmd::List => {
            let users = repo.list().await?;
            if users.is_empty() {
                println!("Aucun compte. Le daemon reste donc limité à un usage local.");
                return Ok(());
            }
            println!("{:<24} {:<8} ÉTAT", "NOM", "RÔLE");
            for u in users {
                println!(
                    "{:<24} {:<8} {}",
                    u.username,
                    if u.role == Role::Admin {
                        "admin"
                    } else {
                        "membre"
                    },
                    if u.disabled { "désactivé" } else { "actif" }
                );
            }
            Ok(())
        }
        UsersCmd::Add { username, admin } => {
            // Read from stdin rather than an argument: a password on the
            // command line lands in the shell history and in the process list.
            eprint!("Mot de passe pour « {username} » : ");
            use std::io::Write as _;
            std::io::stderr().flush().ok();
            let mut pass = String::new();
            std::io::stdin().read_line(&mut pass)?;
            let pass = pass.trim_end_matches(['\n', '\r']);

            let role = if admin { Role::Admin } else { Role::Member };
            let u = repo.create(&username, pass, role).await?;
            println!(
                "Compte « {} » créé ({}).",
                u.username,
                if admin { "administrateur" } else { "membre" }
            );
            Ok(())
        }
        UsersCmd::Cert { ref username, days } => {
            let cfg = locaryn_config::load(None)?;
            let data_dir = cfg
                .daemon
                .data_dir
                .clone()
                .unwrap_or_else(locaryn_config::default_data_dir);
            let cred = locaryn_config::mtls::issue_client(&data_dir, username, days)?;
            let ca_path = data_dir.join("tls").join("ca-cert.pem");

            // On a headless server the path is the whole point: nothing will
            // pop up a dialog offering to install this.
            println!("Certificat client émis pour « {username} », valide {days} jours.");
            println!();
            println!("  Certificat + clé : {}", cred.path.display());
            println!("  Autorité         : {}", ca_path.display());
            println!();
            println!("À transmettre au poste de l'utilisateur — c'est un secret :");
            println!("  • le premier fichier prouve son identité au serveur ;");
            println!("  • le second lui permet de vérifier qu'il parle au bon serveur.");
            println!();
            println!("Activez ensuite l'exigence côté serveur :");
            println!("  require_client_cert = true   (ou LOCARYN_REQUIRE_CLIENT_CERT=1)");
            println!("Attention : les clients sans certificat cesseront de se connecter.");
            Ok(())
        }
        UsersCmd::Disable { ref username } | UsersCmd::Enable { ref username } => {
            let want_disabled = matches!(action, UsersCmd::Disable { .. });
            let username = username.clone();
            let users = repo.list().await?;
            let Some(u) = users
                .into_iter()
                .find(|u| u.username.eq_ignore_ascii_case(&username))
            else {
                anyhow::bail!("compte introuvable : {username}");
            };
            repo.set_disabled(u.id, want_disabled).await?;
            println!(
                "Compte « {} » {}.",
                u.username,
                if want_disabled {
                    "désactivé — ses jetons ne fonctionnent plus"
                } else {
                    "réactivé"
                }
            );
            Ok(())
        }
    }
}

fn parse_trust(s: &str) -> anyhow::Result<locaryn_shared_types::TrustLevel> {
    Ok(match s.to_lowercase().as_str() {
        "trusted" => locaryn_shared_types::TrustLevel::Trusted,
        "autonomous" => locaryn_shared_types::TrustLevel::Autonomous,
        "unrestricted" => locaryn_shared_types::TrustLevel::Unrestricted,
        "untrusted" => locaryn_shared_types::TrustLevel::Untrusted,
        "sandbox" => locaryn_shared_types::TrustLevel::Sandbox,
        _ => anyhow::bail!(
            "invalid trust: {s} (use trusted|autonomous|unrestricted|untrusted|sandbox)"
        ),
    })
}

/// Lit un nom de moteur d'argument. La table des jetons vit dans
/// `shared-types` : la recopier ici a déjà donné une CLI qui acceptait des
/// moteurs que l'application ne connaissait pas, et refusait les autres.
fn parse_engine(s: &str) -> anyhow::Result<locaryn_shared_types::ProviderEngine> {
    locaryn_shared_types::ProviderEngine::from_token(s).ok_or_else(|| {
        anyhow::anyhow!(
            "moteur inconnu : {s} — attendus : llama_cpp, lmstudio, vllm, open_ai_compat, \n             airllm, ou ext:<id> pour un moteur apporté par une extension"
        )
    })
}
