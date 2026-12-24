//! `locaryn travel`. Le service tient le tunnel : il survit à la commande.

use crate::options::TravelCmd;
use locaryn_sdk::LocarynClient;
use serde_json::Value;

pub async fn executer(action: Option<TravelCmd>, client: &LocarynClient) -> anyhow::Result<()> {
    match action.unwrap_or(TravelCmd::Qr) {
        TravelCmd::On { via } => montrer(
            &client.set_travel(Some(&via)).await?,
            "Scannez ce code avec l'appareil photo du téléphone :",
            "Ce code expire dans 10 minutes. Pour un nouveau : locaryn travel qr",
        ),
        TravelCmd::Off => {
            client.set_travel(None).await?;
            println!("Mode voyage arrêté.");
            println!("Sur le téléphone, scannez le code de retour : locaryn travel home");
            Ok(())
        }
        TravelCmd::Qr => {
            let etat = client.travel_status().await?;
            if etat["active"] != true {
                dire_inactif(&etat);
                return Ok(());
            }
            let via = etat["provider"].as_str().unwrap_or("?");
            montrer(
                &etat,
                &format!("Mode voyage ouvert par {via}. Scannez :"),
                "Ce code expire dans 10 minutes.",
            )
        }
        TravelCmd::Home => montrer(
            &client.travel_home().await?,
            "Scannez pour revenir au réseau local :",
            "À faire une fois rentré ; le téléphone se règle tout seul.",
        ),
    }
}

fn dire_inactif(etat: &Value) {
    match etat["blocker"].as_str() {
        Some(raison) => println!("Mode voyage arrêté : {raison}"),
        None => {
            println!("Mode voyage arrêté.");
            println!("Pour l'ouvrir : locaryn travel on");
        }
    }
}

/// Le code à scanner, ce qu'il fait au-dessus, sa durée en dessous.
fn montrer(reponse: &Value, titre: &str, pied: &str) -> anyhow::Result<()> {
    let lien = reponse["link"]
        .as_str()
        .ok_or_else(|| anyhow::anyhow!("Le service n'a donné aucun lien."))?;
    let code = locaryn_travel::qr::terminal(lien).map_err(|e| anyhow::anyhow!("{e}"))?;
    println!("\n  {titre}\n");
    for ligne in code.lines() {
        println!("  {ligne}");
    }
    println!("\n  {pied}\n");
    Ok(())
}
