//! `locaryn provider` : les moteurs qui servent les modèles.

use crate::options::ProviderCmd;
use crate::tableau;
use locaryn_sdk::LocarynClient;
use locaryn_shared_types::{ConnectionMode, ProviderEngine, ProviderKind};
use serde_json::Value;
use std::io::{IsTerminal as _, Write as _};
use std::sync::atomic::{AtomicU64, Ordering};

pub async fn executer(action: ProviderCmd, client: &LocarynClient) -> anyhow::Result<()> {
    match action {
        ProviderCmd::List => lister(client).await,
        ProviderCmd::Use { target } => choisir(&target, client).await,
        ProviderCmd::Health { id } => verifier(&id, client).await,
        ProviderCmd::Install => installer().await,
        ProviderCmd::Start { engine, model } => {
            let out = client
                .start_local(lire_le_moteur(&engine)?, model.as_deref())
                .await?;
            let nom = out["engine"].as_str().unwrap_or(&engine);
            println!(
                "{nom} démarré sur {}",
                out["endpoint"].as_str().unwrap_or("?")
            );
            Ok(())
        }
    }
}

fn origine(k: ProviderKind) -> &'static str {
    match k {
        ProviderKind::Local => "ce poste",
        ProviderKind::Remote => "distant",
    }
}

async fn lister(client: &LocarynClient) -> anyhow::Result<()> {
    let rangs: Vec<Vec<String>> = client
        .list_providers()
        .await?
        .into_iter()
        .map(|p| {
            vec![
                p.engine.as_token(),
                origine(p.kind).into(),
                if p.is_active { "oui" } else { "non" }.into(),
                p.model.unwrap_or_else(|| "aucun".into()),
                p.endpoint,
            ]
        })
        .collect();
    if rangs.is_empty() {
        println!("Aucun moteur. `locaryn provider install` installe celui de ce poste.");
        return Ok(());
    }
    tableau::afficher(&["Moteur", "Où", "Actif", "Modèle", "Adresse"], &rangs);
    Ok(())
}

async fn choisir(cible: &str, client: &LocarynClient) -> anyhow::Result<()> {
    let mode = match cible {
        "auto" => ConnectionMode::Auto,
        "local" => ConnectionMode::Local,
        "remote" | "distant" => ConnectionMode::Remote,
        _ => anyhow::bail!("Mode inconnu : {cible} (attendu : auto, local ou distant)"),
    };
    let p = client.switch_provider(mode).await?;
    println!(
        "Moteur actif : {} ({})",
        p.engine.as_token(),
        origine(p.kind)
    );
    Ok(())
}

async fn verifier(filtre: &str, client: &LocarynClient) -> anyhow::Result<()> {
    let etat = client.supervisor_status().await?;
    let champ = |r: &Value, nom: &str| r[nom].as_str().unwrap_or("?").to_string();
    let rangs: Vec<Vec<String>> = etat
        .as_array()
        .into_iter()
        .flatten()
        .filter(|r| r["engine"].as_str().unwrap_or("").contains(filtre))
        .map(|r| {
            vec![
                champ(r, "engine"),
                if r["healthy"] == true {
                    "répond"
                } else {
                    "muet"
                }
                .into(),
                if r["child_alive"] == true {
                    "Locaryn"
                } else {
                    "ailleurs"
                }
                .into(),
                champ(r, "endpoint"),
            ]
        })
        .collect();
    if rangs.is_empty() {
        println!("Aucun moteur ne correspond à « {filtre} ».");
        return Ok(());
    }
    tableau::afficher(&["Moteur", "État", "Lancé par", "Adresse"], &rangs);
    Ok(())
}

async fn installer() -> anyhow::Result<()> {
    println!("Téléchargement du moteur local (llama.cpp)…");
    let sur_place = std::io::stdout().is_terminal();
    let dernier = AtomicU64::new(u64::MAX);
    let avancer = |fait: u64, total: u64| {
        let Some(pour_cent) = (fait * 100).checked_div(total) else {
            return;
        };
        // Sur place dans un terminal ; une ligne tous les dix pour cent ailleurs.
        let palier = if sur_place {
            pour_cent
        } else {
            pour_cent / 10 * 10
        };
        if dernier.swap(palier, Ordering::Relaxed) == palier {
            return;
        }
        let ligne = format!("  {palier} % de {} Mo", total / 1_048_576);
        if sur_place {
            print!("\r{ligne}");
            if let Err(e) = std::io::stdout().flush() {
                tracing::debug!(error = %e, "avancement non affiché");
            }
        } else {
            println!("{ligne}");
        }
    };
    let chemin =
        locaryn_provider_supervisor::runtime_install::install_llama_runtime(Some(&avancer)).await?;
    if sur_place {
        println!();
    }
    println!("Moteur installé : {}", chemin.display());
    println!("Il démarrera tout seul à la prochaine conversation.");
    Ok(())
}

/// La table des noms vit dans `shared-types` : la recopier ici a déjà donné
/// un terminal qui acceptait des moteurs inconnus de l'application.
fn lire_le_moteur(s: &str) -> anyhow::Result<ProviderEngine> {
    ProviderEngine::from_token(s).ok_or_else(|| {
        anyhow::anyhow!(
            "Moteur inconnu : {s} (attendu : llama_cpp, lmstudio, vllm, open_ai_compat, airllm, \
             ou ext:<id> pour celui d'une extension)"
        )
    })
}
