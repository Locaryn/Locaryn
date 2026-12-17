//! Le secret de l'hôte, côté application : ce qui prouve au service de cette
//! machine que la requête vient d'ici (voir `hote` dans le service).
//!
//! Le service l'écrit à chaque démarrage dans son dossier de données, lisible
//! du seul compte de la personne. Sans lui, un service exposé au réseau
//! refusait l'application elle-même : écran d'appairage bloqué sur « En
//! attente du scan… », mode Remote et QR de connexion en 401.

const EN_TETE: &str = "x-locaryn-host";

fn secret() -> Option<String> {
    let dossier = locaryn_config::load(None)
        .ok()
        .and_then(|c| c.daemon.data_dir)
        .unwrap_or_else(locaryn_config::default_data_dir);
    std::fs::read_to_string(dossier.join("host.token"))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

/// Joindre le secret de l'hôte à une requête vers le service de cette machine.
pub trait AvecHote {
    fn hote(self) -> Self;
}

impl AvecHote for reqwest::RequestBuilder {
    fn hote(self) -> Self {
        match secret() {
            Some(s) => self.header(EN_TETE, s),
            None => self,
        }
    }
}
