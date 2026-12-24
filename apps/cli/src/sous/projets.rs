//! `locaryn projects` et `locaryn sessions`.

use super::{chemin_complet, introuvable};
use crate::ecran::composition::nom_de_permission;
use crate::ecran::service::{conversations as lister, quand, Poste};
use crate::options::{lire_la_permission, ProjectsCmd, SessionsCmd};
use crate::{projet, tableau};
use locaryn_sdk::LocarynClient;

pub async fn projets(action: ProjectsCmd, client: &LocarynClient) -> anyhow::Result<()> {
    match action {
        ProjectsCmd::List => {
            let rangs: Vec<Vec<String>> = client
                .list_projects()
                .await?
                .into_iter()
                .filter(|p| !projet::est_libre(p))
                .map(|p| vec![p.name, nom_de_permission(p.trust_level).into(), p.path])
                .collect();
            if rangs.is_empty() {
                println!("Aucun projet. `locaryn` en crée un dans le dossier où vous l'ouvrez.");
                return Ok(());
            }
            tableau::afficher(&["Nom", "Permission", "Dossier"], &rangs);
        }
        ProjectsCmd::Add { path, trust } => {
            let complet = chemin_complet(&path)
                .map_err(|e| anyhow::anyhow!("Dossier introuvable : {path} ({e})"))?;
            let permission = match trust {
                Some(t) => t,
                None => client.permission_par_defaut().await?,
            };
            let nom = complet
                .rsplit('/')
                .find(|n| !n.is_empty())
                .unwrap_or("projet");
            let p = client.create_project(&complet, nom, permission).await?;
            println!(
                "Projet ajouté : {} ({})",
                p.name,
                nom_de_permission(p.trust_level)
            );
        }
    }
    Ok(())
}

pub async fn conversations(action: SessionsCmd, poste: &Poste) -> anyhow::Result<()> {
    let client = &poste.client;
    match action {
        SessionsCmd::List => {
            let ici = projet::du_dossier(client).await?;
            let rangs: Vec<Vec<String>> = lister(poste, &ici.id.to_string())
                .await?
                .into_iter()
                .map(|s| {
                    let titre = s.title.unwrap_or_else(|| "Sans titre".into());
                    vec![
                        s.id.to_string(),
                        s.last_message_at.map(quand).unwrap_or_default(),
                        titre,
                    ]
                })
                .collect();
            if rangs.is_empty() {
                println!("Aucune conversation dans {}.", ici.name);
                return Ok(());
            }
            tableau::afficher(&["Identifiant", "Dernier message", "Titre"], &rangs);
            println!("\nPour en reprendre une : locaryn --resume IDENTIFIANT");
        }
        SessionsCmd::Trust { session, level } => {
            let permission = match level.to_lowercase().as_str() {
                "projet" | "inherit" => None,
                autre => Some(lire_la_permission(autre).map_err(|e| anyhow::anyhow!(e))?),
            };
            client
                .set_session_trust(&session, permission)
                .await
                .map_err(|e| introuvable(e, &format!("Conversation {session}")))?;
            let effective = client.permission(&session).await?;
            println!(
                "Permission de la conversation : {}",
                nom_de_permission(effective)
            );
        }
        SessionsCmd::New { core } => {
            let ici = projet::du_dossier(client).await?;
            let s = client
                .create_session_with_core(&ici.id.to_string(), core.as_deref())
                .await?;
            println!("Conversation créée dans {} : {}", ici.name, s.id);
            println!("Pour l'ouvrir : locaryn --resume {}", s.id);
        }
    }
    Ok(())
}
