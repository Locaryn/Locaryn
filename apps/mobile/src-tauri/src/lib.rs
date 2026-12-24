//! Locaryn on a phone.
//!
//! A thin client: the models, the accounts and the encryption all live on the
//! machine at the other end. What is here is a conversation view, a sign-in,
//! and the pairing flow that lets the address change without the user ever
//! seeing one.
//!
//! It shares the Rust that matters — `locaryn-travel` verifies scanned codes
//! here exactly as it signs them on the server, so the two cannot drift apart.

mod pairing;
mod servers;
mod update;

use futures::StreamExt as _;
use locaryn_shared_types::base64_encode;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
pub struct MobileStatus {
    /// Son identité : deux serveurs peuvent porter le même nom.
    pub server_key: Option<String>,
    /// Name of the server in use, if any is registered.
    pub server_name: Option<String>,
    pub travelling: bool,
    /// Whether someone is signed in on this phone.
    pub signed_in: bool,
    /// How many servers this phone knows.
    pub servers: usize,
}

pub(crate) fn session_path() -> std::path::PathBuf {
    locaryn_config::default_data_dir().join("mobile-session.json")
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct Session {
    pub(crate) key_id: String,
    pub(crate) username: String,
    pub(crate) token: String,
}

/// Ce que les extensions actives du serveur apportent.
///
/// Le téléphone n'héberge rien : c'est le serveur qui dit ce qu'il sait faire.
/// Installer la génération d'images là-bas fait apparaître le Studio ici, la
/// retirer le fait disparaître.
#[tauri::command]
async fn server_capabilities() -> Vec<String> {
    // Au lancement : un appareil appairé avant le port Internet va chercher
    // son certificat, sans rien bloquer.
    tauri::async_runtime::spawn(pairing::assurer_identite());
    let store = servers::load();
    let Some(server) = store.active_server() else {
        return Vec::new();
    };
    // `current_url` suit le mode voyage : c'est l'adresse par laquelle le
    // téléphone joint effectivement le serveur en ce moment.
    let url = format!("{}/v1/extensions", server.current_url.trim_end_matches('/'));
    let Ok(client) = client_for(server) else {
        return Vec::new();
    };
    let Ok(resp) = client.get(url).send().await else {
        return Vec::new();
    };
    let Ok(list) = resp.json::<Vec<serde_json::Value>>().await else {
        return Vec::new();
    };
    let mut caps: Vec<String> = list
        .iter()
        .filter(|e| e["enabled"] == true)
        .filter_map(|e| e["capabilities"].as_array())
        .flatten()
        .filter_map(|c| c.as_str().map(str::to_string))
        .collect();
    caps.sort();
    caps.dedup();
    caps
}

/// La liste canonique des capacités du serveur, telle que ce build la
/// reconnaît. La récupérer ici permet au téléphone d'afficher les labels du
/// serveur sans être recompilé quand de nouvelles capacités sont ajoutées.
#[tauri::command]
async fn list_capabilities() -> Vec<locaryn_shared_types::capabilities::Capability> {
    let store = servers::load();
    let Some(server) = store.active_server() else {
        return Vec::new();
    };
    let url = format!(
        "{}/v1/capabilities",
        server.current_url.trim_end_matches('/')
    );
    let Ok(client) = client_for(server) else {
        return Vec::new();
    };
    let Ok(resp) = client.get(url).send().await else {
        return Vec::new();
    };
    resp.json::<Vec<locaryn_shared_types::capabilities::Capability>>()
        .await
        .unwrap_or_default()
}

#[tauri::command]
fn status() -> MobileStatus {
    let store = servers::load();
    let active = store.active_server();
    MobileStatus {
        server_key: store.active.clone(),
        server_name: active.map(|s| s.name.clone()),
        travelling: active.is_some_and(|s| s.travelling),
        signed_in: session_ouverte(&store),
        servers: store.servers.len(),
    }
}

/// Une session est ouverte sur le serveur actif, et pas sur un autre : après
/// un changement de serveur, celle d'avant ne vaut rien ici.
fn session_ouverte(store: &servers::Store) -> bool {
    let session = std::fs::read_to_string(session_path())
        .ok()
        .and_then(|brut| serde_json::from_str::<Session>(&brut).ok());
    session.is_some_and(|s| store.active.as_deref() == Some(s.key_id.as_str()))
}

/// Un serveur que ce téléphone connaît, tel que l'écran de choix le montre.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
pub struct ServeurConnu {
    pub key_id: String,
    pub name: String,
    /// L'adresse du réseau local, sans schéma : elle départage deux serveurs
    /// du même nom.
    pub address: String,
    pub active: bool,
}

/// Les serveurs déjà enregistrés, pour revenir à l'un d'eux sans le rescanner.
#[tauri::command]
fn known_servers() -> Vec<ServeurConnu> {
    let store = servers::load();
    let adresse = |url: &str| {
        url.trim_start_matches("https://")
            .trim_start_matches("http://")
            .trim_end_matches('/')
            .to_string()
    };
    store
        .servers
        .iter()
        .map(|s| ServeurConnu {
            key_id: s.key_id.clone(),
            name: s.name.clone(),
            address: adresse(&s.home_url),
            active: store.active.as_ref() == Some(&s.key_id),
        })
        .collect()
}

/// Reprendre un serveur déjà enregistré.
#[tauri::command]
fn select_server(key_id: String) -> Result<MobileStatus, String> {
    let mut store = servers::load();
    store.choisir(&key_id)?;
    servers::save(&store)?;
    Ok(status())
}

/// Register a server from the deployment file an administrator produced.
///
/// The phone gets the same file the desktop does, usually by scanning it or
/// receiving it; what matters is that it carries the authority, because that
/// is what makes every later scanned code verifiable.
#[tauri::command]
fn register_server(provisioning_json: String) -> Result<MobileStatus, String> {
    let p: locaryn_config::provision::Provisioning = serde_json::from_str(&provisioning_json)
        .map_err(|_| {
            "Ce fichier n'est pas une configuration Locaryn. Demandez-la à votre \
             administrateur."
                .to_string()
        })?;

    let authority = p
        .authority_pem
        .clone()
        .filter(|a| a.contains("BEGIN CERTIFICATE"));
    let Some(authority) = authority else {
        return Err(
            "Cette configuration ne contient pas l'autorité du serveur, sans laquelle \
             les codes scannés ne peuvent pas être vérifiés. Regénérez-la avec une \
             version récente de Locaryn."
                .into(),
        );
    };
    let key_id = locaryn_travel::link::key_id(&authority).map_err(|e| e.to_string())?;

    let mut store = servers::load();
    // Scanner un serveur, c'est vouloir s'en servir : il devient le serveur
    // actif. Sans cela, l'appairage qui suit partait vers le précédent.
    store.active = Some(key_id.clone());
    store.upsert(servers::KnownServer {
        key_id,
        name: if p.organisation.trim().is_empty() {
            "Serveur".to_string()
        } else {
            p.organisation.clone()
        },
        // Un code Internet porte aussi l'adresse locale : c'est par elle que
        // le téléphone obtient le certificat qu'exige le port Internet.
        home_url: p
            .local_url
            .clone()
            .filter(|u| !u.trim().is_empty())
            .unwrap_or_else(|| p.server_url.clone()),
        current_url: p.server_url,
        authority_pem: authority,
        travelling: false,
        access_mode: p.access_mode.clone().unwrap_or_default(),
        client_pem: String::new(),
    });
    servers::save(&store)?;
    Ok(status())
}

/// Ce que l'utilisateur a tapé, ramené à l'adresse à essayer.
///
/// On accepte : « 192.168.1.20 », « 192.168.1.20:7474 », « serveur.local »,
/// « https://locaryn.maison:7474/ ».
///
/// HTTPS seulement. Un serveur Locaryn joignable depuis le réseau parle
/// toujours TLS ; essayer `http://` ne servait qu'à un intermédiaire, qui
/// n'avait qu'à faire échouer la négociation pour recevoir le mot de passe
/// en clair.
pub fn normalise_candidates(raw: &str) -> Result<Vec<String>, String> {
    let raw = raw.trim().trim_end_matches('/');
    if raw.is_empty() {
        return Err("Entrez l'adresse du serveur.".into());
    }
    let rest = match raw.split_once("://") {
        Some(("https", rest)) => rest,
        Some(("http", _)) => {
            return Err(
                "Adresse non chiffrée refusée : un serveur Locaryn se joint en \
                 https://. Retirez « http:// » ou remplacez-le par « https:// »."
                    .into(),
            )
        }
        Some(_) => return Err(format!("Adresse inattendue : « {raw} ».")),
        None => raw,
    };
    Ok(vec![format!("https://{}", with_default_port(rest))])
}

fn with_default_port(rest: &str) -> String {
    let rest = rest.trim_end_matches('/');
    let has_port = rest
        .rsplit_once(':')
        .is_some_and(|(_, p)| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit()));
    if has_port {
        rest.to_string()
    } else {
        format!("{rest}:7474")
    }
}

pub fn normalise_address(raw: &str) -> Result<String, String> {
    let candidates = normalise_candidates(raw)?;
    Ok(candidates[0].clone())
}

/// Enregistrer un serveur à partir de son adresse, sans code à scanner.
#[tauri::command]
async fn register_address(address: String) -> Result<MobileStatus, String> {
    let candidates = normalise_candidates(&address)?;

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(6))
        .danger_accept_invalid_certs(true)
        .danger_accept_invalid_hostnames(true)
        .build()
        .map_err(|e| e.to_string())?;

    let mut final_url = None;
    let mut last_err = String::new();

    for url in &candidates {
        match client.get(format!("{url}/v1/info")).send().await {
            Ok(resp) if resp.status().is_success() => {
                if let Ok(info) = resp.json::<serde_json::Value>().await {
                    if info["name"].as_str() == Some("locaryn-daemon") {
                        final_url = Some(url.clone());
                        break;
                    } else {
                        last_err = format!("{url} répond, mais ce n'est pas un serveur Locaryn.");
                    }
                } else {
                    last_err = format!("{url} répond, mais les données reçues sont invalides.");
                }
            }
            Ok(resp) => {
                last_err = format!("{url} a répondu avec le statut {}.", resp.status());
            }
            Err(e) => {
                last_err = format!("Aucune réponse de {url} ({e}).");
            }
        }
    }

    let url = final_url.ok_or_else(|| {
        if last_err.is_empty() {
            "Impossible de joindre le serveur. Vérifiez l'adresse et que le mode serveur est bien actif."
                .to_string()
        } else {
            last_err
        }
    })?;

    // L'autorité du serveur, épinglée dès ce premier contact : les connexions
    // suivantes vérifient la chaîne au lieu d'accepter n'importe quel
    // certificat. Le QR reste la voie sûre — il apporte l'autorité sans
    // passer par le réseau.
    let authority_pem = match client.get(format!("{url}/v1/pairing/ca")).send().await {
        Ok(r) if r.status().is_success() => r
            .text()
            .await
            .ok()
            .filter(|t| t.contains("BEGIN CERTIFICATE"))
            .unwrap_or_default(),
        _ => String::new(),
    };

    let mut serveur = servers::KnownServer {
        key_id: format!("adresse:{url}"),
        name: url
            .trim_start_matches("http://")
            .trim_start_matches("https://")
            .to_string(),
        home_url: url.clone(),
        current_url: url,
        authority_pem,
        travelling: false,
        access_mode: String::new(),
        client_pem: String::new(),
    };
    if !autorite_acceptee(&serveur).await? {
        serveur.authority_pem.clear();
    }

    let mut store = servers::load();
    store.active = Some(serveur.key_id.clone());
    store.upsert(serveur);
    servers::save(&store)?;
    Ok(status())
}

/// L'autorité que ce serveur publie signe-t-elle le certificat qu'il présente ?
///
/// Un service réglé avec son propre certificat, ou placé derrière un proxy
/// TLS, publie quand même son autorité locale : la retenir le rendait
/// injoignable juste après un ajout réussi.
async fn autorite_acceptee(serveur: &servers::KnownServer) -> Result<bool, String> {
    let client = client_for_with(serveur, std::time::Duration::from_secs(6))?;
    let essai = client
        .get(format!("{}/v1/info", serveur.current_url))
        .send()
        .await;
    match essai {
        Err(e) if certificat_refuse(&e) => {
            tracing::warn!(erreur = %e, "autorité du serveur non retenue : elle ne signe pas son certificat");
            Ok(false)
        }
        // Un réseau qui flanche ne dit rien du certificat : on ne renonce pas
        // à le vérifier pour autant.
        Err(e) => {
            tracing::warn!(erreur = %e, "autorité du serveur retenue sans avoir pu l'essayer");
            Ok(true)
        }
        Ok(_) => Ok(true),
    }
}

