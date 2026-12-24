//! `locaryn mcp`.
//!
//! Le registre se lit et s'écrit ici même, dans le fichier que l'application
//! utilise : il sert donc sur une machine où le service ne tourne pas. Seuls
//! le démarrage et l'arrêt passent par lui — un serveur est un processus
//! enfant, il partirait avec cette commande.

use super::introuvable;
use crate::options::McpCmd;
use crate::tableau;
use locaryn_mcp::{build_client, McpConfig, McpServerEntry, Transport};
use locaryn_sdk::LocarynClient;
use std::path::{Path, PathBuf};

pub async fn executer(action: McpCmd, client: &LocarynClient) -> anyhow::Result<()> {
    let nommer = |nom: &str| format!("Serveur « {nom} »");
    let fichier = locaryn_mcp::config_path(locaryn_shared_types::ExtensionScope::Global, None);
    match action {
        McpCmd::List => lister(&fichier),
        McpCmd::Add { name, target, auto } => ajouter(&fichier, name, &target, auto),
        McpCmd::Remove { name } => {
            let mut cfg = lire(&fichier)?;
            anyhow::ensure!(cfg.mcp_servers.remove(&name).is_some(), inconnu(&name));
            cfg.save(&fichier)?;
            println!("« {name} » retiré.");
            Ok(())
        }
        McpCmd::Test { name } => essayer(&fichier, &name).await,
        McpCmd::Start { name } => {
            let fait = client.start_mcp(&name).await;
            fait.map_err(|e| introuvable(e, &nommer(&name)))?;
            println!("« {name} » démarré.");
            Ok(())
        }
        McpCmd::Stop { name } => {
            let fait = client.stop_mcp(&name).await;
            fait.map_err(|e| introuvable(e, &nommer(&name)))?;
            println!("« {name} » arrêté.");
            Ok(())
        }
    }
}

fn inconnu(nom: &str) -> String {
    format!("« {nom} » n'est pas enregistré. `locaryn mcp list` montre ceux qui le sont.")
}

/// Un fichier absent est un registre vide ; un fichier illisible, une panne :
/// le prendre pour vide l'écraserait au premier ajout.
fn lire(fichier: &Path) -> anyhow::Result<McpConfig> {
    if !fichier.exists() {
        return Ok(McpConfig::default());
    }
    McpConfig::load(fichier).map_err(|e| anyhow::anyhow!("{} illisible : {e}", fichier.display()))
}

fn cible(e: &McpServerEntry) -> String {
    match e.transport {
        Transport::Stdio => e
            .command
            .iter()
            .chain(&e.args)
            .map(String::as_str)
            .collect::<Vec<_>>()
            .join(" "),
        Transport::Http => e.url.clone().unwrap_or_default(),
    }
}

fn lister(fichier: &PathBuf) -> anyhow::Result<()> {
    let cfg = lire(fichier)?;
    if cfg.mcp_servers.is_empty() {
        println!("Aucun serveur MCP enregistré. Pour en ajouter un :");
        println!("  locaryn mcp add fichiers \"npx -y @modelcontextprotocol/server-filesystem .\"");
        return Ok(());
    }
    let mut rangs: Vec<Vec<String>> = cfg
        .mcp_servers
        .iter()
        .map(|(nom, e)| {
            let auto = if e.auto_start { "oui" } else { "non" };
            vec![nom.clone(), auto.into(), cible(e)]
        })
        .collect();
    rangs.sort();
    tableau::afficher(&["Nom", "Au démarrage", "Cible"], &rangs);
    println!("\nFichier : {}", fichier.display());
    Ok(())
}

fn ajouter(fichier: &Path, nom: String, cible: &str, auto: bool) -> anyhow::Result<()> {
    let permis = |c: char| c.is_ascii_alphanumeric() || c == '-' || c == '_';
    anyhow::ensure!(
        !nom.is_empty() && nom.chars().all(permis),
        "Le nom préfixe les outils que voit le modèle : lettres sans accent, chiffres, « - » et « _ » seulement."
    );
    let mut cfg = lire(fichier)?;
    anyhow::ensure!(
        !cfg.mcp_servers.contains_key(&nom),
        "« {nom} » existe déjà."
    );
    cfg.mcp_servers.insert(nom.clone(), entree(cible, auto)?);
    if let Some(dossier) = fichier.parent() {
        std::fs::create_dir_all(dossier)?;
    }
    cfg.save(fichier)?;
    println!("« {nom} » enregistré dans {}", fichier.display());
    println!("Pour le vérifier : locaryn mcp test {nom}");
    Ok(())
}

fn entree(cible: &str, auto_start: bool) -> anyhow::Result<McpServerEntry> {
    let en_ligne = cible.starts_with("http://") || cible.starts_with("https://");
    let mut mots = cible.split_whitespace().map(str::to_string);
    let commande = (!en_ligne).then(|| mots.next()).flatten();
    anyhow::ensure!(
        en_ligne || commande.is_some(),
        "Il manque la commande à lancer."
    );
    Ok(McpServerEntry {
        command: commande,
        args: if en_ligne { Vec::new() } else { mots.collect() },
        env: Default::default(),
        url: en_ligne.then(|| cible.to_string()),
        headers: Default::default(),
        transport: if en_ligne {
            Transport::Http
        } else {
            Transport::Stdio
        },
        auto_start,
        scope: None,
        owner: None,
        disabled_tools: Vec::new(),
    })
}

async fn essayer(fichier: &Path, nom: &str) -> anyhow::Result<()> {
    let cfg = lire(fichier)?;
    let entree = cfg
        .mcp_servers
        .get(nom)
        .ok_or_else(|| anyhow::anyhow!(inconnu(nom)))?;
    let serveur = build_client(entree);
    let offre = serveur.discover().await;
    if let Err(e) = serveur.shutdown().await {
        tracing::warn!(error = %e, "serveur MCP mal arrêté");
    }
    let offre = offre.map_err(|e| anyhow::anyhow!("« {nom} » n'a pas répondu : {e}"))?;
    if offre.tools.is_empty() {
        println!("« {nom} » répond, mais n'annonce aucun outil.");
    } else {
        let rangs: Vec<Vec<String>> = offre
            .tools
            .iter()
            .map(|t| {
                let dit = t.description.as_deref().unwrap_or("");
                vec![t.name.clone(), dit.lines().next().unwrap_or("").to_string()]
            })
            .collect();
        tableau::afficher(&["Outil", "Ce qu'il fait"], &rangs);
    }
    if !offre.resources.is_empty() {
        println!("Ressources : {}", offre.resources.len());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{cible, entree};

    #[test]
    fn une_cible_est_une_commande_ou_une_adresse() {
        let e = entree("npx -y serveur .", false).expect("commande");
        assert_eq!((e.command.as_deref(), e.args.len()), (Some("npx"), 3));
        assert_eq!(cible(&e), "npx -y serveur .");
        let e = entree("https://exemple.fr/mcp", true).expect("adresse");
        assert_eq!(cible(&e), "https://exemple.fr/mcp");
        assert!(entree("  ", false).is_err());
    }
}
