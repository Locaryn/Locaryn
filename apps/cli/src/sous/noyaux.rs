//! `locaryn cores` : les noyaux alternatifs, que le service supervise.

use super::introuvable;
use crate::options::CoresCmd;
use crate::tableau;
use locaryn_sdk::LocarynClient;
use serde_json::Value;

pub async fn executer(action: CoresCmd, client: &LocarynClient) -> anyhow::Result<()> {
    let nommer = |id: &str| format!("Noyau « {id} »");
    match action {
        CoresCmd::List => lister(client).await,
        CoresCmd::Start { id } => {
            let etat = client.core_start(&id).await;
            dire(&etat.map_err(|e| introuvable(e, &nommer(&id)))?, &id)
        }
        CoresCmd::Stop { id } => {
            let etat = client.core_stop(&id).await;
            dire(&etat.map_err(|e| introuvable(e, &nommer(&id)))?, &id)
        }
    }
}

fn dire(etat: &Value, id: &str) -> anyhow::Result<()> {
    if let Some(e) = panne(etat) {
        anyhow::bail!("Noyau {id} : {e}");
    }
    println!("Noyau {id} : {}", nom_de_l_etat(etat));
    Ok(())
}

fn panne(etat: &Value) -> Option<&str> {
    etat["error"].as_str().filter(|e| !e.is_empty())
}

fn nom_de_l_etat(etat: &Value) -> &str {
    match etat["state"].as_str().unwrap_or("?") {
        "running" => "en marche",
        "stopped" => "arrêté",
        "external" => "lancé hors de Locaryn",
        "error" => "ne répond pas",
        autre => autre,
    }
}

async fn lister(client: &LocarynClient) -> anyhow::Result<()> {
    let noyaux = client.list_cores().await?;
    let noyaux = noyaux.as_array().map_or(&[][..], Vec::as_slice);
    if noyaux.is_empty() {
        println!("Aucun noyau alternatif installé.");
        println!("L'application Locaryn les installe : Réglages, puis Extensions.");
        return Ok(());
    }
    let champ = |r: &Value, nom: &str| r[nom].as_str().unwrap_or("?").to_string();
    let rangs: Vec<Vec<String>> = noyaux
        .iter()
        .map(|r| {
            let etat = match panne(r) {
                Some(e) => format!("{} ({e})", nom_de_l_etat(r)),
                None => nom_de_l_etat(r).to_string(),
            };
            vec![champ(r, "id"), champ(r, "name"), etat]
        })
        .collect();
    tableau::afficher(&["Identifiant", "Nom", "État"], &rangs);
    Ok(())
}