/// La connexion a-t-elle échoué parce que le certificat du serveur ne convient pas ?
fn certificat_refuse(erreur: &reqwest::Error) -> bool {
    std::iter::successors(Some(erreur as &dyn std::error::Error), |e| e.source())
        .any(|e| e.to_string().contains("invalid peer certificate"))
}

/// Reprendre le serveur déjà connu à une nouvelle adresse, après un échec.
///
/// Le champ peut rester vide : le serveur a peut-être redémarré à la même
/// adresse, et c'est cette adresse-là qu'il faut retenter — pas une que la
/// personne doit retrouver de mémoire. On essaie alors l'adresse courante,
/// puis l'adresse d'origine, chacune dans ses deux variantes de schéma.
#[tauri::command]
async fn reconnect_active_server(address: String) -> Result<MobileStatus, String> {
    let mut store = servers::load();
    let actif = store
        .active
        .clone()
        .ok_or("Aucun serveur enregistré sur cet appareil.")?;
    let Some(serveur) = store.get_mut(&actif) else {
        return Err("Aucun serveur enregistré sur cet appareil.".into());
    };

    // Une adresse tapée prime ; sinon on retente ce qu'on sait déjà.
    let candidates = if address.trim().is_empty() {
        let mut c = Vec::new();
        for url in [&serveur.current_url, &serveur.home_url] {
            let sans_schema = url
                .trim_end_matches('/')
                .strip_prefix("http://")
                .or_else(|| url.trim_end_matches('/').strip_prefix("https://"));
            // HTTPS seulement, même pour une adresse enregistrée en http://
            // par une version antérieure.
            if let Some(rest) = sans_schema {
                c.push(format!("https://{rest}"));
            }
        }
        c.dedup();
        c
    } else {
        normalise_candidates(&address)?
    };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(6))
        .danger_accept_invalid_certs(true)
        .danger_accept_invalid_hostnames(true)
        .build()
        .map_err(|e| e.to_string())?;

    let mut final_url = None;
    for url in &candidates {
        if let Ok(resp) = client.get(format!("{url}/v1/info")).send().await {
            if resp.status().is_success() {
                if let Ok(info) = resp.json::<serde_json::Value>().await {
                    if info["name"].as_str() == Some("locaryn-daemon") {
                        final_url = Some(url.clone());
                        break;
                    }
                }
            }
        }
    }

    let url = final_url.ok_or_else(|| {
        "Aucune réponse valide aux adresses testées. Vérifiez le réseau.".to_string()
    })?;

    serveur.current_url = url.clone();
    if !serveur.travelling {
        serveur.home_url = url;
    }
    servers::save(&store)?;
    Ok(status())
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct DiscoveredServer {
    pub name: String,
    pub url: String,
    pub ip: String,
    pub port: u16,
    pub version: Option<String>,
}

/// Recherche active des serveurs Locaryn sur les sous-réseaux locaux.
#[tauri::command]
async fn discover_servers() -> Vec<DiscoveredServer> {
    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_millis(1500))
        .danger_accept_invalid_certs(true)
        .danger_accept_invalid_hostnames(true)
        .build()
    {
        Ok(c) => c,
        Err(_) => return Vec::new(),
    };

    let mut subnets: Vec<String> = vec![
        "192.168.1".to_string(),
        "192.168.0".to_string(),
        "192.168.2".to_string(),
        "192.168.178".to_string(),
        "10.0.0".to_string(),
        "10.0.1".to_string(),
        "10.1.1".to_string(),
        "172.20.10".to_string(),
        "192.168.43".to_string(),
        "192.168.50".to_string(),
        "192.168.100".to_string(),
        "192.168.86".to_string(),
    ];

    // Détecte automatiquement le sous-réseau réel de l'appareil
    if let Ok(socket) = std::net::UdpSocket::bind("0.0.0.0:0") {
        if socket.connect("8.8.8.8:80").is_ok() {
            if let Ok(local) = socket.local_addr() {
                if let std::net::IpAddr::V4(ipv4) = local.ip() {
                    let oct = ipv4.octets();
                    let prefix = format!("{}.{}.{}", oct[0], oct[1], oct[2]);
                    if !subnets.contains(&prefix) {
                        subnets.insert(0, prefix);
                    }
                }
            }
        }
    }

    let mut ips: Vec<String> = Vec::with_capacity(subnets.len() * 254 + 2);
    ips.push("127.0.0.1".to_string());
    ips.push("localhost".to_string());

    for s in &subnets {
        for i in 1..=254 {
            ips.push(format!("{s}.{i}"));
        }
    }

    use futures::StreamExt;
    let stream = futures::stream::iter(ips.into_iter().map(|ip| {
        let client = client.clone();
        async move {
            for scheme in &["https", "http"] {
                let url = format!("{scheme}://{ip}:7474");
                // Tente d'abord /v1/info
                if let Ok(resp) = client.get(format!("{url}/v1/info")).send().await {
                    if resp.status().is_success() {
                        if let Ok(info) = resp.json::<serde_json::Value>().await {
                            if info["name"].as_str() == Some("locaryn-daemon") {
                                let version = info["version"].as_str().map(str::to_string);
                                return Some(DiscoveredServer {
                                    name: "Serveur Locaryn".to_string(),
                                    url,
                                    ip,
                                    port: 7474,
                                    version,
                                });
                            }
                        }
                    }
                }
                // Secours sur /health si /v1/info est indisponible
                if let Ok(resp) = client.get(format!("{url}/health")).send().await {
                    if resp.status().is_success() {
                        if let Ok(health) = resp.json::<serde_json::Value>().await {
                            if health["status"].as_str() == Some("ok") {
                                let version = health["version"].as_str().map(str::to_string);
                                return Some(DiscoveredServer {
                                    name: "Serveur Locaryn".to_string(),
                                    url,
                                    ip,
                                    port: 7474,
                                    version,
                                });
                            }
                        }
                    }
                }
            }
            None
        }
    }))
    .buffer_unordered(128);

    let results: Vec<Option<DiscoveredServer>> = stream.collect().await;
    let mut discovered: Vec<DiscoveredServer> = results.into_iter().flatten().collect();

    discovered.sort_by(|a, b| a.ip.cmp(&b.ip));
    discovered.dedup_by(|a, b| a.ip == b.ip);
    discovered
}

/// Sign in against whichever address is currently in force.
#[tauri::command]
async fn sign_in(username: String, password: String) -> Result<MobileStatus, String> {
    let mut store = servers::load();
    let actif = store
        .active
        .clone()
        .ok_or("Aucun serveur enregistré sur cet appareil.")?;
    let Some(server) = store.get(&actif).cloned() else {
        return Err("Aucun serveur enregistré sur cet appareil.".into());
    };

    let client = client_for_with(&server, std::time::Duration::from_secs(20))?;

    // L'adresse en vigueur, en HTTPS. Jamais de repli vers http:// : une
    // négociation TLS qu'un intermédiaire fait échouer enverrait sinon le
    // mot de passe en clair, puis tout le trafic.
    let candidate_urls = vec![server.current_url.replacen("http://", "https://", 1)];

    let payload = serde_json::json!({
        "username": username,
        "password": password,
        "label": "téléphone",
    });

    let mut final_resp = None;
    let mut working_url = None;

    for url in candidate_urls {
        let endpoint = format!("{}/v1/auth/login", url.trim_end_matches('/'));
        match client.post(&endpoint).json(&payload).send().await {
            Ok(resp) => {
                final_resp = Some(resp);
                working_url = Some(url);
                break;
            }
            Err(e) => {
                tracing::warn!("Tentative login sur {endpoint} échouée : {e}");
            }
        }
    }

    let resp = final_resp.ok_or_else(|| unreachable(&server))?;

    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("Identifiant ou mot de passe incorrect.".into());
    }
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la connexion ({}).",
            resp.status()
        ));
    }

    let body: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let token = body
        .get("token")
        .and_then(|t| t.as_str())
        .ok_or("Le serveur n'a pas renvoyé de jeton.")?
        .to_string();

    // Enregistre l'URL fonctionnelle si elle a été ajustée (ex: bascule HTTPS)
    if let Some(w_url) = working_url {
        if let Some(srv_mut) = store.get_mut(&actif) {
            srv_mut.current_url = w_url;
            let _ = servers::save(&store);
        }
    }

    let session = Session {
        key_id: server.key_id,
        username,
        token,
    };
    std::fs::create_dir_all(locaryn_config::default_data_dir()).map_err(|e| e.to_string())?;
    std::fs::write(
        session_path(),
        serde_json::to_string_pretty(&session).map_err(|e| e.to_string())?,
    )
    .map_err(|e| format!("écriture : {e}"))?;
    Ok(status())
}

/// Se déconnecter : le serveur révoque le jeton (sinon il restait valable
/// 180 jours), puis on l'oublie ici, même si le serveur ne répond pas.
#[tauri::command]
async fn sign_out() -> MobileStatus {
    if let Ok((client, server, session)) = authenticated() {
        let url = format!(
            "{}/v1/auth/session",
            server.current_url.trim_end_matches('/')
        );
        let _ = client
            .delete(url)
            .bearer_auth(&session.token)
            .timeout(std::time::Duration::from_secs(5))
            .send()
            .await;
    }
    let _ = std::fs::remove_file(session_path());
    status()
}

/// Une adresse que seule l'autorité du serveur peut certifier : une IP, un nom
/// de machine (`pc-salon`, `pc-salon.local`). Aucune autorité publique ne le
/// fait pour elles.
fn sur_le_reseau_local(adresse: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(adresse) else {
        return false;
    };
    let hote = url.host_str().unwrap_or_default();
    let ip = hote.trim_start_matches('[').trim_end_matches(']');
    ip.parse::<std::net::IpAddr>().is_ok() || !hote.contains('.') || hote.ends_with(".local")
}

/// An HTTP client anchored on the deployment's own authority.
///
/// Shared by sign-in and by messaging so both trust exactly the same thing —
/// two anchors would eventually disagree, and the lenient one would win.
pub(crate) fn client_for(server: &servers::KnownServer) -> Result<reqwest::Client, String> {
    // Media generation (image, TTS) can run for a minute or two on the machine
    // at the other end; a chat-friendly timeout would cut it.
    client_for_with(server, std::time::Duration::from_secs(180))
}

/// Le client HTTP pour un serveur déjà connu.
///
/// Quand l'appairage nous a laissé son autorité de certification, elle est
/// posée comme racine **et la vérification reste active**. Auparavant les deux
/// drapeaux `danger_*` étaient conservés dans tous les cas : ils désactivent la
/// validation entière, ce qui rendait la racine ajoutée décorative. Sur un
/// réseau hostile, n'importe qui pouvait alors se faire passer pour le serveur,
/// et l'application lui présentait son jeton de session.
///
/// Sans autorité connue — un serveur enregistré avant que l'appairage ne la
/// transmette — on retombe sur l'ancien comportement, faute de quoi ces
/// installations cesseraient de joindre leur serveur du jour au lendemain.
pub(crate) fn client_for_with(
    server: &servers::KnownServer,
    timeout: std::time::Duration,
) -> Result<reqwest::Client, String> {
    // Le serveur range la connexion sous « application mobile » d'après ce nom.
    let mut builder = reqwest::Client::builder()
        .timeout(timeout)
        // Un Wi-Fi perdu en pleine réponse se découvre en une minute environ.
        .tcp_keepalive(std::time::Duration::from_secs(30))
        .user_agent(format!(
            "Locaryn-Mobile/{} ({})",
            env!("CARGO_PKG_VERSION"),
            std::env::consts::OS
        ));

    let autorite = if server.authority_pem.trim().is_empty() {
        None
    } else {
        reqwest::Certificate::from_pem(server.authority_pem.as_bytes()).ok()
    };

    match autorite {
        Some(cert) => {
            // Certificat auto-signé, mais signé par une autorité que nous
            // connaissons : le nom d'hôte, lui, ne peut pas correspondre à une
            // adresse de réseau local. On garde donc la vérification de la
            // chaîne et on ne lâche que le nom — mais alors cette autorité
            // seule compte : sans nom à comparer, le certificat public de
            // n'importe quel site aurait suffi à se faire passer pour ce PC.
            // Un nom de domaine (tunnel, proxy) garde les autorités publiques.
            builder = builder
                .add_root_certificate(cert)
                .tls_built_in_root_certs(!sur_le_reseau_local(&server.current_url))
                .danger_accept_invalid_hostnames(true);
        }
        None => {
            builder = builder
                .danger_accept_invalid_certs(true)
                .danger_accept_invalid_hostnames(true);
        }
    }

    // L'identité de cet appareil : présentée seulement si le serveur la
    // demande (son port Internet), ignorée ailleurs.
    if !server.client_pem.trim().is_empty() {
        match reqwest::Identity::from_pem(server.client_pem.as_bytes()) {
            Ok(id) => builder = builder.identity(id),
            Err(e) => tracing::warn!(erreur = %e, "certificat client illisible, ignoré"),
        }
    }

    builder.build().map_err(|e| e.to_string())
}

