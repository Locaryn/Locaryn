//! Les sous-commandes : une seule action, son résultat, et l'on rend la main.

mod comptes;
mod extensions;
mod mcp;
mod moteurs;
mod noyaux;
mod projets;
mod voyage;

use crate::ecran::composition::nom_de_permission;
use crate::ecran::service::Poste;
use crate::options::{Cmd, Conversation, DaemonCmd, McpCmd};
use crate::{conversation, service_local};
use locaryn_sdk::SdkError;
use std::path::Path;

/// Ces commandes travaillent sur des fichiers : elles servent aussi, et
/// surtout, avant que le service tourne.
pub fn sans_service(cmd: &Cmd) -> bool {
    match cmd {
        Cmd::Daemon { .. } | Cmd::Users { .. } | Cmd::Provision { .. } | Cmd::Import { .. } => true,
        Cmd::Mcp { action } => !matches!(action, McpCmd::Start { .. } | McpCmd::Stop { .. }),
        _ => false,
    }
}

/// `avant` : les options données avant la commande.
pub async fn executer(cmd: Cmd, poste: Poste, avant: Conversation) -> anyhow::Result<()> {
    let client = &poste.client;
    match cmd {
        Cmd::Chat {
            conversation: c, ..
        } => conversation::ouvrir(poste, c.completer(avant), false).await,
        Cmd::Status => etat(&poste).await,
        Cmd::Projects { action } => projets::projets(action, client).await,
        Cmd::Sessions { action } => projets::conversations(action, &poste).await,
        Cmd::Provider { action } => moteurs::executer(action, client).await,
        Cmd::Plugin { action } => extensions::executer(action, client).await,
        Cmd::Mcp { action } => mcp::executer(action, client).await,
        Cmd::Cores { action } => noyaux::executer(action, client).await,
        Cmd::Travel { action } => voyage::executer(action, client).await,
        Cmd::Daemon { action } => service(action, &poste).await,
        Cmd::Users { action } => comptes::executer(action).await,
        Cmd::Provision {
            url,
            org,
            note,
            out,
        } => comptes::provisionner(&url, org, note, out),
        Cmd::Import { format, path, out } => importer(&format, Path::new(&path), out),
    }
}

async fn etat(poste: &Poste) -> anyhow::Result<()> {
    let h = poste.client.health().await?;
    println!("Service     : {}", poste.client.base_url());
    println!("Version     : {}", h.version);
    match h.active_provider {
        Some(p) => {
            println!("Modèle      : {}", p.model.as_deref().unwrap_or("aucun"));
            println!("Moteur      : {} sur {}", p.engine.as_token(), p.endpoint);
        }
        None => println!("Modèle      : aucun"),
    }
    let permission = poste.client.permission_par_defaut().await?;
    println!("Permission  : {} par défaut", nom_de_permission(permission));
    println!(
        "Projets     : {}",
        poste.client.list_projects().await?.len()
    );
    Ok(())
}

async fn service(action: DaemonCmd, poste: &Poste) -> anyhow::Result<()> {
    let base_url = poste.client.base_url();
    match action {
        DaemonCmd::Start if poste.client.health().await.is_ok() => {
            println!("Le service répond déjà sur {base_url}.");
        }
        DaemonCmd::Start => {
            let pid = service_local::demarrer(&poste.client, base_url).await?;
            println!("Service démarré (pid {pid}) : {base_url}");
            println!("Journal : {}", service_local::chemin_du_journal().display());
        }
        DaemonCmd::Stop => service_local::arreter()?,
        DaemonCmd::Logs { lines } => service_local::journal(lines)?,
    }
    Ok(())
}

fn importer(format: &str, source: &Path, out: Option<String>) -> anyhow::Result<()> {
    use locaryn_extensions::registry::{import_claude_code, import_cursor};
    anyhow::ensure!(
        source.is_dir(),
        "Dossier introuvable : {}",
        source.display()
    );
    let out = out.unwrap_or_else(|| "./.locaryn/imported".into());
    let vers = Path::new(&out);
    let s = match format {
        "claude-code" | "claude_code" => import_claude_code(source, vers)?,
        "cursor" => import_cursor(source, vers)?,
        autre => anyhow::bail!("Format inconnu : {autre} (attendu : claude-code ou cursor)"),
    };
    let repris = [
        (s.agents, "agents"),
        (s.commands, "commandes"),
        (s.skills, "compétences"),
        (s.hooks_files, "crochets"),
        (s.rules_files, "règles"),
        (s.mcp_servers, "serveurs MCP"),
    ];
    let repris: Vec<String> = repris
        .iter()
        .filter(|(n, _)| *n > 0)
        .map(|(n, quoi)| format!("{quoi} : {n}"))
        .collect();
    match repris.is_empty() {
        true => println!("Rien à reprendre dans « {} ».", source.display()),
        false => println!("Repris dans {out} — {}", repris.join(", ")),
    }
    Ok(())
}

/// Le chemin complet d'un dossier donné par la personne. Un « . » envoyé tel
/// quel désignerait le dossier courant du *service*.
fn chemin_complet(chemin: &str) -> std::io::Result<String> {
    let complet = std::fs::canonicalize(chemin)?;
    let complet = complet.to_string_lossy();
    Ok(complet.trim_start_matches(r"\\?\").replace('\\', "/"))
}

/// Dire ce qui manque avec les mots de la commande, plutôt que ceux de
/// l'interface de programmation.
fn introuvable(e: SdkError, quoi: &str) -> anyhow::Error {
    match e {
        SdkError::Api {
            status: 400 | 404, ..
        } => anyhow::anyhow!("{quoi} : introuvable."),
        autre => autre.into(),
    }
}
