//! `locaryn plugin`. Le service tient le registre, comme pour l'application.

use super::{chemin_complet, introuvable};
use crate::options::PluginCmd;
use crate::tableau;
use locaryn_sdk::LocarynClient;
use serde_json::Value;

pub async fn executer(action: PluginCmd, client: &LocarynClient) -> anyhow::Result<()> {
    match action {
        PluginCmd::Install { path, scope } => installer(&path, &scope, client).await,
        PluginCmd::List => lister(client).await,
        PluginCmd::Enable { name } => activer(&name, true, client).await,
        PluginCmd::Disable { name } => activer(&name, false, client).await,
        PluginCmd::Remove { name } => {
            client
                .remove_extension(&name)
                .await
                .map_err(|e| introuvable(e, &nommer(&name)))?;
            println!("{name} : retirée");
            Ok(())
        }
        PluginCmd::Permissions { name } => montrer_les_permissions(&name, client).await,
        PluginCmd::Grant { name, permissions } => accorder(&name, permissions, client).await,
        PluginCmd::Reload => {
            let out = client.reload_extensions().await?;
            let n = out["results"].as_array().map_or(0, Vec::len);
            println!("Extensions relues : {n}");
            Ok(())
        }
    }
}

fn nommer(nom: &str) -> String {
    format!("Extension « {nom} »")
}

async fn installer(source: &str, portee: &str, client: &LocarynClient) -> anyhow::Result<()> {
    // Pas un dossier d'ici : c'est un nom du catalogue, `propriétaire/dépôt`.
    let source = chemin_complet(source).unwrap_or_else(|_| source.to_string());
    let ext = client.install_extension(&source, portee).await?;
    let nom = ext["name"].as_str().unwrap_or("extension");
    println!(
        "Installée : {nom} {}",
        ext["version"].as_str().unwrap_or("?")
    );
    let apports: Vec<&str> = ext["capabilities"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    if !apports.is_empty() {
        println!("Apporte : {}", apports.join(", "));
    }
    let en_attente = ext["permissions"]
        .as_array()
        .map_or(0, |a| a.iter().filter(|p| p["granted"] != true).count());
    if en_attente > 0 {
        println!(
            "Permissions en attente : {en_attente}. Pour les accorder : locaryn plugin grant {nom}"
        );
    }
    Ok(())
}

async fn lister(client: &LocarynClient) -> anyhow::Result<()> {
    let rangs: Vec<Vec<String>> = client
        .list_extensions()
        .await?
        .into_iter()
        .map(|e| {
            let etat = if e.enabled { "active" } else { "inactive" };
            vec![e.name, e.version, etat.into(), e.capabilities.join(", ")]
        })
        .collect();
    if rangs.is_empty() {
        println!("Aucune extension installée.");
        return Ok(());
    }
    tableau::afficher(&["Nom", "Version", "État", "Apporte"], &rangs);
    Ok(())
}

async fn activer(nom: &str, oui: bool, client: &LocarynClient) -> anyhow::Result<()> {
    client
        .set_extension_enabled(nom, oui)
        .await
        .map_err(|e| introuvable(e, &nommer(nom)))?;
    println!("{nom} : {}", if oui { "activée" } else { "désactivée" });
    Ok(())
}

/// Ce qu'une extension demande (avec sa raison), et ce qui lui est accordé.
struct Permissions {
    demandees: Vec<(String, String)>,
    accordees: Vec<String>,
}

async fn lire_les_permissions(nom: &str, client: &LocarynClient) -> anyhow::Result<Permissions> {
    let v = client
        .get_extension_permissions(nom)
        .await
        .map_err(|e| introuvable(e, &nommer(nom)))?;
    Ok(extraire(&v))
}

/// L'interface rend les noms sous leur forme Rust (`FilesRead`) et les attend
/// sous l'autre (`files.read`).
fn extraire(v: &Value) -> Permissions {
    fn forme(nom: &str) -> String {
        match nom {
            "FilesRead" => "files.read".into(),
            "FilesWrite" => "files.write".into(),
            autre => autre.to_lowercase(),
        }
    }
    let champ = |cle: &str| v["permissions"][cle].as_array().into_iter().flatten();
    Permissions {
        demandees: champ("requested")
            .filter_map(|r| {
                let raison = r["reason"].as_str().unwrap_or("").to_string();
                Some((forme(r["permission"].as_str()?), raison))
            })
            .collect(),
        accordees: champ("granted")
            .filter_map(|g| g["permission"].as_str().or_else(|| g.as_str()).map(forme))
            .collect(),
    }
}

async fn montrer_les_permissions(nom: &str, client: &LocarynClient) -> anyhow::Result<()> {
    let p = lire_les_permissions(nom, client).await?;
    if p.demandees.is_empty() {
        println!("{nom} ne demande aucune permission.");
        return Ok(());
    }
    let rangs: Vec<Vec<String>> = p
        .demandees
        .into_iter()
        .map(|(permission, raison)| {
            let accordee = p.accordees.contains(&permission);
            let etat = if accordee { "accordée" } else { "en attente" };
            vec![permission, etat.into(), raison]
        })
        .collect();
    tableau::afficher(&["Permission", "État", "Pourquoi"], &rangs);
    Ok(())
}

async fn accorder(nom: &str, voulues: Vec<String>, client: &LocarynClient) -> anyhow::Result<()> {
    let voulues = match voulues.is_empty() {
        true => {
            let p = lire_les_permissions(nom, client).await?;
            p.demandees.into_iter().map(|(p, _)| p).collect()
        }
        false => voulues,
    };
    for permission in &voulues {
        client
            .set_extension_permission(nom, permission, true)
            .await
            .map_err(|e| introuvable(e, &format!("{}, ou permission {permission}", nommer(nom))))?;
        println!("{nom} : {permission} accordée");
    }
    if voulues.is_empty() {
        println!("{nom} : rien à accorder.");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::extraire;
    use serde_json::json;

    #[test]
    fn les_permissions_se_lisent_sous_leurs_deux_formes() {
        let p = extraire(&json!({ "permissions": {
            "requested": [{ "permission": "FilesRead", "reason": "lire" }, { "permission": "Mcp" }],
            "granted": ["FilesRead", { "permission": "Network" }],
        }}));
        assert_eq!(p.demandees[0], ("files.read".into(), "lire".into()));
        assert_eq!(p.demandees[1].0, "mcp");
        assert_eq!(p.accordees, ["files.read", "network"]);
    }
}