/// The active server plus a live session, the two things every authenticated
/// call needs. Shared by chat and by media generation so the session logic
/// lives in one place.
fn authenticated() -> Result<(reqwest::Client, servers::KnownServer, Session), String> {
    let store = servers::load();
    let server = store
        .active_server()
        .ok_or("Aucun serveur enregistré sur cet appareil.")?
        .clone();
    let raw = std::fs::read_to_string(session_path())
        .map_err(|_| "Vous n'êtes pas connecté.".to_string())?;
    let session: Session = serde_json::from_str(&raw)
        .map_err(|_| "Session illisible ; reconnectez-vous.".to_string())?;
    // Le jeton d'un serveur ne part jamais vers un autre.
    if session.key_id != server.key_id {
        return Err("Vous n'êtes pas connecté à ce serveur.".into());
    }
    let client = client_for(&server)?;
    Ok((client, server, session))
}

fn unreachable(server: &servers::KnownServer) -> String {
    if server.travelling {
        "Le serveur ne répond pas. Le mode voyage a peut-être été coupé sur \
         l'ordinateur : scannez le code de retour."
            .to_string()
    } else {
        "Le serveur ne répond pas. Êtes-vous sur le même réseau que lui ?".to_string()
    }
}

/// The hidden project that owns free chats, mirroring the desktop's constant.
const FREE_CHAT_PROJECT_PATH: &str = "__locaryn_free_chats__";

/// Find the free-chat project, creating it if needed.
///
/// The phone never shows projects or sessions — it just needs one stable
/// conversation bucket per server, and this is the same bucket the desktop
/// uses for chats that belong to no project.
async fn ensure_free_chat_project(
    client: &reqwest::Client,
    server: &servers::KnownServer,
    token: &str,
) -> Result<String, String> {
    let base = server.current_url.trim_end_matches('/');
    let list = client
        .get(format!("{base}/v1/projects"))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|_| unreachable(server))?;
    if list.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("Votre session a expiré. Reconnectez-vous.".into());
    }
    if !list.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            list.status()
        ));
    }
    let projects: Vec<serde_json::Value> = list.json().await.map_err(|e| e.to_string())?;
    if let Some(p) = projects
        .iter()
        .find(|p| p.get("path").and_then(|x| x.as_str()) == Some(FREE_CHAT_PROJECT_PATH))
    {
        return p
            .get("id")
            .and_then(|x| x.as_str())
            .map(str::to_string)
            .ok_or("Le serveur a renvoyé un projet sans identifiant.".into());
    }
    let created = client
        .post(format!("{base}/v1/projects"))
        .bearer_auth(token)
        .json(&serde_json::json!({
            "path": FREE_CHAT_PROJECT_PATH,
            "name": "Conversations libres",
            "trust_level": "sandbox",
        }))
        .send()
        .await
        .map_err(|_| unreachable(server))?;
    if !created.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            created.status()
        ));
    }
    let body: serde_json::Value = created.json().await.map_err(|e| e.to_string())?;
    body.get("id")
        .and_then(|x| x.as_str())
        .map(str::to_string)
        .ok_or("Le serveur a renvoyé un projet sans identifiant.".into())
}

/// Send one message and return the reply.
///
/// Non-streaming on purpose for a first version: a phone that loses signal
/// mid-stream leaves a half-written answer on screen with no way to tell it
/// from a finished one. The reply is the concatenation of the `token` events
/// of the daemon's SSE stream.
#[tauri::command]
async fn send_message(
    text: String,
    conversation_id: Option<String>,
    ephemeral: Option<bool>,
) -> Result<ChatReply, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/').to_string();
    let session_id = ouvrir_conversation(
        &client,
        &server,
        &session,
        &base,
        conversation_id,
        ephemeral,
    )
    .await?;
    send_message_with(&client, &server, &session, &base, session_id, text).await
}

/// La conversation à continuer, ou une nouvelle.
async fn ouvrir_conversation(
    client: &reqwest::Client,
    server: &servers::KnownServer,
    session: &Session,
    base: &str,
    conversation_id: Option<String>,
    ephemeral: Option<bool>,
) -> Result<String, String> {
    // Une conversation existante est reprise ; sinon on en ouvre une.
    //
    // Le téléphone en créait une neuve à *chaque* message : le modèle
    // repartait de zéro à chaque phrase, et rien de ce qui était dit ici
    // n'apparaissait sur l'ordinateur. C'est la même conversation, sur le même
    // serveur, quel que soit l'appareil qui la continue.
    let session_id = match conversation_id {
        Some(id) if !id.trim().is_empty() => id,
        _ => {
            let project_id = ensure_free_chat_project(client, server, &session.token).await?;
            let session_resp = client
                .post(format!("{base}/v1/projects/{project_id}/sessions"))
                .bearer_auth(&session.token)
                // Éphémère : le serveur ne lui donnera pas de titre et ne la
                // fera pas apparaître dans les listes.
                .json(&serde_json::json!({ "ephemeral": ephemeral.unwrap_or(false) }))
                .send()
                .await
                .map_err(|_| unreachable(server))?;
            if !session_resp.status().is_success() {
                return Err(format!(
                    "Le serveur a refusé la demande ({}).",
                    session_resp.status()
                ));
            }
            let body: serde_json::Value = session_resp.json().await.map_err(|e| e.to_string())?;
            body.get("id")
                .and_then(|x| x.as_str())
                .ok_or("Le serveur a renvoyé une session sans identifiant.")?
                .to_string()
        }
    };
    Ok(session_id)
}

async fn send_message_with(
    client: &reqwest::Client,
    server: &servers::KnownServer,
    session: &Session,
    base: &str,
    session_id: String,
    text: String,
) -> Result<ChatReply, String> {
    let resp = client
        .post(format!("{base}/v1/sessions/{session_id}/messages"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "content": text }))
        .send()
        .await
        .map_err(|_| unreachable(server))?;

    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("Votre session a expiré. Reconnectez-vous.".into());
    }
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }

    // The daemon answers with a server-sent-events stream; keep the `token`
    // events, which carry the assistant's words as they are produced — et les
    // `artifact`, qui disent qu'un outil a produit un fichier. Sans eux, une
    // image demandée dans le chat n'arrivait jamais jusqu'au téléphone : le
    // modèle répondait « voilà l'image » et il n'y avait rien à voir.
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    let text = String::from_utf8_lossy(&bytes);
    let mut reply = String::new();
    let mut artifact_ids: Vec<String> = Vec::new();
    let mut pending_approval: Option<ToolApprovalRequest> = None;
    for block in text.split("\n\n") {
        let Some(data) = block
            .lines()
            .find_map(|l| l.strip_prefix("data:").map(str::trim))
        else {
            continue;
        };
        let ev: serde_json::Value = match serde_json::from_str(data) {
            Ok(v) => v,
            Err(_) => continue,
        };
        match ev.get("type").and_then(|t| t.as_str()) {
            Some("token") => {
                if let Some(t) = ev.get("text").and_then(|t| t.as_str()) {
                    reply.push_str(t);
                }
            }
            Some("artifact") => {
                let kind = ev.get("kind").and_then(|k| k.as_str()).unwrap_or_default();
                // `image_png` aujourd'hui ; le préfixe couvre les formats que
                // le service pourra produire plus tard sans casser ici.
                if kind.starts_with("image") {
                    if let Some(id) = ev.get("artifact_id").and_then(|i| i.as_str()) {
                        artifact_ids.push(id.to_string());
                    }
                }
            }
            Some("tool_approval") => {
                if let (Some(call_id), Some(tool), Some(risk)) = (
                    ev.get("call_id").and_then(|v| v.as_str()),
                    ev.get("tool").and_then(|v| v.as_str()),
                    ev.get("risk").and_then(|v| v.as_str()),
                ) {
                    pending_approval = Some(ToolApprovalRequest {
                        call_id: call_id.to_string(),
                        tool: tool.to_string(),
                        args: ev.get("args").cloned(),
                        risk: risk.to_string(),
                        reason: ev
                            .get("reason")
                            .and_then(|v| v.as_str())
                            .map(str::to_string),
                        diff: ev.get("diff").and_then(|v| v.as_str()).map(str::to_string),
                        is_remote: ev.get("is_remote").and_then(|v| v.as_bool()),
                    });
                }
            }
            _ => {}
        }
    }

    // Les octets ne voyagent pas dans le flux : on va les chercher un par un.
    // Un artefact qu'on n'arrive pas à récupérer n'est pas une raison de
    // perdre la réponse écrite, donc on le passe.
    let mut images = Vec::new();
    for id in artifact_ids {
        if let Ok(media) = fetch_artifact(client, base, &session.token, &id).await {
            images.push(media);
        }
    }

    Ok(ChatReply {
        text: reply,
        images,
        conversation_id: session_id,
        approval: pending_approval,
    })
}

/// Envoyer un message et relayer le flux du serveur **au fil de l'eau** :
/// jetons, réflexion, outils, emplacement d'un média, étapes, lectures d'un
/// message remis en cours de tâche. Une image produite est récupérée aussitôt
/// et relayée (`image_ready`) : elle prend la place qui l'attendait.
///
/// L'ancien `send_message` attendait la réponse entière — ni texte en direct,
/// ni Stop, ni animation d'image n'étaient possibles sur le téléphone.
#[tauri::command]
async fn send_message_stream(
    text: String,
    conversation_id: Option<String>,
    ephemeral: Option<bool>,
    images: Option<Vec<String>>,
    trust: Option<String>,
    on_event: tauri::ipc::Channel<serde_json::Value>,
) -> Result<String, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/').to_string();
    let session_id = ouvrir_conversation(
        &client,
        &server,
        &session,
        &base,
        conversation_id,
        ephemeral,
    )
    .await?;
    // L'autorisation choisie avant le premier message : posée sur la
    // conversation avant que ce message parte, sinon il partirait avec celle
    // du projet.
    if let Some(niveau) = trust.filter(|t| !t.trim().is_empty()) {
        let resp = client
            .post(format!("{base}/v1/sessions/{session_id}/trust"))
            .bearer_auth(&session.token)
            .json(&serde_json::json!({ "trust": niveau }))
            .send()
            .await
            .map_err(|_| unreachable(&server))?;
        if !resp.status().is_success() {
            return Err(format!(
                "Le serveur a refusé l'autorisation choisie ({}).",
                resp.status()
            ));
        }
    }
    let commencee = AtomicBool::new(false);
    let relayer = |v: serde_json::Value| {
        if let Err(e) = on_event.send(v) {
            tracing::warn!("flux vers l'écran interrompu : {e}");
        }
    };
    relayer(serde_json::json!({ "type": "session", "id": session_id }));

    // Les photos jointes partent en base64, comme depuis le bureau : le modèle
    // de vision les lit avec le message.
    let envoi = client
        .post(format!("{base}/v1/sessions/{session_id}/messages"))
        .bearer_auth(&session.token)
        .timeout(DUREE_REPONSE)
        .json(&serde_json::json!({
            "content": text,
            "images": images.unwrap_or_default(),
            // Cet écran sait poser les questions du modèle : l'outil attend.
            "questions": true,
            // Effacée depuis un autre appareil : autant le dire que répondre
            // dans le vide.
            "must_exist": true,
        }));
    let reponse = async {
        let resp = envoi.send().await.map_err(|_| unreachable(&server))?;
        relayer_reponse(resp, &client, &base, &session.token, |ev| {
            commencee.store(true, Ordering::Relaxed);
            relayer(ev);
        })
        .await
    };
    // Le serveur charge le modèle avant de répondre quoi que ce soit : tant
    // qu'aucun moteur n'est prêt, l'écran dit « chargement », pas « lecture ».
    // La question se pose à côté de l'envoi, jamais devant : elle peut prendre
    // plusieurs secondes, et le message comme le Stop les attendaient.
    let annonce = async {
        if !moteur_pret(&client, &base, &session.token).await && !commencee.load(Ordering::Relaxed)
        {
            relayer(serde_json::json!({ "type": "loading" }));
        }
    };
    futures::pin_mut!(reponse, annonce);
    match futures::future::select(reponse, annonce).await {
        futures::future::Either::Left((fin, _)) => fin?,
        futures::future::Either::Right(((), reponse)) => reponse.await?,
    }
    Ok(session_id)
}

/// Une réponse avec des outils dure ce qu'elle dure : le délai des autres
/// appels la coupait au bout de trois minutes. Un serveur disparu se voit au
/// maintien de la connexion.
const DUREE_REPONSE: std::time::Duration = std::time::Duration::from_secs(12 * 3600);

