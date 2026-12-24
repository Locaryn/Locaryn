//! Le vrai service, exposé, éprouvé comme le ferait un autre programme : ce que
//! prouve le secret de l'hôte, ce que devient un second service sur le même
//! port, et le premier contact d'un autre PC (empreinte, clé, retrait).

use locaryn_auth::{Keychain, KeychainError};
use locaryn_cloud_providers::{serveurs, stored_key, Host};
use locaryn_storage::users::{Role, UserRepo};
use locaryn_storage::Storage;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Output, Stdio};
use std::sync::Mutex;
use std::time::Duration;

const MOT_DE_PASSE: &str = "un-mot-de-passe-solide";

/// Un service et son profil, effacés à la fin même si le test échoue.
struct Service {
    enfant: Child,
    profil: PathBuf,
    port: u16,
}

impl Drop for Service {
    fn drop(&mut self) {
        // Déjà arrêté, ou profil encore tenu un instant : rien de plus à faire.
        let _ = self.enfant.kill();
        let _ = self.enfant.wait();
        let _ = std::fs::remove_dir_all(&self.profil);
    }
}

/// Ce qu'un service qui doit s'arrêter seul a donné, ou `None` s'il tient
/// encore après trente secondes : un échec, pas un essai bloqué sans fin.
async fn attendre_l_arret(mut enfant: Child) -> Option<Output> {
    for _ in 0..150 {
        if enfant.try_wait().expect("état du service").is_some() {
            return Some(enfant.wait_with_output().expect("sortie du service"));
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    enfant.kill().expect("service arrêté");
    enfant.wait().expect("service terminé");
    None
}

fn commande(profil: &Path, port: u16) -> Command {
    let mut c = Command::new(env!("CARGO_BIN_EXE_locaryn-daemon"));
    c.env("LOCARYN_HOME", profil)
        .env_remove("LOCARYN_DATA_DIR")
        .env("LOCARYN_DAEMON_BIND", "0.0.0.0")
        .env("LOCARYN_DAEMON_PORT", port.to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    locaryn_config::hide_console(&mut c);
    c
}

/// Un port libre, avec ses deux voisins (Internet, API locale) : le service
/// prend les trois. Écartés d'un essai à l'autre, sinon l'API locale de l'un
/// répond à la place de l'autre.
fn port_libre() -> u16 {
    static RENDUS: Mutex<Vec<u16>> = Mutex::new(Vec::new());
    let mut rendus = RENDUS.lock().expect("verrou");
    let libre = |p: u16| std::net::TcpListener::bind(("127.0.0.1", p)).is_ok();
    for _ in 0..200 {
        let prise = std::net::TcpListener::bind("127.0.0.1:0").expect("un port libre");
        let port = prise.local_addr().expect("adresse").port().min(65_000);
        let loin = rendus.iter().all(|r| r.abs_diff(port) > 2);
        if loin && libre(port + 1) && libre(port + 2) {
            rendus.push(port);
            return port;
        }
    }
    panic!("aucune suite de trois ports libres");
}

fn client() -> reqwest::Client {
    reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .no_proxy()
        .timeout(Duration::from_secs(20))
        .build()
        .expect("client")
}

async fn demarrer() -> Service {
    let profil = std::env::temp_dir().join(format!("locaryn-expose-{}", uuid::Uuid::new_v4()));
    let base = locaryn_storage::open(&profil.join("data").join("locaryn.db"))
        .await
        .expect("base");
    UserRepo::new(base.clone())
        .create("chef", MOT_DE_PASSE, Role::Admin)
        .await
        .expect("compte");
    base.close().await;
    // API fournisseur allumée : l'autre PC reçoit une vraie clé d'API, et non
    // sa session.
    std::fs::write(
        profil.join("config.toml"),
        r#"{ "provider_api": { "enabled": true } }"#,
    )
    .expect("réglages");
    let port = port_libre();
    let enfant = commande(&profil, port).spawn().expect("service lancé");
    let service = Service {
        enfant,
        profil,
        port,
    };
    for _ in 0..100 {
        let sante = client().get(service.url("/health")).send().await;
        if sante.is_ok_and(|r| r.status().is_success()) {
            return service;
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    panic!("le service ne répond pas");
}

impl Service {
    fn url(&self, chemin: &str) -> String {
        format!("https://127.0.0.1:{}{chemin}", self.port)
    }

    fn secret(&self) -> String {
        std::fs::read_to_string(self.profil.join("data").join("host.token")).expect("secret écrit")
    }

    async fn statut(&self, chemin: &str, secret: Option<&str>) -> u16 {
        let mut r = client().get(self.url(chemin));
        if let Some(s) = secret {
            r = r.header("x-locaryn-host", s);
        }
        r.send().await.expect("réponse").status().as_u16()
    }
}

/// Le code d'appairage n'est lu que par qui tient le secret ; un second service
/// lancé par erreur s'arrête sans avoir remplacé ce secret.
#[tokio::test]
async fn un_second_service_ne_vole_pas_la_preuve_du_premier() {
    let service = demarrer().await;
    let secret = service.secret();
    assert_eq!(service.statut("/v1/pairing/state", None).await, 403);
    assert_eq!(service.statut("/v1/pairing?mode=public", None).await, 403);
    assert_eq!(
        service.statut("/v1/pairing/state", Some(&secret)).await,
        200
    );
    assert_eq!(service.statut("/v1/projects", None).await, 401);
    assert_eq!(service.statut("/v1/projects", Some(&secret)).await, 200);

    for adresse in ["0.0.0.0", "127.0.0.1"] {
        let second = commande(&service.profil, service.port)
            .env("LOCARYN_DAEMON_BIND", adresse)
            .spawn()
            .expect("second service lancé");
        let second = attendre_l_arret(second)
            .await
            .unwrap_or_else(|| panic!("{adresse} : le second service tient toujours"));
        let dit = String::from_utf8_lossy(&second.stderr).to_string();
        assert!(
            !second.status.success(),
            "{adresse} : il ne devait pas tenir"
        );
        assert!(dit.contains("déjà pris"), "{adresse} : {dit}");
    }
    assert_eq!(service.secret(), secret);
    assert_eq!(service.statut("/v1/projects", Some(&secret)).await, 200);
}

#[derive(Default)]
struct TrousseauDEssai(Mutex<HashMap<String, String>>);

impl Keychain for TrousseauDEssai {
    fn put(&self, key: &str, value: &str) -> Result<(), KeychainError> {
        let mut m = self.0.lock().expect("verrou");
        m.insert(key.to_string(), value.to_string());
        Ok(())
    }
    fn get(&self, key: &str) -> Result<String, KeychainError> {
        let m = self.0.lock().expect("verrou");
        m.get(key)
            .cloned()
            .ok_or_else(|| KeychainError::NotFound(key.to_string()))
    }
    fn delete(&self, key: &str) -> Result<(), KeychainError> {
        self.0.lock().expect("verrou").remove(key);
        Ok(())
    }
}

/// « Modèle d'un autre PC » : le mot de passe ne part qu'une fois l'empreinte
/// confirmée, et retirer le serveur y révoque la clé.
#[tokio::test]
async fn un_autre_pc_confirme_l_empreinte_puis_rend_sa_cle() {
    let service = demarrer().await;
    let ici = std::env::temp_dir().join(format!("locaryn-autre-{}", uuid::Uuid::new_v4()));
    let trousseau = TrousseauDEssai::default();
    let storage = Storage::new(locaryn_storage::open_in_memory().await.expect("base"));
    let http = client();
    let host = Host {
        storage: &storage,
        data_dir: &ici,
        http: &http,
        keychain: &trousseau,
    };
    let url = service.url("");
    let ajouter = |empreinte: Option<String>| {
        let (host, url) = (&host, &url);
        async move {
            serveurs::ajouter(
                host,
                url,
                "chef",
                MOT_DE_PASSE,
                "essai",
                empreinte.as_deref(),
            )
            .await
        }
    };

    let demande = ajouter(None).await.expect_err("empreinte à confirmer");
    let empreinte = demande
        .strip_prefix(serveurs::PREFIXE_EMPREINTE)
        .unwrap_or_else(|| panic!("l'erreur porte l'empreinte : {demande}"))
        .to_string();
    let autorite = std::fs::read_to_string(service.profil.join("data/tls/ca-cert.pem")).unwrap();
    assert_eq!(
        Some(empreinte.clone()),
        locaryn_config::provision::certificate_fingerprint(&autorite),
        "c'est celle que l'hôte affiche"
    );
    let autre = ajouter(Some("AA:BB".into())).await.expect_err("refusée");
    assert!(autre.contains("a changé"), "{autre}");

    let serveur = ajouter(Some(empreinte)).await.expect("ajouté");
    let cle = stored_key(&host, &serveur.id).expect("clé gardée");
    let moi = |cle: String| {
        let requete = client().get(service.url("/v1/auth/me")).bearer_auth(cle);
        async move { requete.send().await.expect("réponse").status().as_u16() }
    };
    assert_eq!(moi(cle.clone()).await, 200);
    serveurs::retirer(&host, &serveur.id).await.expect("retiré");
    assert_eq!(moi(cle).await, 401, "la clé ne doit plus rien valoir");
    assert!(serveurs::lister(&ici).is_empty());
    std::fs::remove_dir_all(ici).unwrap();
}
