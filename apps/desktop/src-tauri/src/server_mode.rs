//! Turning the desktop application into a shared server.
//!
//! The app does not serve HTTP itself: it supervises `locaryn-daemon`, which
//! already carries the authentication, the TLS and the account model. Adding a
//! second HTTP implementation inside Tauri would mean two places to keep
//! correct, and the security-critical one would be the one nobody tested.
//!
//! So the checkbox starts a process, and everything the daemon guarantees —
//! authentication mandatory off loopback, TLS, refusing to start with no
//! account — applies unchanged.

use serde::{Deserialize, Serialize};
use std::sync::Mutex;

/// Stop the daemon owned by the desktop shell. This is intentionally the only
/// owner-facing shutdown path: closing or quitting Locaryn must not leave a
/// server behind listening on the user's machine.
pub fn stop_daemon() {
    if let Ok(mut guard) = CHILD.lock() {
        if let Some(mut child) = guard.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
    // Le moteur du service survit parfois à son arrêt (hors de Windows, rien
    // ne l'y rattache). Seuls ceux de Locaryn : un autre logiciel garde le sien.
    locaryn_provider_supervisor::moteurs_lances::arreter();
}

/// The supervised daemon, if we started one.
static CHILD: Mutex<Option<std::process::Child>> = Mutex::new(None);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
pub struct ServerStatus {
    pub running: bool,
    /// Address it listens on, e.g. `0.0.0.0`.
    pub bind: String,
    pub port: u16,
    /// What clients should be given. Empty while stopped.
    pub url: String,
    /// Accounts on this machine. Zero means the daemon will refuse to expose.
    pub accounts: u32,
    /// Certificate fingerprint, once one exists.
    pub fingerprint: Option<String>,
    /// Empreinte de l'autorité de cette machine : celle qu'un autre PC
    /// affiche avant d'y envoyer un mot de passe (« Modèle d'un autre PC »).
    pub authority_fingerprint: Option<String>,
    /// Why the server cannot start right now, if it cannot.
    pub blocker: Option<String>,
}

fn daemon_binary() -> Option<std::path::PathBuf> {
    let name = if cfg!(windows) {
        "locaryn-daemon.exe"
    } else {
        "locaryn-daemon"
    };
    let name_triplet = if cfg!(windows) {
        "locaryn-daemon-x86_64-pc-windows-msvc.exe"
    } else {
        "locaryn-daemon-x86_64-unknown-linux-gnu"
    };
    let mut candidates = Vec::new();

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join(name));
            candidates.push(dir.join(name_triplet));
            candidates.push(dir.join("binaries").join(name));
            candidates.push(dir.join("binaries").join(name_triplet));
            candidates.push(dir.join("..").join(name));
            candidates.push(dir.join("..").join(name_triplet));
            candidates.push(dir.join("..").join("servers").join(name));
            candidates.push(
                dir.join("..")
                    .join("..")
                    .join("target")
                    .join("debug")
                    .join(name),
            );
            candidates.push(
                dir.join("..")
                    .join("..")
                    .join("target")
                    .join("release")
                    .join(name),
            );
        }
    }

    let bin = locaryn_config::bin_dir();
    candidates.push(bin.join(name));
    candidates.push(bin.join("servers").join(name));
    candidates.push(locaryn_config::global_dir().join("bin").join(name));

    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("target").join("debug").join(name));
        candidates.push(cwd.join("target").join("release").join(name));
        candidates.push(cwd.join("release").join("servers").join(name));
        candidates.push(
            cwd.join("..")
                .join("..")
                .join("target")
                .join("debug")
                .join(name),
        );
        candidates.push(
            cwd.join("..")
                .join("..")
                .join("target")
                .join("release")
                .join(name),
        );
    }

    candidates.into_iter().find(|candidate| candidate.is_file())
}

fn chemin_du_journal() -> std::path::PathBuf {
    locaryn_config::global_dir().join("logs").join("daemon.log")
}

/// Le journal du service, partagé avec `locaryn daemon logs`.
///
/// La sortie était jetée : quand le service refusait de démarrer — port déjà
/// pris, base illisible — l'écran affichait « arrêté » sans jamais dire
/// pourquoi, et il ne restait rien à lire pour le comprendre.
fn daemon_log() -> Option<std::process::Stdio> {
    let path = chemin_du_journal();
    std::fs::create_dir_all(path.parent()?).ok()?;
    let file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .ok()?;
    Some(std::process::Stdio::from(file))
}

/// Addresses this machine can be reached on, for the UI to display.
///
/// Sur un fil à part : lire les cartes réseau peut attendre une passerelle
/// muette, et l'état du service est demandé toutes les trois secondes.
pub async fn adresse_reseau() -> Result<String, String> {
    tokio::task::spawn_blocking(locaryn_travel::adresse_locale::adresse_a_donner)
        .await
        .map_err(|e| format!("adresse de cette machine : {e}"))
}