/// Un moteur tourne-t-il déjà ? Sans réponse claire, on suppose que oui.
async fn moteur_pret(client: &reqwest::Client, base: &str, jeton: &str) -> bool {
    let reponse = client
        .get(format!("{base}/v1/supervisor/status"))
        .bearer_auth(jeton)
        .send()
        .await;
    let moteurs = match reponse {
        Ok(r) if r.status().is_success() => r.json::<Vec<serde_json::Value>>().await,
        _ => return true,
    };
    moteurs.map_or(true, |liste| {
        liste
            .iter()
            .any(|m| m.get("healthy").and_then(|h| h.as_bool()) == Some(true))
    })
}

/// Ce que le serveur dit de son refus : il l'écrit dans
/// `{ "error": { "code": …, "message": … } }`.
async fn refus_du_serveur(resp: reqwest::Response) -> String {
    let statut = resp.status();
    let corps = resp.text().await.unwrap_or_default();
    phrase_du_refus(statut, &corps)
}

fn phrase_du_refus(statut: reqwest::StatusCode, corps: &str) -> String {
    let corps: serde_json::Value = serde_json::from_str(corps).unwrap_or_default();
    let lire = |champ: &str| corps.pointer(champ).and_then(|v| v.as_str());
    if lire("/error/code") == Some("session_not_found") {
        return "Cette conversation n'existe plus. Ouvrez-en une nouvelle : \
                votre message est gardé."
            .into();
    }
    lire("/error/message").map_or_else(
        || format!("Le serveur a refusé la demande ({statut})."),
        str::to_string,
    )
}

/// Relayer la réponse du serveur, évènement par évènement, images comprises.
async fn relayer_reponse(
    resp: reqwest::Response,
    client: &reqwest::Client,
    base: &str,
    jeton: &str,
    relayer: impl Fn(serde_json::Value),
) -> Result<(), String> {
    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("Votre session a expiré. Reconnectez-vous.".into());
    }
    if !resp.status().is_success() {
        return Err(refus_du_serveur(resp).await);
    }

    let mut flux = resp.bytes_stream();
    // En octets : un morceau du réseau peut couper une lettre accentuée en
    // deux, et la décoder trop tôt la remplaçait par des losanges.
    let mut tampon: Vec<u8> = Vec::new();
    while let Some(morceau) = flux.next().await {
        let morceau = morceau.map_err(|e| format!("flux interrompu : {e}"))?;
        tampon.extend_from_slice(&morceau);
        while let Some(fin) = tampon.windows(2).position(|p| p == b"\n\n") {
            let octets: Vec<u8> = tampon.drain(..fin + 2).collect();
            let bloc = String::from_utf8_lossy(&octets);
            let Some(data) = bloc
                .lines()
                .find_map(|l| l.strip_prefix("data:").map(str::trim))
            else {
                continue;
            };
            let Ok(ev) = serde_json::from_str::<serde_json::Value>(data) else {
                continue;
            };
            let image = ev.get("type").and_then(|t| t.as_str()) == Some("artifact")
                && ev
                    .get("kind")
                    .and_then(|k| k.as_str())
                    .is_some_and(|k| k.starts_with("image"));
            let id = ev
                .get("artifact_id")
                .and_then(|i| i.as_str())
                .map(str::to_string);
            relayer(ev);
            if let (true, Some(id)) = (image, id) {
                match fetch_artifact(client, base, jeton, &id).await {
                    Ok(media) => relayer(serde_json::json!({
                        "type": "image_ready",
                        "artifact_id": id,
                        "media": media,
                    })),
                    Err(e) => tracing::warn!("image {id} non récupérée : {e}"),
                }
            }
        }
    }
    Ok(())
}

/// Stop : la réponse en cours s'arrête sur le serveur.
#[tauri::command]
async fn cancel_message(conversation_id: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    client
        .post(format!("{base}/v1/sessions/{conversation_id}/cancel"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    Ok(())
}

/// « Envoyer maintenant » : le modèle lit le message à sa prochaine étape.
#[tauri::command]
async fn deposit_message(conversation_id: String, id: String, text: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/sessions/{conversation_id}/mailbox"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "id": id, "text": text }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur n'a pas pris le message ({}) — il est peut-être d'une version antérieure.",
            resp.status()
        ));
    }
    Ok(())
}

/// Reprendre un message remis et pas encore lu ; `false` s'il l'a été.
#[tauri::command]
async fn withdraw_message(conversation_id: String, id: String) -> Result<bool, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .delete(format!("{base}/v1/sessions/{conversation_id}/mailbox/{id}"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    let corps: serde_json::Value = resp.json().await.unwrap_or_default();
    Ok(corps
        .get("withdrawn")
        .and_then(|v| v.as_bool())
        .unwrap_or(true))
}

/// Effacer une conversation du serveur, et ses messages.
#[tauri::command]
async fn delete_session(id: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .delete(format!("{base}/v1/sessions/{id}"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur n'a pas effacé la conversation ({}) — il est peut-être d'une version antérieure.",
            resp.status()
        ));
    }
    Ok(())
}

/// La permission de la conversation : effective, exception, héritage.
#[tauri::command]
async fn session_trust(conversation_id: String) -> Result<serde_json::Value, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/sessions/{conversation_id}/trust"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!("Le serveur n'a pas répondu ({}).", resp.status()));
    }
    resp.json().await.map_err(|e| e.to_string())
}

/// Changer la permission de la conversation (`null` : celle du projet).
#[tauri::command]
async fn set_session_trust(
    conversation_id: String,
    trust: Option<String>,
) -> Result<serde_json::Value, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/sessions/{conversation_id}/trust"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "trust": trust }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!("Le serveur a refusé ({}).", resp.status()));
    }
    resp.json().await.map_err(|e| e.to_string())
}

/// Ce que la conversation occupe de la fenêtre du modèle (jauge du chat).
#[tauri::command]
async fn context_status(conversation_id: String) -> Result<serde_json::Value, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/sessions/{conversation_id}/context"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!("Le serveur n'a pas répondu ({}).", resp.status()));
    }
    resp.json().await.map_err(|e| e.to_string())
}

/// Compresser la conversation : les vieux échanges deviennent un résumé.
#[tauri::command]
async fn compress_context(conversation_id: String) -> Result<u64, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/sessions/{conversation_id}/compress"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    let corps: serde_json::Value = resp.json().await.unwrap_or_default();
    if let Some(e) = corps.get("error").and_then(|e| e.as_str()) {
        return Err(e.to_string());
    }
    Ok(corps.get("removed").and_then(|r| r.as_u64()).unwrap_or(0))
}

/// Les puces « et ensuite ? » sous une réponse, proposées par le modèle du
/// serveur. Une liste vide si rien ne vient : ce n'est qu'un confort.
#[tauri::command]
async fn suggest_followups(
    answer: String,
    question: Option<String>,
) -> Result<Vec<String>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/suggestions"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "answer": answer, "question": question }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Ok(Vec::new());
    }
    Ok(resp.json().await.unwrap_or_default())
}

/// « Modifier » : le dernier message de la personne et sa suite partent de la
/// conversation sur le serveur.
#[tauri::command]
async fn rewind_last_message(conversation_id: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/sessions/{conversation_id}/rewind"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status().is_success() {
        Ok(())
    } else {
        Err(format!(
            "Le serveur n'a pas pu retirer le message ({}). Mettez-le à jour.",
            resp.status()
        ))
    }
}

/// Le catalogue des extensions installables, tel que le serveur le relève.
/// Le téléphone ne tient aucune liste de morphs.
#[tauri::command]
async fn extension_catalog(
    query: Option<String>,
    ecosystem: Option<String>,
    refresh: Option<bool>,
) -> Result<serde_json::Value, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let mut params: Vec<(&str, String)> = Vec::new();
    if let Some(q) = query.filter(|q| !q.trim().is_empty()) {
        params.push(("q", q));
    }
    if let Some(e) = ecosystem.filter(|e| e != "all") {
        params.push(("ecosystem", e));
    }
    if refresh == Some(true) {
        params.push(("refresh", "true".into()));
    }
    let resp = client
        .get(format!("{base}/v1/extensions/catalog"))
        .query(&params)
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::NOT_FOUND {
        return Err("Le serveur ne sert pas encore le catalogue : mettez-le à jour.".into());
    }
    if !resp.status().is_success() {
        return Err(format!("Le serveur n'a pas répondu ({}).", resp.status()));
    }
    resp.json().await.map_err(|e| e.to_string())
}

/// Le Marketplace des modèles : ceux du socle et ceux des morphs actifs du
/// serveur, avec leurs catégories. Rien n'est tenu sur le téléphone.
#[tauri::command]
async fn marketplace() -> Result<serde_json::Value, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/marketplace"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::NOT_FOUND {
        return Err("Le serveur ne sert pas encore le Marketplace : mettez-le à jour.".into());
    }
    if !resp.status().is_success() {
        return Err(format!("Le serveur n'a pas répondu ({}).", resp.status()));
    }
    resp.json().await.map_err(|e| e.to_string())
}

/// Le texte d'un document joint (PDF compris), tiré par le serveur.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct TexteDocument {
    pub texte: String,
    pub tronque: bool,
}

/// Un PDF ou un fichier binaire joint : le serveur en tire le texte, qui
/// rejoint le message. Lu comme du texte sur le téléphone, un PDF ne donnait
/// que des octets illisibles — et assez pour déborder la fenêtre du modèle.
#[tauri::command]
async fn extract_document(nom: String, donnees: String) -> Result<TexteDocument, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/documents/text"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "nom": nom, "donnees": donnees }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    let statut = resp.status();
    let corps: serde_json::Value = resp.json().await.unwrap_or_default();
    if !statut.is_success() {
        return Err(corps
            .pointer("/error/message")
            .and_then(|m| m.as_str())
            .map(str::to_string)
            .unwrap_or_else(|| {
                format!("Le serveur n'a pas pu lire « {nom} » ({statut}). Mettez-le à jour.")
            }));
    }
    serde_json::from_value(corps).map_err(|e| format!("Réponse du serveur illisible : {e}"))
}

/// Une conversation du serveur, telle que le téléphone la liste.
#[derive(Debug, Clone, serde::Serialize)]
pub struct Conversation {
    pub id: String,
    /// Le titre donné par le serveur, ou les premiers mots échangés.
    pub title: String,
    pub last_message_at: Option<String>,
}

/// Les conversations libres du serveur, la plus récente d'abord.
///
/// Elles viennent du serveur et pas d'une copie locale : c'est ce qui permet
/// de commencer une conversation sur l'ordinateur et de la continuer sur le
/// téléphone, ou l'inverse.
#[tauri::command]
async fn list_conversations() -> Result<Vec<Conversation>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/').to_string();
    let project_id = ensure_free_chat_project(&client, &server, &session.token).await?;

    let resp = client
        .get(format!("{base}/v1/projects/{project_id}/sessions"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    let brut: Vec<serde_json::Value> = resp.json().await.map_err(|e| e.to_string())?;

    Ok(conversations_depuis(&brut))
}

/// Des sessions du serveur aux conversations que le téléphone affiche.
///
/// La plus récente en tête : c'est celle qu'on reprend neuf fois sur dix.
fn conversations_depuis(brut: &[serde_json::Value]) -> Vec<Conversation> {
    let mut out: Vec<Conversation> = brut
        .iter()
        .filter_map(|v| {
            let id = v.get("id")?.as_str()?.to_string();
            let title = v
                .get("title")
                .and_then(|t| t.as_str())
                .filter(|t| !t.trim().is_empty())
                .unwrap_or("Conversation")
                .to_string();
            Some(Conversation {
                id,
                title,
                last_message_at: v
                    .get("last_message_at")
                    .and_then(|t| t.as_str())
                    .map(str::to_string),
            })
        })
        .collect();
    out.sort_by(|a, b| b.last_message_at.cmp(&a.last_message_at));
    out
}

/// Un projet du serveur, tel que le téléphone le liste.
#[derive(Debug, Clone, serde::Serialize)]
pub struct PhoneProject {
    pub id: String,
    pub name: String,
}

/// Les projets ouverts sur le serveur.
///
/// Le conteneur des conversations libres n'en est pas un : il n'existe que
/// pour héberger ce qui n'appartient à aucun projet, et l'afficher comme un
/// projet serait mentir sur l'organisation de quelqu'un.
#[tauri::command]
async fn list_projects() -> Result<Vec<PhoneProject>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/').to_string();
    let resp = client
        .get(format!("{base}/v1/projects"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    let brut: Vec<serde_json::Value> = resp.json().await.map_err(|e| e.to_string())?;
    Ok(brut
        .iter()
        .filter(|p| p.get("path").and_then(|x| x.as_str()) != Some(FREE_CHAT_PROJECT_PATH))
        .filter_map(|p| {
            Some(PhoneProject {
                id: p.get("id")?.as_str()?.to_string(),
                name: p.get("name")?.as_str()?.to_string(),
            })
        })
        .collect())
}

/// Les conversations d'un projet donné.
#[tauri::command]
async fn list_project_conversations(project_id: String) -> Result<Vec<Conversation>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/').to_string();
    let resp = client
        .get(format!("{base}/v1/projects/{project_id}/sessions"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    let brut: Vec<serde_json::Value> = resp.json().await.map_err(|e| e.to_string())?;
    Ok(conversations_depuis(&brut))
}

/// Ranger une conversation aux archives, ou l'en ressortir.
///
/// Rien n'est effacé : la conversation quitte simplement les listes. La même
/// adresse que l'ordinateur, pour que le geste fait ici se voie là-bas.
#[tauri::command]
async fn archive_session(id: String, archived: bool) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/sessions/{id}/archive"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "archived": archived }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("Votre session a expiré. Reconnectez-vous.".into());
    }
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    Ok(())
}

/// Déplacer une conversation dans un projet.
#[tauri::command]
async fn move_session(id: String, project_id: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/sessions/{id}/project"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "project_id": project_id }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("Votre session a expiré. Reconnectez-vous.".into());
    }
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    Ok(())
}

