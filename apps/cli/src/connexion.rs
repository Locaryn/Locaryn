//! Joindre le service : celui de ce poste, démarré au besoin, ou un serveur.

use crate::ecran::service::Poste;
use crate::options::Cible;
use crate::service_local;
use locaryn_sdk::LocarynClient;
use std::io::{IsTerminal as _, Write as _};
use std::path::PathBuf;
use std::time::Duration;

/// Le premier lancement prend quelques secondes : le dire plutôt que laisser
/// une fenêtre vide.
const DEMARRAGE: &str = "Démarrage du service Locaryn…";

/// Une ligne provisoire, que la suivante recouvre. Rien si personne ne regarde.
fn annoncer(texte: &str) {
    let mut sortie = std::io::stderr();
    if sortie.is_terminal() {
        // Un message d'attente perdu n'empêche rien.
        let _ = write!(sortie, "\r{texte}\r").and_then(|()| sortie.flush());
    }
}

/// Préparer le client, sans encore exiger une réponse.
pub async fn preparer(cible: Cible) -> anyhow::Result<Poste> {
    let cfg = locaryn_config::load(None)?;
    // La cible est ce poste quand rien d'autre n'est désigné : le service
    // local peut alors être démarré à la volée.
    let local = cible.server.is_none() && LocarynClient::stored_session().is_none();
    let (base_url, token) = if let Some(server) = cible.server {
        (server, cible.token)
    } else if let Some(stored) = LocarynClient::stored_session() {
        (stored.server_url, cible.token.or(Some(stored.token)))
    } else {
        (cfg.connection.local_url.clone(), cible.token)
    };
    // Le service de ce poste est en mode serveur (l'application de bureau
    // l'expose au réseau) : il demande un compte à chaque requête. Le jeton
    // du poste, écrit dans son dossier de données, en tient lieu ici.
    let token = token.or_else(|| local.then(|| jeton_du_poste(&cfg)).flatten());
    let client = construire(&base_url, token, cible.fingerprint)?;
    let client = match local {
        true => en_https_si_besoin(client).await,
        false => client,
    };
    Ok(Poste { client, local })
}

/// Le port répond, mais pas en HTTP : c'est le mode serveur de l'application,
/// en HTTPS sur le même port. On lui parle en HTTPS (certificat de cette
/// machine) au lieu de lancer un second service — Windows le laissait écouter
/// sur 127.0.0.1 à côté de celui sur 0.0.0.0, et les deux se partageaient les
/// requêtes.
async fn en_https_si_besoin(client: LocarynClient) -> LocarynClient {
    let base_url = client.base_url().to_string();
    if client.health().await.is_ok() || !service_local::port_occupe(&base_url) {
        return client;
    }
    let https = base_url.replacen("http://", "https://", 1);
    match construire(&https, client.token().map(str::to_string), None) {
        Ok(c) if c.health().await.is_ok() => c,
        _ => client,
    }
}

/// Exiger un service qui répond ; sur ce poste, le démarrer. `locaryn` tapé
/// dans un terminal doit ouvrir l'agent, pas expliquer comment le lancer.
pub async fn assurer(poste: &Poste) -> anyhow::Result<()> {
    let client = &poste.client;
    let Err(panne) = client.health().await else {
        return Ok(());
    };
    let base_url = client.base_url();
    if poste.local && !service_local::port_occupe(base_url) && service_local::binaire().is_some() {
        annoncer(DEMARRAGE);
        let fait = service_local::demarrer(client, base_url).await;
        annoncer(&" ".repeat(DEMARRAGE.chars().count()));
        fait?;
        return Ok(());
    }
    if let locaryn_sdk::SdkError::Api {
        status: 401 | 403, ..
    } = panne
    {
        anyhow::bail!(
            "Le serveur {base_url} demande un compte. Donnez un jeton avec --token, ou \
             connectez-vous depuis l'application Locaryn de ce poste."
        );
    }
    anyhow::bail!(
        "Aucun service Locaryn ne répond sur {base_url}.\n\
         Démarrez-le avec `locaryn daemon start`, ou ouvrez l'application Locaryn.\n\
         Pour viser une autre machine : `locaryn --server http://IP:7474`"
    )
}

/// Un client pour `base_url`. En https, le certificat est comparé à une
/// empreinte : celui qu'un serveur Locaryn génère est auto-signé, et aucune
/// autorité publique ne peut s'en porter garante.
fn construire(
    base_url: &str,
    token: Option<String>,
    fingerprint: Option<String>,
) -> anyhow::Result<LocarynClient> {
    if !base_url.starts_with("https://") {
        return Ok(LocarynClient::new(base_url, token)?);
    }
    let est_local = ["://127.0.0.1", "://localhost", "://[::1]"]
        .iter()
        .any(|h| base_url.contains(h));
    let deployee = || {
        locaryn_config::provision::load()
            .ok()
            .flatten()
            .and_then(|p| p.certificate_fingerprint)
    };
    let fingerprint = fingerprint
        .or_else(deployee)
        .or_else(|| est_local.then(empreinte_du_poste).flatten());
    let http = locaryn_sdk::secure_client::build(
        None,
        locaryn_config::provision::autorite_deployee(base_url).as_deref(),
        fingerprint.as_deref(),
        Duration::from_secs(30),
    )
    .map_err(|e| anyhow::anyhow!(e))?;
    Ok(LocarynClient::with_client(base_url, token, http)?)
}

/// L'empreinte du certificat que présente ce serveur, à épingler chez ses
/// clients. Sans elle, il leur faudrait tout refuser ou tout accepter.
pub fn empreinte_du_poste() -> Option<String> {
    let cfg = locaryn_config::load(None).ok()?;
    let donnees = donnees_du_poste(&cfg);
    // Le certificat émis par l'autorité de ce serveur d'abord : c'est celui
    // que présente le mode serveur. L'auto-signé ne sert qu'en son absence —
    // l'épingler à sa place faisait refuser le service de ce poste.
    let (emis, _) = locaryn_config::mtls::server_cert_paths(&donnees);
    let pem = std::fs::read_to_string(emis)
        .or_else(|_| std::fs::read_to_string(donnees.join("tls").join("daemon-cert.pem")))
        .ok()?;
    locaryn_config::provision::certificate_fingerprint(&pem)
}

pub fn donnees_du_poste(cfg: &locaryn_config::Config) -> PathBuf {
    cfg.daemon
        .data_dir
        .clone()
        .unwrap_or_else(locaryn_config::default_data_dir)
}

/// Le jeton que le service de ce poste a écrit en démarrant en mode serveur.
fn jeton_du_poste(cfg: &locaryn_config::Config) -> Option<String> {
    let brut =
        std::fs::read_to_string(locaryn_config::cli_token_file(&donnees_du_poste(cfg))).ok()?;
    let jeton = brut.trim().to_string();
    (!jeton.is_empty()).then_some(jeton)
}