/// L'empreinte du certificat que le service présente vraiment : celui signé
/// par l'autorité locale (celle que le QR transmet), ou à défaut l'ancien
/// auto-signé d'une installation qui n'en a pas encore émis.
/// Un client vers le service local de cette machine, qui vérifie son
/// certificat (son empreinte est connue : c'est celle que l'écran affiche).
/// Sans elle, chaque appel acceptait n'importe quel certificat — et le
/// journal le rappelait toutes les trois secondes.
pub fn client_local(delai: std::time::Duration) -> Result<reqwest::Client, String> {
    crate::secure_client::build(None, None, read_fingerprint().as_deref(), delai)
}

fn read_fingerprint() -> Option<String> {
    let data = locaryn_config::default_data_dir();
    let (emis, _) = locaryn_config::mtls::server_cert_paths(&data);
    let pem = std::fs::read_to_string(emis)
        .or_else(|_| std::fs::read_to_string(data.join("tls").join("daemon-cert.pem")))
        .ok()?;
    locaryn_config::provision::certificate_fingerprint(&pem)
}

async fn account_count() -> u32 {
    let db = locaryn_config::default_data_dir().join("locaryn.db");
    let Ok(pool) = locaryn_storage::open(&db).await else {
        return 0;
    };
    locaryn_storage::users::UserRepo::new(pool)
        .count()
        .await
        .unwrap_or(0)
        .max(0) as u32
}

/// Les autres machines Locaryn du même réseau. Le service de ce poste, lancé
/// d'ici ou à part, n'est pas proposé. Le port des serveurs déjà rejoints est
/// essayé aussi : il suffit que leur adresse ait changé pour les perdre.
#[tauri::command]
pub async fn chercher_serveurs(
    core: tauri::State<'_, crate::Core>,
) -> Result<Vec<locaryn_travel::recherche::ServeurTrouve>, String> {
    use locaryn_travel::recherche::{chercher, port_de};
    let ici = port_du_service();
    let modeles = locaryn_cloud_providers::serveurs::lister(&core.data_dir);
    let ports: Vec<u16> = crate::server_history::load()
        .iter()
        .map(|e| e.server_url.as_str())
        .chain(modeles.iter().map(|s| s.url.as_str()))
        .filter_map(port_de)
        .chain([ici])
        .collect();
    Ok(chercher(&ports, Some(ici)).await)
}

/// Le port réglé pour le service de cette machine.
fn port_du_service() -> u16 {
    locaryn_config::load(None)
        .map(|c| c.daemon.port)
        .unwrap_or(locaryn_travel::recherche::PORT_HABITUEL)
}

#[tauri::command]
pub async fn server_status() -> Result<ServerStatus, String> {
    let ip = adresse_reseau().await?;
    etat_du_service(account_count().await, &ip)
}