/// Créer un projet depuis le téléphone.
///
/// L'ordinateur choisit un dossier réel ; le téléphone n'a pas d'accès au
/// disque du serveur. Le chemin devient un rangement stable, unique, dérivé
/// du nom — les conversations y vivent, et si le dossier n'existe pas sur le
/// serveur, la conversation s'y range quand même : c'est le serveur qui
/// décide, le jour venu, de ce qu'il en fait pour les outils.
#[tauri::command]
async fn create_project(name: String) -> Result<PhoneProject, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let slug = slugify(&name);
    let resp = client
        .post(format!("{base}/v1/projects"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({
            "path": format!("mobile-projets/{slug}"),
            "name": name,
            "trust_level": "sandbox",
        }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("Votre session a expiré. Reconnectez-vous.".into());
    }
    if !resp.status().is_success() {
        let status = resp.status();
        let corps = resp.text().await.unwrap_or_default();
        let message = serde_json::from_str::<serde_json::Value>(&corps)
            .ok()
            .and_then(|v| {
                v.pointer("/error/message")
                    .and_then(|m| m.as_str())
                    .map(str::to_string)
            })
            .unwrap_or_else(|| format!("Le serveur a refusé la création ({status})."));
        return Err(message);
    }
    let brut: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    Ok(PhoneProject {
        id: brut
            .get("id")
            .and_then(|v| v.as_str())
            .ok_or("Le serveur a renvoyé un projet sans identifiant.")?
            .to_string(),
        name: brut
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("Projet")
            .to_string(),
    })
}

/// Un nom de projet ramené à une forme qui tient dans un chemin : minuscules,
/// espaces et accents remplacés, jamais vide.
fn slugify(nom: &str) -> String {
    let mut sortie = String::new();
    let mut precedent_tiret = false;
    for c in nom.chars().flat_map(|c| c.to_lowercase()) {
        if c.is_alphanumeric() {
            sortie.push(c);
            precedent_tiret = false;
        } else if !precedent_tiret {
            sortie.push('-');
            precedent_tiret = true;
        }
    }
    let sortie = sortie.trim_matches('-').to_string();
    if sortie.is_empty() {
        "projet".to_string()
    } else {
        sortie
    }
}

/// Une conversation archivée, avec le projet d'où elle vient.
#[derive(Debug, Clone, serde::Serialize)]
pub struct ArchivedConversation {
    pub id: String,
    pub title: String,
    pub archived_at: Option<String>,
    pub project: String,
}

/// Toutes les conversations rangées aux archives, quel que soit leur projet.
///
/// Comme sur l'ordinateur : les archives sont rangées par projet côté serveur,
/// on parcourt donc tous les projets — y compris le conteneur des
/// conversations libres — et on remet tout à plat par date. C'est un endroit
/// qu'on ne visite pas tous les jours, mais quand on y va, c'est pour
/// retrouver « la conversation d'avant-hier », pas pour naviguer dans ses
/// dossiers.
#[tauri::command]
async fn list_archived() -> Result<Vec<ArchivedConversation>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/projects"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("Votre session a expiré. Reconnectez-vous.".into());
    }
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    let projets: Vec<serde_json::Value> = resp.json().await.map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for projet in projets {
        let Some(pid) = projet.get("id").and_then(|v| v.as_str()) else {
            continue;
        };
        let nom = projet
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("Projet")
            .to_string();
        let arch = client
            .get(format!("{base}/v1/projects/{pid}/archived"))
            .bearer_auth(&session.token)
            .send()
            .await
            .map_err(|_| unreachable(&server))?;
        if !arch.status().is_success() {
            continue;
        }
        let Ok(liste) = arch.json::<Vec<serde_json::Value>>().await else {
            continue;
        };
        for s in liste {
            let Some(id) = s.get("id").and_then(|v| v.as_str()) else {
                continue;
            };
            out.push(ArchivedConversation {
                id: id.to_string(),
                title: s
                    .get("title")
                    .and_then(|v| v.as_str())
                    .filter(|t| !t.trim().is_empty())
                    .unwrap_or("Conversation")
                    .to_string(),
                archived_at: s
                    .get("archived_at")
                    .and_then(|v| v.as_str())
                    .map(str::to_string),
                project: nom.clone(),
            });
        }
    }
    // La plus récemment archivée d'abord : c'est celle qu'on cherche.
    out.sort_by(|a, b| b.archived_at.cmp(&a.archived_at));
    Ok(out)
}

/// Le contenu d'une conversation, pour la reprendre là où elle en était.
#[tauri::command]
async fn load_conversation(id: String) -> Result<Vec<ChatTurn>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/').to_string();
    let resp = client
        .get(format!("{base}/v1/sessions/{id}/messages"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    let brut: Vec<serde_json::Value> = resp.json().await.map_err(|e| e.to_string())?;
    let mut turns: Vec<ChatTurn> = brut
        .iter()
        .filter_map(|m| {
            let role = m.get("role")?.as_str()?;
            // Les tours d'outil ne se lisent pas : ils font partie du travail,
            // pas de la conversation.
            if role != "user" && role != "assistant" {
                return None;
            }
            let content = m.get("content")?.as_str()?.trim().to_string();
            if content.is_empty() {
                return None;
            }
            Some(ChatTurn {
                id: m.get("id")?.as_str()?.to_string(),
                role: role.to_string(),
                content,
                images: Vec::new(),
            })
        })
        .collect();

    // Les pixels ne sont pas stockés dans le texte. Relire les artefacts de la
    // session permet de retrouver une génération après un redémarrage, sans
    // que le téléphone ait à connaître le chemin du fichier serveur.
    if let Ok(artifact_resp) = client
        .get(format!("{base}/v1/sessions/{id}/artifacts"))
        .bearer_auth(&session.token)
        .send()
        .await
    {
        if artifact_resp.status().is_success() {
            if let Ok(artifacts) = artifact_resp.json::<Vec<serde_json::Value>>().await {
                let mut images = Vec::new();
                for artifact in artifacts {
                    if artifact.get("kind").and_then(|k| k.as_str()) != Some("image_png") {
                        continue;
                    }
                    if let Some(artifact_id) = artifact.get("id").and_then(|i| i.as_str()) {
                        if let Ok(image) =
                            fetch_artifact(&client, &base, &session.token, artifact_id).await
                        {
                            images.push(image);
                        }
                    }
                }
                if !images.is_empty() {
                    if let Some(turn) = turns.iter_mut().rev().find(|turn| turn.role == "assistant")
                    {
                        turn.images = images;
                    } else {
                        turns.push(ChatTurn {
                            id: format!("artifacts-{id}"),
                            role: "assistant".into(),
                            content: String::new(),
                            images,
                        });
                    }
                }
            }
        }
    }
    Ok(turns)
}

/// Un tour déjà écrit, relu depuis le serveur.
#[derive(Debug, Clone, serde::Serialize)]
pub struct ChatTurn {
    pub id: String,
    pub role: String,
    pub content: String,
    /// Generic image artifacts associated with the assistant turn.
    pub images: Vec<MediaResult>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ToolApprovalRequest {
    pub call_id: String,
    pub tool: String,
    pub args: Option<serde_json::Value>,
    pub risk: String,
    pub reason: Option<String>,
    pub diff: Option<String>,
    pub is_remote: Option<bool>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ToolApprovalDecision {
    pub call_id: String,
    /// L'outil concerné : la porte du service s'en sert pour retenir un
    /// accord « toujours ».
    pub tool: String,
    pub allow: bool,
    pub scope: String,
}

/// Le corps de `POST /v1/approvals`, la seule route qui réveille la porte
/// d'approbation de l'agent sur le service.
fn corps_approbation(decision: &ToolApprovalDecision) -> serde_json::Value {
    serde_json::json!({
        "call_id": decision.call_id,
        "tool": decision.tool,
        "decision": if decision.allow { "allow" } else { "deny" },
        "scope": decision.scope,
    })
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct UserProfile {
    pub id: Option<String>,
    pub username: String,
    pub role: String,
    pub server_url: String,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PhoneUserSummary {
    pub id: String,
    pub username: String,
    pub role: String,
    pub disabled: bool,
}

/// Ce qu'un tour de conversation rapporte : les mots, et ce que les outils ont
/// produit en chemin.
#[derive(Debug, Clone, serde::Serialize)]
pub struct ChatReply {
    pub text: String,
    pub images: Vec<MediaResult>,
    /// La conversation dans laquelle ce tour a eu lieu. Le téléphone la garde
    /// pour continuer au lieu d'en ouvrir une autre au message suivant.
    pub conversation_id: String,
    pub approval: Option<ToolApprovalRequest>,
}

/// Télécharger un artefact et le rendre affichable par la vue web.
async fn fetch_artifact(
    client: &reqwest::Client,
    base: &str,
    token: &str,
    id: &str,
) -> Result<MediaResult, String> {
    let resp = client
        .get(format!("{base}/v1/artifacts/{id}/raw"))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("artefact {id} : {}", resp.status()));
    }
    let mime = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("image/png")
        .to_string();
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    Ok(MediaResult {
        name: format!("{id}.png"),
        mime,
        data_base64: base64_encode(&bytes),
    })
}

// ============================================================================
// Media generation — image and speech, produced on the machine at the other
// end. The phone sends the prompt and receives the finished file as base64,
// which the webview can render or play without a file server.
// ============================================================================

/// A generated file, ready to show: the payload is base64 because the phone's
/// webview has no access to the server's disk.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub struct MediaResult {
    pub name: String,
    pub mime: String,
    pub data_base64: String,
}

async fn fetch_media(route: &str, body: serde_json::Value) -> Result<MediaResult, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}{route}"))
        .bearer_auth(&session.token)
        .json(&body)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("Votre session a expiré. Reconnectez-vous.".into());
    }
    if !resp.status().is_success() {
        return Err(refus_du_serveur(resp).await);
    }
    resp.json::<MediaResult>().await.map_err(|e| e.to_string())
}

// ============================================================================
// Extensions — installées sur le serveur, pilotées d'ici. Ce qu'une extension
// apporte apparaît ensuite dans le Studio, sur le téléphone comme ailleurs.
// ============================================================================

/// Une extension du serveur, réduite à ce que le téléphone en montre.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PhoneExtension {
    pub name: String,
    #[serde(default)]
    pub display_name: String,
    #[serde(default)]
    pub version: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub capabilities: Vec<String>,
    /// Ce que l'extension ajoute à l'interface. Le téléphone en affiche deux
    /// choses : les boutons près du champ de saisie et les sections de
    /// réglages. Une extension de dictée doit poser son micro ici aussi —
    /// c'est même le téléphone qui en a le plus besoin.
    #[serde(default)]
    pub ui: ExtensionUi,
    /// Ce que l'extension demande, et ce qui lui est accordé : c'est ce que
    /// montre l'invite « Autoriser et activer ».
    #[serde(default)]
    pub permissions: Vec<PermissionDemandee>,
}

/// Une permission qu'une extension demande.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PermissionDemandee {
    /// `shell`, `network`, `files_write`…
    pub permission: String,
    #[serde(default)]
    pub reason: Option<String>,
    #[serde(default)]
    pub granted: bool,
}

/// Une figure du serveur, réduite à ce que le téléphone en montre.
///
/// Une figure est un rôle et un agencement : ce que le modèle reçoit avant
/// toute conversation (les consignes), avec quel modèle, quelle phrase
/// d'ouverture, et si elle lit la mémoire de l'utilisateur.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PhoneFigure {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    /// Ce que le modèle reçoit avant toute conversation. C'est le cœur.
    pub instructions: String,
    /// Le modèle qui la fait tourner. Absent : celui de l'application.
    #[serde(default)]
    pub model: Option<String>,
    /// Une première phrase, proposée à l'ouverture.
    #[serde(default)]
    pub opening: Option<String>,
    /// Vrai quand la figure lit la mémoire de l'utilisateur.
    #[serde(default)]
    pub uses_memory: bool,
    /// Les outils qu'elle a le droit d'appeler. Absents : tout ce que
    /// l'application propose.
    #[serde(default)]
    pub tools: Option<Vec<String>>,
}

