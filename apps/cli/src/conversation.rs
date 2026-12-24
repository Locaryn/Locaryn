//! Ouvrir une conversation : dans l'interface, ou en texte simple.

use crate::ecran::service::{charger, Poste, Reprise};
use crate::options::Conversation;
use crate::{ecran, projet, simple};
use std::io::IsTerminal as _;

/// Ouvrir l'agent (`agentic`) ou une simple conversation.
pub async fn ouvrir(poste: Poste, options: Conversation, agentic: bool) -> anyhow::Result<()> {
    let client = &poste.client;
    let projet = match agentic {
        true => projet::du_dossier(client).await?,
        false => projet::libre(client).await?,
    };
    let id = match (&options.reprendre, options.continuer) {
        (Some(id), _) => Some(id.clone()),
        (None, true) => Some(derniere(&poste, &projet.id.to_string()).await?),
        (None, false) => None,
    };
    let reprise = match id {
        Some(id) => Some(relire(&poste, &id).await?),
        None => None,
    };
    let projet_id = match &reprise {
        Some(r) => r.session.project_id.to_string(),
        None => projet.id.to_string(),
    };
    let depart = ecran::Depart {
        projet: projet_id,
        dossier: projet.path.clone(),
        agentic,
        permission: options.permission.or(Some(projet.trust_level)),
        reprise,
        accepte: options.accepter,
        message: None,
        permission_demandee: options.permission,
    };
    let terminal = std::io::stdout().is_terminal() && std::io::stdin().is_terminal();
    if options.demande.is_some() || options.plain || !terminal {
        return simple::converser(&poste, depart, options.demande).await;
    }
    if let Some(id) = ecran::converser(poste, depart).await? {
        let chat = if agentic { "" } else { "chat " };
        println!("\nPour reprendre : locaryn {chat}--resume {id}");
    }
    Ok(())
}

async fn relire(poste: &Poste, id: &str) -> anyhow::Result<Reprise> {
    charger(poste, id).await.map_err(|e| {
        anyhow::anyhow!(
            "Conversation {id} illisible : {}",
            ecran::service::expliquer(&e)
        )
    })
}

async fn derniere(poste: &Poste, projet: &str) -> anyhow::Result<String> {
    let sessions = ecran::service::conversations(poste, projet).await?;
    sessions
        .first()
        .map(|s| s.id.to_string())
        .ok_or_else(|| anyhow::anyhow!("Aucune conversation à reprendre dans ce dossier."))
}