fn etat_du_service(accounts: u32, ip: &str) -> Result<ServerStatus, String> {
    let running = {
        let mut guard = CHILD.lock().map_err(|_| "état du serveur illisible")?;
        let r = match guard.as_mut() {
            // `try_wait` reaps the process if it exited on its own, so the UI
            // never claims to be serving after a crash.
            Some(child) => match child.try_wait() {
                Ok(Some(_)) | Err(_) => {
                    *guard = None;
                    false
                }
                Ok(None) => true,
            },
            None => false,
        };
        r
    };

    let port = port_du_service();

    let blocker = if daemon_binary().is_none() {
        Some(
            "Le service Locaryn est introuvable à côté de l'application. \
             Réinstallez-la, ou lancez `locaryn-daemon` manuellement."
                .to_string(),
        )
    } else if accounts == 0 {
        Some(
            "Aucun compte n'existe. Un serveur accessible sans compte serait ouvert \
             à tous : créez d'abord un administrateur."
                .to_string(),
        )
    } else {
        None
    };

    Ok(ServerStatus {
        running,
        bind: "0.0.0.0".to_string(),
        port,
        url: if running {
            format!("https://{ip}:{port}")
        } else {
            String::new()
        },
        accounts,
        fingerprint: read_fingerprint(),
        authority_fingerprint: std::fs::read_to_string(
            locaryn_config::default_data_dir()
                .join("tls")
                .join("ca-cert.pem"),
        )
        .ok()
        .and_then(|pem| locaryn_config::provision::certificate_fingerprint(&pem)),
        blocker,
    })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetServerArgs {
    pub enabled: bool,
    #[serde(default)]
    pub port: Option<u16>,
}

/// Le choix « servir ce réseau » survit à un redémarrage de l'application.
///
/// Le service vit et meurt avec l'application (il est rattaché à elle) : sans
/// mémoire, il suffisait de la relancer pour que le mode serveur reste coché
/// dans l'esprit de l'utilisateur mais éteint en vrai, et le téléphone
/// trouvait porte close.
const BRANCHE: &str = "server_mode";

fn retenir(enabled: bool) {
    if let Err(e) = locaryn_config::set_global(BRANCHE, serde_json::json!({ "enabled": enabled })) {
        tracing::warn!(error = %e, "choix du mode serveur non enregistré");
    }
}

/// Au démarrage : rallume le service si l'utilisateur l'avait laissé allumé.
pub async fn restore_on_boot() {
    let voulu = locaryn_config::global_value(BRANCHE)
        .and_then(|v| v.get("enabled").and_then(serde_json::Value::as_bool))
        .unwrap_or(false);
    if !voulu {
        return;
    }
    match set_server_mode(SetServerArgs {
        enabled: true,
        port: None,
    })
    .await
    {
        Ok(s) if s.running => tracing::info!(url = %s.url, "mode serveur rétabli"),
        Ok(s) => tracing::warn!(blocage = ?s.blocker, "mode serveur non rétabli"),
        Err(e) => tracing::warn!(error = %e, "mode serveur non rétabli"),
    }
}

#[tauri::command]
pub async fn set_server_mode(args: SetServerArgs) -> Result<ServerStatus, String> {
    retenir(args.enabled);
    if !args.enabled {
        // The guard is dropped before the await: a std MutexGuard held across
        // one makes the whole future non-Send, which Tauri commands must be.
        stop_daemon();
        return server_status().await;
    }

    // Re-check rather than trust the UI: the account could have been removed
    // since the screen was drawn.
    let status = server_status().await?;
    if let Some(blocker) = status.blocker {
        return Err(blocker);
    }
    if status.running {
        return Ok(status);
    }

    let bin = daemon_binary().ok_or("service Locaryn introuvable")?;
    let port = args.port.unwrap_or(status.port);
    let mut command = std::process::Command::new(&bin);
    command
        // Exposing it is what makes the daemon demand authentication and TLS.
        .env("LOCARYN_DAEMON_BIND", "0.0.0.0")
        .env("LOCARYN_DAEMON_PORT", port.to_string())
        .env(
            "LOCARYN_DATA_DIR",
            locaryn_config::default_data_dir()
                .to_string_lossy()
                .to_string(),
        )
        .stdin(std::process::Stdio::null())
        .stdout(daemon_log().unwrap_or_else(std::process::Stdio::null))
        .stderr(daemon_log().unwrap_or_else(std::process::Stdio::null));

    // `locaryn-daemon` is a console binary. When the desktop starts it, the
    // child must stay a private implementation detail rather than opening a
    // second foreground CMD window on Windows.
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt as _;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    let deja_ecrit = std::fs::metadata(chemin_du_journal()).map_or(0, |m| m.len() as usize);
    let child = command
        .spawn()
        .map_err(|e| format!("démarrage du service : {e}"))?;

    // Le service meurt avec l'application, même tuée net.
    locaryn_provider_supervisor::tache_windows::rattacher(&child);

    {
        let mut guard = CHILD.lock().map_err(|_| "état du serveur illisible")?;
        *guard = Some(child);
    }
    // Give it a moment to bind, so the first status reflects reality.
    tokio::time::sleep(std::time::Duration::from_millis(1200)).await;
    let etat = server_status().await?;
    if etat.running {
        return Ok(etat);
    }
    Err(raison_de_l_arret(deja_ecrit)
        .unwrap_or_else(|| "Le service s'est arrêté aussitôt lancé. Voyez son journal.".into()))
}

/// L'erreur que le service a écrite avant de s'arrêter, au-delà de ce que son
/// journal contenait déjà. Sans elle, l'interrupteur retombait sans un mot.
fn raison_de_l_arret(deja_ecrit: usize) -> Option<String> {
    let journal = std::fs::read(chemin_du_journal()).ok()?;
    derniere_erreur(&String::from_utf8_lossy(journal.get(deja_ecrit..)?))
}

fn derniere_erreur(journal: &str) -> Option<String> {
    let debut = journal.rfind("\nError: ").map(|i| i + 1).or_else(|| {
        // Un journal d'une seule erreur, sans ligne avant elle.
        journal.starts_with("Error: ").then_some(0)
    })?;
    let message = journal[debut + "Error: ".len()..].trim();
    (!message.is_empty()).then(|| message.to_string())
}

/// Restarts the daemon server. If stopped, starts it up.
pub async fn restart_server() -> Result<ServerStatus, String> {
    let status = server_status().await?;
    let port = status.port;
    stop_daemon();
    tokio::time::sleep(std::time::Duration::from_millis(400)).await;
    set_server_mode(SetServerArgs {
        enabled: true,
        port: Some(port),
    })
    .await
}

/// Settings an administrator hands to their users, if this machine has some.
#[tauri::command(async)]
pub fn provisioning() -> Result<Option<locaryn_config::provision::Provisioning>, String> {
    locaryn_config::provision::load()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerUserSummary {
    pub id: String,
    pub username: String,
    pub role: String,
    pub disabled: bool,
}

#[tauri::command]
pub async fn list_server_users() -> Result<Vec<ServerUserSummary>, String> {
    let db = locaryn_config::default_data_dir().join("locaryn.db");
    let pool = locaryn_storage::open(&db)
        .await
        .map_err(|e| e.to_string())?;
    let repo = locaryn_storage::users::UserRepo::new(pool);
    let users = repo.list().await.map_err(|e| e.to_string())?;
    Ok(users
        .into_iter()
        .map(|u| ServerUserSummary {
            id: u.id.to_string(),
            username: u.username,
            role: match u.role {
                locaryn_storage::users::Role::Admin => "admin".to_string(),
                locaryn_storage::users::Role::Member => "member".to_string(),
            },
            disabled: u.disabled,
        })
        .collect())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateServerUserArgs {
    pub username: String,
    pub password: String,
    pub is_admin: bool,
}

#[tauri::command]
pub async fn create_server_user(args: CreateServerUserArgs) -> Result<ServerStatus, String> {
    let db = locaryn_config::default_data_dir().join("locaryn.db");
    let pool = locaryn_storage::open(&db)
        .await
        .map_err(|e| e.to_string())?;
    let repo = locaryn_storage::users::UserRepo::new(pool);
    let role = if args.is_admin {
        locaryn_storage::users::Role::Admin
    } else {
        locaryn_storage::users::Role::Member
    };
    repo.create(&args.username, &args.password, role)
        .await
        .map_err(|e| e.to_string())?;
    server_status().await
}

#[tauri::command]
pub async fn delete_server_user(user_id: String) -> Result<ServerStatus, String> {
    let db = locaryn_config::default_data_dir().join("locaryn.db");
    let pool = locaryn_storage::open(&db)
        .await
        .map_err(|e| e.to_string())?;
    let repo = locaryn_storage::users::UserRepo::new(pool);
    let id = uuid::Uuid::parse_str(&user_id).map_err(|e| e.to_string())?;
    repo.delete(id).await.map_err(|e| e.to_string())?;
    server_status().await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_service_dit_pourquoi_il_s_est_arrete() {
        let journal = "12:00 INFO ouvert\nError: ancien refus\n12:01 INFO démarrage\n\
                       Error: Le port 7474 est déjà pris.\nArrêtez l'autre.\n";
        assert_eq!(
            derniere_erreur(journal).as_deref(),
            Some("Le port 7474 est déjà pris.\nArrêtez l'autre.")
        );
        assert_eq!(derniere_erreur("Error: seule").as_deref(), Some("seule"));
        assert_eq!(derniere_erreur("12:00 INFO tout va bien\n"), None);
    }

    #[tokio::test]
    async fn a_local_address_is_always_produced() {
        let ip = adresse_reseau().await.expect("adresse");
        assert!(!ip.is_empty());
        // Must parse: it goes straight into a URL shown to the user.
        assert!(
            ip.parse::<std::net::IpAddr>().is_ok(),
            "adresse invalide: {ip}"
        );
    }

    #[test]
    fn status_reports_a_blocker_rather_than_pretending_it_can_serve() {
        // Le nombre de comptes est donné : le lire ouvrait, et migrait, la base
        // de la personne qui lance les tests.
        let s = etat_du_service(0, "192.168.1.2").expect("status");
        assert!(!s.running, "aucun serveur ne doit tourner au repos");
        // Either it is ready, or it says precisely what is missing — never
        // silently unavailable.
        //
        // Deux empêchements coexistent, et lequel se présente dépend de la
        // machine : pas de compte administrateur, ou pas de binaire de service
        // à côté de l'application. Exiger le premier faisait échouer le test
        // partout où le second arrive d'abord — un poste de développement dont
        // le démon n'est pas encore construit, par exemple. Ce qui compte est
        // l'engagement réel : jamais indisponible sans le dire.
        let b = s.blocker.expect("un blocage doit être signalé");
        assert!(
            b.contains("compte") || b.contains("service"),
            "le blocage doit nommer ce qui manque, or: {b}"
        );
        assert!(
            b.len() > 20,
            "message trop court pour être actionnable: {b}"
        );
    }
}