/// Ce qu'une extension ajoute à l'interface du téléphone.
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct ExtensionUi {
    #[serde(default)]
    pub composer_actions: Vec<ComposerAction>,
    #[serde(default)]
    pub settings_sections: Vec<SettingsSection>,
}

/// Un bouton posé à côté du champ de saisie.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ComposerAction {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub icon: Option<String>,
    /// `insert` écrit un texte dans le champ ; `tool` appelle un outil.
    pub action: String,
    pub value: String,
    #[serde(default)]
    pub hint: Option<String>,
}

/// Une section de réglages apportée par une extension.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct SettingsSection {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub fields: Vec<SettingsField>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct SettingsField {
    pub key: String,
    pub label: String,
    pub kind: String,
    #[serde(default)]
    pub hint: Option<String>,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub default: Option<String>,
}

// Figures — un rôle, ses consignes, ses conversations. L'écran n'existe que
// si le serveur a une extension qui apporte la capacité `figures` ; ce qui
// suit est le pilotage. Les figures vivent sur le serveur : le téléphone ne
// fait que les lire et les confier à des conversations.

/// Toutes les figures du serveur.
#[tauri::command]
async fn list_figures() -> Result<Vec<PhoneFigure>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/figures"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    resp.json::<Vec<PhoneFigure>>()
        .await
        .map_err(|e| e.to_string())
}

/// Créer une figure, ou remplacer celle du même nom.
#[tauri::command]
async fn save_figure(
    name: String,
    description: Option<String>,
    instructions: String,
    model: Option<String>,
    opening: Option<String>,
    uses_memory: Option<bool>,
    tools: Option<Vec<String>>,
) -> Result<PhoneFigure, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/figures"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({
            "name": name,
            "description": description.unwrap_or_default(),
            "instructions": instructions,
            "model": model,
            "opening": opening,
            "uses_memory": uses_memory.unwrap_or(false),
            "tools": tools,
        }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    resp.json::<PhoneFigure>().await.map_err(|e| e.to_string())
}

/// Retirer une figure. Ses conversations restent, détachées.
#[tauri::command]
async fn delete_figure(id: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .delete(format!("{base}/v1/figures/{id}"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    Ok(())
}

/// Ouvrir une conversation tenue par une figure : une session neuve, confiée
/// d'emblée. Ses consignes seront versées au prompt de chacun de ses tours.
#[tauri::command]
async fn start_figure_chat(figure_id: String) -> Result<String, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/').to_string();
    let project_id = ensure_free_chat_project(&client, &server, &session.token).await?;
    let session_resp = client
        .post(format!("{base}/v1/projects/{project_id}/sessions"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "ephemeral": false }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !session_resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            session_resp.status()
        ));
    }
    let body: serde_json::Value = session_resp.json().await.map_err(|e| e.to_string())?;
    let session_id = body
        .get("id")
        .and_then(|x| x.as_str())
        .ok_or("Le serveur a renvoyé une session sans identifiant.")?
        .to_string();

    let attach = client
        .post(format!("{base}/v1/sessions/{session_id}/figure"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "figure_id": figure_id }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !attach.status().is_success() {
        return Err(format!(
            "Le serveur a refusé d'attacher la figure ({}).",
            attach.status()
        ));
    }
    Ok(session_id)
}

/// Une conversation d'une figure, telle que l'écran la liste.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PhoneFigureSession {
    pub id: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub last_message_at: Option<String>,
}

/// Les conversations d'une figure, la plus récente d'abord.
#[tauri::command]
async fn figure_sessions(figure_id: String) -> Result<Vec<PhoneFigureSession>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/figures/{figure_id}/sessions"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    resp.json::<Vec<PhoneFigureSession>>()
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn list_extensions() -> Result<Vec<PhoneExtension>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/extensions"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    resp.json::<Vec<PhoneExtension>>()
        .await
        .map_err(|e| e.to_string())
}

/// Appeler l'outil qu'un bouton d'extension désigne.
///
/// Le bouton nomme un outil, pas un serveur : c'est le serveur qui cherche
/// lequel de ses serveurs d'extensions le porte. Le téléphone ne fait que
/// transmettre ce que contient le champ de saisie, et rendre le texte obtenu.
#[tauri::command]
async fn run_composer_tool(tool: String, text: String) -> Result<String, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/tools/{tool}"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "text": text }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    let statut = resp.status();
    let corps: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    if !statut.is_success() {
        // Le serveur explique pourquoi — outil inconnu, extension éteinte.
        // Répéter son message vaut mieux qu'un code d'erreur.
        return Err(corps
            .pointer("/error/message")
            .and_then(|m| m.as_str())
            .unwrap_or("L'outil a échoué.")
            .to_string());
    }
    Ok(corps
        .get("text")
        .and_then(|t| t.as_str())
        .unwrap_or_default()
        .to_string())
}

/// Lire un asset textuel fourni par une extension active (son interface, par
/// exemple). Le serveur vérifie que le chemin reste dans le dossier du plugin.
#[tauri::command]
async fn read_extension_asset(extension_id: String, asset_path: String) -> Result<String, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let response = client
        .post(format!("{base}/v1/extensions/asset"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "extension_id": extension_id, "asset_path": asset_path }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    let status = response.status();
    let body: serde_json::Value = response.json().await.map_err(|error| error.to_string())?;
    if !status.is_success() {
        return Err(body
            .pointer("/error/message")
            .and_then(|message| message.as_str())
            .unwrap_or("Asset d'extension indisponible.")
            .to_string());
    }
    body.as_str()
        .map(str::to_string)
        .ok_or_else(|| "Le serveur a renvoyé un asset invalide.".into())
}

/// Appeler un outil MCP d'extension avec un objet de paramètres arbitraire.
#[tauri::command]
async fn invoke_extension_tool(tool: String, args: serde_json::Value) -> Result<String, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let response = client
        .post(format!("{base}/v1/tools/{tool}"))
        .bearer_auth(&session.token)
        .json(&args)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    let status = response.status();
    let body: serde_json::Value = response.json().await.map_err(|error| error.to_string())?;
    if !status.is_success() {
        return Err(body
            .pointer("/error/message")
            .and_then(|message| message.as_str())
            .unwrap_or("L'outil de l'extension a échoué.")
            .to_string());
    }
    let text = body
        .get("text")
        .and_then(|value| value.as_str())
        .map(str::to_string)
        .unwrap_or_else(|| body.to_string());
    Ok(text)
}

/// Les réglages déclarés par les extensions, tels qu'ils sont sur le serveur.
///
/// Les clés sont `extension.champ`. Le téléphone n'en garde pas de copie :
/// c'est le serveur qui exécutera, c'est lui qui fait foi.
#[tauri::command]
async fn extension_config() -> Result<std::collections::HashMap<String, String>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/extensions/config"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Ok(std::collections::HashMap::new());
    }
    Ok(resp.json().await.unwrap_or_default())
}

/// Écrire un réglage d'extension. Une valeur vide l'efface.
#[tauri::command]
async fn set_extension_config(extension: String, key: String, value: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/extensions/{extension}/config"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "key": key, "value": value }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status().is_success() {
        return Ok(());
    }
    Err(format!(
        "Le serveur a refusé la demande ({}).",
        resp.status()
    ))
}

/// Les modèles installés sur le serveur, pour les réglages qui en demandent un.
#[tauri::command]
async fn list_models() -> Result<Vec<String>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    // La même liste que celle du modèle des micro-tâches : ce sont les modèles
    // de conversation installés, et il n'y a pas de raison d'en tenir deux.
    let resp = client
        .get(format!("{base}/v1/assistance/micro-model"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Ok(Vec::new());
    }
    let corps: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    Ok(corps
        .get("available")
        .and_then(|a| a.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|m| m.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default())
}

/// Installer une extension du catalogue. `source` est un `propriétaire/dépôt`.
#[tauri::command]
async fn install_extension(source: String) -> Result<PhoneExtension, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/extensions/install"))
        .bearer_auth(&session.token)
        // Le téléchargement se fait sur le serveur ; il peut prendre du temps.
        .timeout(std::time::Duration::from_secs(180))
        .json(&serde_json::json!({ "source": source, "scope": "user" }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let corps = resp.text().await.unwrap_or_default();
        let message = serde_json::from_str::<serde_json::Value>(&corps)
            .ok()
            .and_then(|v| {
                v.pointer("/error/message")
                    .and_then(|m| m.as_str())
                    .map(str::to_string)
            })
            .unwrap_or_else(|| format!("Le serveur a refusé l'installation ({status})."));
        return Err(message);
    }
    resp.json::<PhoneExtension>()
        .await
        .map_err(|e| e.to_string())
}

/// « Autoriser et activer » : le serveur accorde les permissions demandées et
/// active l'extension. Sans cela, une extension installée depuis le téléphone
/// restait éteinte, et rien de ce qu'elle apporte n'apparaissait.
#[tauri::command]
async fn activate_extension(name: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/extensions/{name}/activate"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::NOT_FOUND {
        return Err(
            "Le serveur ne sait pas encore activer une extension d'ici : mettez-le à jour.".into(),
        );
    }
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé l'activation ({}).",
            resp.status()
        ));
    }
    Ok(())
}

#[tauri::command]
async fn set_extension_enabled(name: String, enabled: bool) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let verbe = if enabled { "enable" } else { "disable" };
    let resp = client
        .post(format!("{base}/v1/extensions/{name}/{verbe}"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!("Le serveur a refusé ({}).", resp.status()));
    }
    Ok(())
}

#[tauri::command]
async fn remove_extension(name: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .delete(format!("{base}/v1/extensions/{name}"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!("Le serveur a refusé ({}).", resp.status()));
    }
    Ok(())
}

/// Un point d'avancement du téléchargement d'un modèle, envoyé à l'écran au
/// fil de l'eau — comme celui de la mise à jour, par un canal, pas une
/// promesse.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub struct ModelPullProgress {
    pub downloaded: u64,
    /// Absent quand le serveur n'a pas annoncé de taille : barre indéterminée.
    pub total: Option<u64>,
    pub percentage: Option<u8>,
    /// Une phase en cours : « Installation des compagnons… ».
    pub message: Option<String>,
}

/// Installer un modèle du catalogue : le serveur télécharge le fichier (ou
/// le dépôt HuggingFace) dans son dossier de modèles, et répond par un flux
/// d'événements dont on transmet chaque avancement à l'écran.
#[tauri::command]
async fn pull_model(
    url: String,
    companions: Option<Vec<serde_json::Value>>,
    on_progress: tauri::ipc::Channel<ModelPullProgress>,
) -> Result<serde_json::Value, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/models/pull"))
        .bearer_auth(&session.token)
        // Les poids font des centaines de Mo à plusieurs Go : on laisse le
        // temps au serveur de les télécharger.
        .timeout(std::time::Duration::from_secs(3600))
        // Les fichiers compagnons qu'un morph déclare (VAE, encodeur de texte…)
        // partent avec le modèle : sans eux, il ne se charge pas.
        .json(&serde_json::json!({ "url": url, "companions": companions.unwrap_or_default() }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let corps = resp.text().await.unwrap_or_default();
        let message = serde_json::from_str::<serde_json::Value>(&corps)
            .ok()
            .and_then(|v| {
                v.pointer("/error/message")
                    .and_then(|m| m.as_str())
                    .map(str::to_string)
            })
            .unwrap_or_else(|| format!("Le serveur a refusé l'installation ({status})."));
        return Err(message);
    }

    // Le serveur répond en événements (`data: {...}`), comme pour le chat ;
    // on garde les points d'avancement et le dernier, qui porte le résultat.
    let mut flux = resp.bytes_stream();
    let mut tampon = String::new();
    let mut resultat: Option<serde_json::Value> = None;
    while let Some(morceau) = flux.next().await {
        let morceau = morceau.map_err(|e| format!("téléchargement interrompu : {e}"))?;
        tampon.push_str(&String::from_utf8_lossy(&morceau));
        while let Some(sep) = tampon.find("\n\n") {
            let bloc = tampon[..sep].to_string();
            tampon.drain(..=sep + 1);
            let Some(donnees) = bloc
                .lines()
                .find_map(|l| l.strip_prefix("data:").map(str::trim))
            else {
                continue;
            };
            let ev: serde_json::Value = match serde_json::from_str(donnees) {
                Ok(v) => v,
                Err(_) => continue,
            };
            if ev.get("done").and_then(|d| d.as_bool()).unwrap_or(false) {
                resultat = Some(ev);
            } else if let Some(msg) = ev.get("error").and_then(|e| e.as_str()) {
                return Err(msg.to_string());
            } else {
                let _ = on_progress.send(ModelPullProgress {
                    downloaded: ev.get("downloaded").and_then(|v| v.as_u64()).unwrap_or(0),
                    total: ev.get("total").and_then(|v| v.as_u64()),
                    percentage: ev
                        .get("percentage")
                        .and_then(|v| v.as_u64())
                        .map(|v| v as u8),
                    message: ev
                        .get("message")
                        .and_then(|v| v.as_str())
                        .map(str::to_string),
                });
            }
        }
    }
    resultat.ok_or_else(|| "Le serveur n'a pas confirmé la fin du téléchargement.".to_string())
}

