//! Le projet où l'on travaille : celui du dossier courant.

use locaryn_sdk::LocarynClient;
use locaryn_shared_types::{Project, TrustLevel};

/// Le conteneur des conversations sans projet. Son chemin est une marque, pas
/// un dossier : le moteur reste alors en simple conversation.
const LIBRE: &str = "__locaryn_free_chats__";

/// Le projet qui couvre le dossier courant, créé au besoin.
pub async fn du_dossier(client: &LocarynClient) -> anyhow::Result<Project> {
    let ici = std::env::current_dir()?;
    let chemin = ici.to_string_lossy().replace('\\', "/");
    let projets = client.list_projects().await?;
    if let Some(p) = couvrant(&projets, &chemin) {
        return Ok(p.clone());
    }
    let nom = ici
        .file_name()
        .map_or_else(|| "projet".into(), |n| n.to_string_lossy());
    // Un service plus ancien n'expose pas ce réglage : la prudence l'emporte.
    let permission = client
        .permission_par_defaut()
        .await
        .unwrap_or(TrustLevel::Untrusted);
    Ok(client.create_project(&chemin, &nom, permission).await?)
}

/// Le plus long chemin l'emporte : un projet imbriqué prime sur son parent.
fn couvrant<'a>(projets: &'a [Project], ici: &str) -> Option<&'a Project> {
    projets
        .iter()
        .filter(|p| {
            let racine = p.path.replace('\\', "/");
            let racine = racine.trim_end_matches('/');
            commence_par(ici, racine)
        })
        .max_by_key(|p| p.path.len())
}

/// `ici` est-il dans `racine` ? Windows ne distingue pas les majuscules :
/// `d:\projet` et `D:\Projet` sont le même dossier.
fn commence_par(ici: &str, racine: &str) -> bool {
    let (ici, racine) = match cfg!(windows) {
        true => (ici.to_lowercase(), racine.to_lowercase()),
        false => (ici.to_string(), racine.to_string()),
    };
    ici.strip_prefix(&racine)
        .is_some_and(|reste| reste.is_empty() || reste.starts_with('/'))
}

/// Le projet des conversations sans accès aux fichiers.
pub async fn libre(client: &LocarynClient) -> anyhow::Result<Project> {
    let projets = client.list_projects().await?;
    match projets.into_iter().find(est_libre) {
        Some(p) => Ok(p),
        None => Ok(client
            .create_project(LIBRE, "Conversations libres", TrustLevel::Sandbox)
            .await?),
    }
}

pub fn est_libre(p: &Project) -> bool {
    p.path == LIBRE
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn un_dossier_voisin_n_est_pas_dedans() {
        assert!(commence_par("/a/projet/src", "/a/projet"));
        assert!(commence_par("/a/projet", "/a/projet"));
        assert!(!commence_par("/a/projet-2", "/a/projet"));
        assert_eq!(commence_par("d:/A/b", "D:/a"), cfg!(windows));
    }
}