/// Retirer un modèle installé : le serveur efface ses fichiers (le fichier,
/// ou le dossier entier pour un dépôt). Les compagnons partagés (VAE,
/// encodeur) restent, pour ne pas casser les autres modèles.
#[tauri::command]
async fn remove_model(name: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .delete(format!("{base}/v1/models/{name}"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("Votre session a expiré. Reconnectez-vous.".into());
    }
    if !resp.status().is_success() {
        let status = resp.status();
        let corps = resp.text().await.unwrap_or_default();
        let message = serde_json::from_str::<serde_json::Value>(&corps)
            .ok()
            .and_then(|v| {
                v.pointer("/error/message")
                    .and_then(|m| m.as_str())
                    .map(str::to_string)
            })
            .unwrap_or_else(|| format!("Le serveur a refusé le retrait ({status})."));
        return Err(message);
    }
    Ok(())
}

// ============================================================================
// Mémoire de l'utilisateur — elle vit sur le serveur, parce que c'est là que
// le modèle la lit. Le téléphone ne fait que la montrer et la corriger.
// ============================================================================

/// Une fiche retenue, telle que le serveur la renvoie — un sujet, pas une
/// phrase. `details` s'accumule au fil des conversations ; `summary` est ce
/// que la liste montre sans ouvrir la fiche.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct MemoryEntry {
    pub id: String,
    /// `vous`, `sujets`, `zones` ou `personnes`.
    pub group: String,
    pub title: String,
    pub summary: String,
    #[serde(default)]
    pub details: Vec<String>,
    #[serde(default)]
    pub source: String,
}

#[tauri::command]
async fn list_memory() -> Result<Vec<MemoryEntry>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/memory"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::NOT_FOUND {
        return Err("Ce serveur est trop ancien pour tenir une mémoire.".into());
    }
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    let body: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    // Le service répond `{ "entries": [...] }` ; un tableau nu est accepté
    // aussi, pour ne pas casser sur une variante de forme.
    let brut = body.get("entries").cloned().unwrap_or(body);
    serde_json::from_value(brut).map_err(|e| e.to_string())
}

#[tauri::command]
async fn remember(group: String, title: String, detail: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/memory"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "group": group, "title": title, "detail": detail }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!("Le serveur a refusé ({}).", resp.status()));
    }
    Ok(())
}

/// Retire un détail précis d'une fiche, en gardant les autres. Le téléphone
/// n'a pas de commande dédiée côté serveur pour ça : il relit la fiche,
/// filtre localement, et pose la liste réduite — même geste que la
/// correction d'un résumé.
#[tauri::command]
async fn remove_memory_detail(id: String, detail: String) -> Result<(), String> {
    let entries = list_memory().await?;
    let Some(entry) = entries.into_iter().find(|e| e.id == id) else {
        return Err("fiche introuvable".into());
    };
    let restants: Vec<String> = entry.details.into_iter().filter(|d| d != &detail).collect();
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .put(format!("{base}/v1/memory/{id}/details"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({ "details": restants }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!("Le serveur a refusé ({}).", resp.status()));
    }
    Ok(())
}

#[tauri::command]
async fn forget(id: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .delete(format!("{base}/v1/memory/{id}"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!("Le serveur a refusé ({}).", resp.status()));
    }
    Ok(())
}

/// Où déposer une image que l'utilisateur veut garder.
///
/// Sur Android, le dossier public « Pictures » n'est pas accessible en
/// écriture sans une permission de stockage que l'application ne demande pas.
/// Le dossier externe propre à l'application, lui, l'est toujours, et un
/// gestionnaire de fichiers ou un branchement USB y accède. On rend le chemin
/// pour pouvoir le dire à l'utilisateur : une image « enregistrée » quelque
/// part d'introuvable ne serait pas enregistrée.
fn pictures_dir(app: &tauri::AppHandle) -> std::path::PathBuf {
    use tauri::Manager as _;
    // Le dossier de cache est celui que le fournisseur de fichiers déclare :
    // c'est de là qu'Android accepte de passer l'image à une autre
    // application. Le stockage public, lui, est fermé depuis Android 10 sans
    // passer par la médiathèque du système ; un fichier écrit ailleurs serait
    // enregistré nulle part d'utile.
    if let Ok(cache) = app.path().app_cache_dir() {
        let dir = cache.join("images");
        if std::fs::create_dir_all(&dir).is_ok() {
            return dir;
        }
    }
    let repli = locaryn_config::default_data_dir().join("images");
    let _ = std::fs::create_dir_all(&repli);
    repli
}

/// Décoder du base64 standard. L'inverse de ce que le serveur a encodé.
fn base64_decode(texte: &str) -> Result<Vec<u8>, String> {
    fn valeur(c: u8) -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some((c - b'A') as u32),
            b'a'..=b'z' => Some((c - b'a') as u32 + 26),
            b'0'..=b'9' => Some((c - b'0') as u32 + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let filtre: Vec<u8> = texte
        .bytes()
        .filter(|c| !c.is_ascii_whitespace() && *c != b'=')
        .collect();
    let mut sortie = Vec::with_capacity(filtre.len() / 4 * 3);
    for morceau in filtre.chunks(4) {
        let mut accumulateur = 0u32;
        for (i, c) in morceau.iter().enumerate() {
            let v = valeur(*c).ok_or("données illisibles")?;
            accumulateur |= v << (18 - 6 * i as u32);
        }
        sortie.push((accumulateur >> 16) as u8);
        if morceau.len() > 2 {
            sortie.push((accumulateur >> 8) as u8);
        }
        if morceau.len() > 3 {
            sortie.push(accumulateur as u8);
        }
    }
    Ok(sortie)
}

/// Enregistrer une image reçue, et dire où elle est allée.
#[tauri::command]
fn save_image(app: tauri::AppHandle, name: String, data_base64: String) -> Result<String, String> {
    let octets = base64_decode(&data_base64)?;
    // Un nom venu du serveur ne décide pas d'un chemin : on ne garde que le
    // dernier segment, jamais un « ../ ».
    let feuille = std::path::Path::new(&name)
        .file_name()
        .and_then(|n| n.to_str())
        .filter(|n| !n.is_empty())
        .unwrap_or("locaryn.png");
    let mut chemin = pictures_dir(&app).join(feuille);
    // Ne jamais écraser : on numérote.
    let mut n = 1;
    while chemin.exists() {
        let tige = std::path::Path::new(feuille)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("locaryn");
        let ext = std::path::Path::new(feuille)
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("png");
        chemin = pictures_dir(&app).join(format!("{tige}-{n}.{ext}"));
        n += 1;
    }
    std::fs::write(&chemin, octets).map_err(|e| format!("écriture impossible : {e}"))?;

    // Le fichier est écrit, puis confié au système : c'est là que la personne
    // choisit ce qu'elle en fait — la ranger dans la galerie, l'envoyer, la
    // garder. Un fichier déposé dans un dossier d'application et jamais
    // proposé serait un enregistrement pour personne.
    #[cfg(target_os = "android")]
    {
        use tauri_plugin_opener::OpenerExt as _;
        if let Err(e) = app
            .opener()
            .open_path(chemin.to_string_lossy(), None::<&str>)
        {
            tracing::warn!(error = %e, "image enregistrée mais non proposée au système");
        }
    }

    Ok(chemin
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| chemin.to_string_lossy().to_string()))
}

/// Un modèle proposé au téléphone, et s'il peut réellement produire.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct MediaModel {
    pub name: String,
    pub ready: bool,
    /// Ce qui manque, dit à l'utilisateur. Vide quand `ready`.
    #[serde(default)]
    pub missing: Vec<String>,
}

/// Which models the machine can generate with. `kind` is "image" or "audio".
///
/// Le serveur détaille les modèles d'image : certains sont des poids de
/// diffusion seuls et ne produiront rien sans leurs encodeurs. Un serveur plus
/// ancien ne renvoie que des noms — on les considère alors utilisables, faute
/// de mieux, plutôt que de vider la liste.
#[tauri::command]
async fn list_media_models(kind: String) -> Result<Vec<MediaModel>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/media/models?kind={kind}"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|e| format!("transport: {e}"))?;
    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("Votre session a expiré. Reconnectez-vous.".into());
    }
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la demande ({}).",
            resp.status()
        ));
    }
    let body: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    if let Some(details) = body.get("details") {
        if let Ok(models) = serde_json::from_value::<Vec<MediaModel>>(details.clone()) {
            return Ok(models);
        }
    }
    Ok(body
        .get("models")
        .and_then(|m| m.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|v| v.as_str())
                .map(|name| MediaModel {
                    name: name.to_string(),
                    ready: true,
                    missing: Vec::new(),
                })
                .collect()
        })
        .unwrap_or_default())
}

/// Generate speech on the machine at the other end.
#[tauri::command]
async fn generate_audio(
    model: String,
    text: String,
    speed: Option<f32>,
    language: Option<String>,
) -> Result<MediaResult, String> {
    fetch_media(
        "/v1/media/audio",
        serde_json::json!({
            "model": model,
            "text": text,
            "speed": speed,
            "language": language,
        }),
    )
    .await
}

#[tauri::command]
async fn current_user() -> Result<UserProfile, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/auth/me"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Ok(UserProfile {
            id: None,
            username: session.username,
            role: "member".into(),
            server_url: server.current_url,
        });
    }
    let body: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    Ok(UserProfile {
        id: body.get("id").and_then(|v| v.as_str()).map(str::to_string),
        username: body
            .get("username")
            .and_then(|v| v.as_str())
            .unwrap_or(&session.username)
            .to_string(),
        role: body
            .get("role")
            .and_then(|v| v.as_str())
            .unwrap_or("member")
            .to_string(),
        server_url: server.current_url,
    })
}

#[tauri::command]
async fn change_password(current: String, nouveau: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/auth/password"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({
            "current": current,
            "nouveau": nouveau
        }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::FORBIDDEN {
        return Err("Le mot de passe actuel est incorrect.".into());
    }
    if !resp.status().is_success() {
        return Err(format!(
            "Échec du changement de mot de passe ({}).",
            resp.status()
        ));
    }
    Ok(())
}

#[tauri::command]
async fn list_server_users() -> Result<Vec<PhoneUserSummary>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/users"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::FORBIDDEN {
        return Err("Droits administrateur requis.".into());
    }
    if !resp.status().is_success() {
        return Err(format!("Le serveur a renvoyé {}.", resp.status()));
    }
    resp.json::<Vec<PhoneUserSummary>>()
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn create_server_user(
    username: String,
    password: String,
    is_admin: Option<bool>,
) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/users"))
        .bearer_auth(&session.token)
        .json(&serde_json::json!({
            "username": username,
            "password": password,
            "is_admin": is_admin.unwrap_or(false),
        }))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::FORBIDDEN {
        return Err("Droits administrateur requis.".into());
    }
    if resp.status() == reqwest::StatusCode::CONFLICT {
        return Err("Ce nom d'utilisateur existe déjà ou le mot de passe est trop court.".into());
    }
    if !resp.status().is_success() {
        return Err(format!(
            "Le serveur a refusé la création ({}).",
            resp.status()
        ));
    }
    Ok(())
}

#[tauri::command]
async fn delete_server_user(user_id: String) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .delete(format!("{base}/v1/users/{user_id}"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::FORBIDDEN {
        return Err("Droits administrateur requis.".into());
    }
    if !resp.status().is_success() {
        return Err(format!("Le serveur a renvoyé {}.", resp.status()));
    }
    Ok(())
}

/// Les questions du modèle qui attendent une réponse, telles que le service les
/// garde.
#[tauri::command]
async fn list_attention() -> Result<Vec<serde_json::Value>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/attention"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if !resp.status().is_success() {
        return Err(format!("Le serveur a répondu {}.", resp.status()));
    }
    resp.json().await.map_err(|e| e.to_string())
}

/// Les sous-agents au travail pour cette conversation, avec l'accord que chacun
/// attend. Vide sans équipe, ou avec un service qui n'en lance pas encore.
#[tauri::command]
async fn list_sub_agents(id: String) -> Result<Vec<serde_json::Value>, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .get(format!("{base}/v1/sessions/{id}/agents"))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(Vec::new());
    }
    if !resp.status().is_success() {
        return Err(format!("Le serveur a répondu {}.", resp.status()));
    }
    resp.json().await.map_err(|e| e.to_string())
}

/// Répondre à une question du modèle ; ni choix ni texte la passe.
#[tauri::command]
async fn answer_attention(
    id: String,
    choice: Option<String>,
    text: Option<String>,
) -> Result<(), String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let route = format!("{base}/v1/attention/{id}");
    let demande = if choice.is_none() && text.is_none() {
        client.delete(route)
    } else {
        client
            .post(route)
            .json(&serde_json::json!({ "choice": choice, "text": text }))
    };
    let resp = demande
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    // 404 : tranchée ailleurs, ou la réponse a été arrêtée. Rien à refaire.
    if !resp.status().is_success() && resp.status() != reqwest::StatusCode::NOT_FOUND {
        return Err(format!("Le serveur a répondu {}.", resp.status()));
    }
    Ok(())
}

/// Rend faux quand la demande était déjà close : tranchée ailleurs, ou par un
/// passage en Autonome.
#[tauri::command]
async fn approve_tool_call(decision: ToolApprovalDecision) -> Result<bool, String> {
    let (client, server, session) = authenticated()?;
    let base = server.current_url.trim_end_matches('/');
    let resp = client
        .post(format!("{base}/v1/approvals"))
        .bearer_auth(&session.token)
        .json(&corps_approbation(&decision))
        .send()
        .await
        .map_err(|_| unreachable(&server))?;
    if resp.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(false);
    }
    if !resp.status().is_success() {
        return Err(refus_du_serveur(resp).await);
    }
    Ok(true)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init());

    // The camera plugin only exists on a phone. Registering it unconditionally
    // would stop the desktop build, which is what the layout is developed on.
    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_barcode_scanner::init());

    builder
        .invoke_handler(tauri::generate_handler![
            send_message_stream,
            context_status,
            session_trust,
            delete_session,
            set_session_trust,
            compress_context,
            extract_document,
            marketplace,
            extension_catalog,
            suggest_followups,
            rewind_last_message,
            cancel_message,
            deposit_message,
            withdraw_message,
            status,
            register_server,
            register_address,
            discover_servers,
            known_servers,
            select_server,
            reconnect_active_server,
            sign_in,
            sign_out,
            current_user,
            change_password,
            list_server_users,
            create_server_user,
            delete_server_user,
            approve_tool_call,
            list_attention,
            list_sub_agents,
            answer_attention,
            send_message,
            list_media_models,
            list_conversations,
            list_projects,
            list_project_conversations,
            archive_session,
            move_session,
            create_project,
            list_archived,
            load_conversation,
            list_memory,
            remember,
            remove_memory_detail,
            forget,
            list_extensions,
            list_figures,
            save_figure,
            delete_figure,
            start_figure_chat,
            figure_sessions,
            run_composer_tool,
            read_extension_asset,
            invoke_extension_tool,
            extension_config,
            set_extension_config,
            list_models,
            install_extension,
            set_extension_enabled,
            activate_extension,
            remove_extension,
            pull_model,
            remove_model,
            save_image,
            generate_audio,
            pairing::apply_pairing_link,
            pairing::read_connect_link,
            pairing::announce_pairing,
            pairing::confirm_pairing,
            pairing::redeem_login_code,
            server_capabilities,
            list_capabilities,
            update::check_update,
            update::install_update,
            update::resume_install,
        ])
        .setup(|app| {
            // On Android the native process has no home directory (`$HOME` is
            // `/`), so `dirs::home_dir()` would point the whole data layout at
            // `/.locaryn` — read-only, and `servers::save` fails with
            // `Read-only file system`. Tauri knows the real per-app directory
            // (`filesDir`, writable); make it the home so `locaryn-config`
            // resolves `~/.locaryn` inside it.
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                if let Ok(dir) = app.path().app_data_dir() {
                    std::env::set_var("HOME", &dir);
                }
            }
            #[cfg(not(target_os = "android"))]
            let _ = app;
            // A `locaryn://` link opened from outside — the camera app, a
            // message — arrives as a launch argument or a new-intent event.
            // The frontend asks for it rather than having it pushed, so a link
            // that arrives before the interface exists is not lost.
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erreur au démarrage de Locaryn");
}

#[cfg(test)]
mod approbation_tests {
    use super::{corps_approbation, ToolApprovalDecision};

    fn decision(allow: bool, scope: &str) -> ToolApprovalDecision {
        ToolApprovalDecision {
            call_id: "call_42".into(),
            tool: "write_file".into(),
            allow,
            scope: scope.into(),
        }
    }

    #[test]
    fn un_accord_porte_ce_que_le_service_attend() {
        assert_eq!(
            corps_approbation(&decision(true, "always")),
            serde_json::json!({
                "call_id": "call_42",
                "tool": "write_file",
                "decision": "allow",
                "scope": "always",
            })
        );
    }

    #[test]
    fn un_refus_dit_deny() {
        assert_eq!(
            corps_approbation(&decision(false, "once"))["decision"],
            "deny"
        );
    }
}

#[cfg(test)]
mod base64_aller_retour {
    use super::base64_decode;
    use locaryn_shared_types::base64_encode;

    #[test]
    fn ce_qui_est_encode_se_decode() {
        for cas in [
            &b""[..],
            b"f",
            b"fo",
            b"foo",
            b"foobar",
            &[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A],
        ] {
            assert_eq!(base64_decode(&base64_encode(cas)).unwrap(), cas);
        }
    }

    #[test]
    fn les_caracteres_invalides_sont_refuses() {
        assert!(base64_decode("!!!!").is_err());
    }
}

#[cfg(test)]
mod adresse_tests {
    use super::normalise_address;

    #[test]
    fn une_ip_seule_recoit_schema_et_port() {
        assert_eq!(
            normalise_address("192.168.1.20").unwrap(),
            "https://192.168.1.20:7474"
        );
    }

    #[test]
    fn le_port_ecrit_est_respecte() {
        assert_eq!(
            normalise_address(" 192.168.1.20:9000 ").unwrap(),
            "https://192.168.1.20:9000"
        );
    }

    #[test]
    fn https_et_barre_finale() {
        assert_eq!(
            normalise_address("https://maison.local/").unwrap(),
            "https://maison.local:7474"
        );
    }

    #[test]
    fn un_nom_dhote_sans_port_reste_un_nom_dhote() {
        // Le « : » d'un IPv6 entre crochets ne doit pas passer pour un port.
        assert_eq!(
            normalise_address("[fe80::1]").unwrap(),
            "https://[fe80::1]:7474"
        );
    }

    #[test]
    fn une_adresse_locale_ne_se_fie_qu_a_l_autorite_du_serveur() {
        for local in [
            "https://192.168.1.20:7474",
            "https://[fe80::1]:7474",
            "https://pc-salon:7474",
            "https://pc-salon.local:7474",
        ] {
            assert!(super::sur_le_reseau_local(local), "{local}");
        }
        for domaine in ["https://abc.trycloudflare.com", "https://chat.exemple.fr"] {
            assert!(!super::sur_le_reseau_local(domaine), "{domaine}");
        }
    }

    #[test]
    fn une_conversation_effacee_se_dit_clairement() {
        let statut = reqwest::StatusCode::NOT_FOUND;
        let absente = r#"{"error":{"code":"session_not_found","message":"x"}}"#;
        assert!(super::phrase_du_refus(statut, absente).contains("n'existe plus"));
        let autre = r#"{"error":{"code":"y","message":"Modèle absent."}}"#;
        assert_eq!(super::phrase_du_refus(statut, autre), "Modèle absent.");
        assert!(super::phrase_du_refus(statut, "<html>").contains("404"));
    }

    #[test]
    fn refus_du_vide_et_des_schemas_inconnus() {
        assert!(normalise_address("   ").is_err());
        assert!(normalise_address("ftp://serveur").is_err());
        assert!(
            normalise_address("http://192.168.1.20").is_err(),
            "jamais de clair"
        );
    }
}

#[cfg(test)]
mod autorite_tests {
    use super::{autorite_acceptee, servers::KnownServer};
    use std::io::{Read as _, Write as _};

    /// Un serveur HTTPS d'une seule réponse, avec ce certificat ; rend son adresse.
    fn servir(dossier: &std::path::Path) -> String {
        let (cert, cle) =
            locaryn_config::mtls::ensure_server_cert(dossier, vec!["localhost".into()]).unwrap();
        let der = |f, genre| {
            let pem = std::fs::read_to_string(f).unwrap();
            locaryn_config::mtls::pem_blocks(&pem, genre).remove(0)
        };
        let fournisseur = std::sync::Arc::new(rustls::crypto::ring::default_provider());
        let config = rustls::ServerConfig::builder_with_provider(fournisseur)
            .with_safe_default_protocol_versions()
            .unwrap()
            .with_no_client_auth()
            .with_single_cert(
                vec![der(cert, "CERTIFICATE").into()],
                der(cle, "PRIVATE KEY").try_into().unwrap(),
            )
            .unwrap();
        let ecoute = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("https://{}", ecoute.local_addr().unwrap());
        std::thread::spawn(move || {
            let (tcp, _) = ecoute.accept().unwrap();
            let tls = rustls::ServerConnection::new(std::sync::Arc::new(config)).unwrap();
            let mut flux = rustls::StreamOwned::new(tls, tcp);
            // Le client qui refuse le certificat raccroche ici : c'est l'essai.
            if flux.read(&mut [0u8; 2048]).is_ok() {
                let reponse = "HTTP/1.1 200 OK\r\ncontent-length: 2\r\nconnection: close\r\n\r\n{}";
                flux.write_all(reponse.as_bytes()).unwrap();
            }
        });
        url
    }

    fn serveur(url: &str, authority_pem: &str) -> KnownServer {
        KnownServer {
            key_id: "essai".into(),
            name: "essai".into(),
            home_url: url.into(),
            current_url: url.into(),
            authority_pem: authority_pem.into(),
            travelling: false,
            access_mode: String::new(),
            client_pem: String::new(),
        }
    }

    /// L'autorité publiée n'est retenue que si elle signe le certificat servi.
    #[test]
    fn une_autorite_qui_ne_signe_pas_le_certificat_n_est_pas_retenue() {
        let d = std::env::temp_dir().join(format!("locaryn-autorite-{}", std::process::id()));
        let (ici, entreprise) = (d.join("ici"), d.join("entreprise"));
        let autorite = locaryn_config::mtls::authority(&ici).unwrap().cert_pem;
        let essai =
            |url: &str| tauri::async_runtime::block_on(autorite_acceptee(&serveur(url, &autorite)));
        assert_eq!(essai(&servir(&ici)), Ok(true), "son propre certificat");
        assert_eq!(
            essai(&servir(&entreprise)),
            Ok(false),
            "un autre certificat"
        );
        let ferme = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let adresse = format!("https://{}", ferme.local_addr().unwrap());
        drop(ferme);
        assert_eq!(essai(&adresse), Ok(true), "une panne ne dit rien");
        std::fs::remove_dir_all(&d).unwrap();
    }
}

#[cfg(test)]
mod slugify_tests {
    use super::slugify;

    #[test]
    fn un_nom_de_projet_devient_un_chemin_stable() {
        assert_eq!(slugify("Jardin d'été"), "jardin-d-été");
        assert_eq!(slugify("  Projet   Web  "), "projet-web");
    }

    #[test]
    fn un_nom_sans_lettres_reste_utilisable() {
        assert_eq!(slugify("!!!"), "projet");
        assert_eq!(slugify(""), "projet");
    }
}

#[cfg(test)]
mod config_tests {
    /// Sans `app.windows`, Tauri démarre sans créer la moindre fenêtre : sur
    /// Android l'activité s'ouvre, le thème peint le fond, et l'utilisateur
    /// regarde un écran vide. Aucun plantage, aucune trace — c'est le bogue le
    /// plus silencieux du projet, et il a été livré. Ce test relit le fichier
    /// de configuration réel pour qu'il ne puisse plus repartir vide.
    #[test]
    fn la_configuration_declare_une_fenetre() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).expect("tauri.conf.json");
        let fenetres = conf["app"]["windows"]
            .as_array()
            .expect("app.windows doit exister");
        assert!(
            !fenetres.is_empty(),
            "app.windows est vide : l'application s'ouvrirait sur un écran noir"
        );
        assert_eq!(fenetres[0]["url"], "index.html");
    }

    /// Android tire son `versionCode` de ce numéro. En retard, le système
    /// annonce une vieille version ; absent, le code retombe à 1 et le
    /// téléphone refuse la mise à jour par-dessus l'application installée.
    #[test]
    fn la_version_android_suit_celle_de_l_application() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).expect("tauri.conf.json");
        assert_eq!(conf["version"], env!("CARGO_PKG_VERSION"));
    }
}
