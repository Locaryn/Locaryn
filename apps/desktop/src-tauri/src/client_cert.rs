//! Installing the client certificate an administrator issued.
//!
//! "Installing" here means registering it with Locaryn, not adding it to the
//! Windows certificate store. Two reasons: the system store would let any
//! program on the machine use the credential, and importing into it needs
//! privileges an employee usually does not have — which is exactly the
//! friction this whole flow exists to remove.
//!
//! The file is copied into the application's own directory, so it keeps
//! working after the user empties their Downloads folder.

use locaryn_config::fichier_prive;
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
pub struct CertificateStatus {
    pub installed: bool,
    /// Name the certificate was issued to, read from the file itself.
    pub issued_to: Option<String>,
    pub path: Option<String>,
    /// True once an authority certificate is also present, which is what lets
    /// the client verify the server in return.
    pub authority_installed: bool,
}

fn cert_dir() -> PathBuf {
    locaryn_config::default_data_dir().join("client-tls")
}

fn cert_path() -> PathBuf {
    cert_dir().join("client.pem")
}

fn ca_path() -> PathBuf {
    cert_dir().join("authority.pem")
}

/// L'autorité épinglée pour un serveur ajouté à la main, au premier contact
/// confirmé (voir [`sign_in`]). Un fichier par adresse : basculer d'un
/// serveur à l'autre ne mélange pas leurs autorités.
fn epingle_path(dossier: &Path, server_url: &str) -> PathBuf {
    let h = locaryn_config::provision::sha256(server_url.trim_end_matches('/').as_bytes());
    let nom: String = h.iter().take(12).map(|b| format!("{b:02x}")).collect();
    dossier.join("hotes").join(format!("{nom}.pem"))
}

/// L'autorité qui vérifie ce serveur : celle épinglée à son premier contact,
/// sinon celle installée avec un certificat, sinon celle du fichier de
/// déploiement de ce serveur. Dans cet ordre : un déploiement d'entreprise ne
/// doit pas fermer le serveur de la maison, déjà confirmé.
pub fn autorite_pour(server_url: &str) -> Option<String> {
    std::fs::read_to_string(epingle_path(&cert_dir(), server_url))
        .or_else(|_| std::fs::read_to_string(ca_path()))
        .ok()
        .or_else(|| locaryn_config::provision::autorite_deployee(server_url))
}

/// L'autorité qu'un serveur vient de donner avec le certificat accepté par la
/// personne remplace celle épinglée pour lui : un hôte réinstallé en a reçu
/// une neuve, et l'ancienne le déclarait « injoignable ».
///
/// `source` est l'adresse d'où elle vient : un lien ne touche donc jamais à
/// l'épingle d'un autre serveur que celui qui la publie.
fn remplacer_l_epingle(dossier: &Path, source: &str, pem: &str) -> Result<(), String> {
    let serveur = reqwest::Url::parse(source.trim())
        .map_err(|e| format!("adresse de l'autorité : {e}"))?
        .origin()
        .ascii_serialization();
    let epingle = epingle_path(dossier, &serveur);
    if !epingle.is_file() || !pem.contains("BEGIN CERTIFICATE") {
        return Ok(());
    }
    fichier_prive::ecrire(&epingle, pem)
        .map_err(|e| format!("certificat du serveur non retenu : {e}"))
}

/// L'autorité connue ne vaut plus quand la personne vient d'en confirmer une
/// autre (hôte réinstallé).
fn encore_valable(pem: &str, confirmee: Option<&str>) -> bool {
    confirmee.is_none_or(|e| {
        locaryn_config::provision::certificate_fingerprint(pem)
            .is_some_and(|connue| connue.eq_ignore_ascii_case(e.trim()))
    })
}

/// La connexion a échoué alors que ce serveur était déjà épinglé : s'il
/// présente maintenant une autre autorité, son empreinte à confirmer.
///
/// Un hôte réinstallé en reçoit une neuve. Sans cela, l'ancienne épingle le
/// déclarait « injoignable » pour toujours, sans rien à faire à l'écran.
async fn autorite_changee(server_url: &str, connue: &str) -> Option<String> {
    let actuelle = premiere_autorite(server_url).await.ok()?;
    let vue = locaryn_config::provision::certificate_fingerprint(&actuelle)?;
    (!encore_valable(connue, Some(&vue))).then(|| format!("{PREFIXE_EMPREINTE}{vue}"))
}

/// Début de l'erreur qui demande de confirmer l'empreinte d'un serveur
/// saisi à la main ; l'interface la reconnaît et rappelle avec l'empreinte.
const PREFIXE_EMPREINTE: &str = "EMPREINTE_A_CONFIRMER:";

/// Common name inside the first certificate of a PEM bundle.
///
/// Shown so the user can confirm they installed *their* certificate and not a
/// colleague's — the files look identical otherwise.
fn common_name(pem: &str) -> Option<String> {
    let der = locaryn_config::provision::base64_decode(
        &pem.lines()
            .skip_while(|l| !l.starts_with("-----BEGIN CERTIFICATE"))
            .skip(1)
            .take_while(|l| !l.starts_with("-----END"))
            .collect::<Vec<_>>()
            .join(""),
    )?;
    // Find the commonName OID (2.5.4.3 → 55 04 03) and read the string after
    // it. A full X.509 parser would be a heavy dependency for one label.
    //
    // Take the *last* occurrence: in a DER certificate the issuer name comes
    // before the subject, so the first match is the authority. Reading it
    // showed "Locaryn local CA" for everyone's certificate, which defeats the
    // point of displaying a name at all.
    let needle = [0x55u8, 0x04, 0x03];
    let pos = der.windows(3).rposition(|w| w == needle)?;
    let rest = der.get(pos + 3..)?;
    let len = *rest.get(1)? as usize;
    let bytes = rest.get(2..2 + len)?;
    let name = String::from_utf8_lossy(bytes).trim().to_string();
    (!name.is_empty() && name.chars().all(|c| !c.is_control())).then_some(name)
}

#[tauri::command(async)]
pub fn client_certificate_status() -> Result<CertificateStatus, String> {
    let path = cert_path();
    let installed = path.is_file();
    Ok(CertificateStatus {
        issued_to: installed
            .then(|| std::fs::read_to_string(&path).ok())
            .flatten()
            .as_deref()
            .and_then(common_name),
        path: installed.then(|| path.to_string_lossy().to_string()),
        installed,
        authority_installed: ca_path().is_file(),
    })
}

/// Copy a certificate the administrator provided into the application.
///
/// `source` is the `.pem` bundle; `authority` is the CA file, optional only
/// because a company using a public certificate authority does not need one.
#[tauri::command(async)]
pub fn install_client_certificate(
    source: String,
    authority: Option<String>,
) -> Result<CertificateStatus, String> {
    let src = PathBuf::from(source.trim());
    if !src.is_file() {
        return Err(format!("Fichier introuvable : {}", src.display()));
    }
    let pem = std::fs::read_to_string(&src).map_err(|e| format!("lecture : {e}"))?;
    let ca = authority
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .and_then(|a| std::fs::read_to_string(a).ok());
    register_client_certificate(&pem, ca.as_deref())
}

/// Optional Basic-auth credentials for a certificate download.
///
/// Le bundle client est un secret — le daemon ne le sert qu'à qui possède déjà
/// un compte sur la machine. Un lien `locaryn://connect` porte (ou demande) ces
/// identifiants : ils servent exactement ici, à télécharger le paquet, et
/// nulle part ailleurs.
#[derive(serde::Deserialize, Clone)]
pub struct DownloadAuth {
    pub user: String,
    pub password: String,
}

/// Register a certificate downloaded from a URL the user has just accepted —
/// the deep-link flow (`locaryn://connect?cert=…`) and the pairing QR code
/// both hand the bundle over HTTPS instead of dropping a file on disk.
///
/// Same vetting as a file import: only https, and the bundle must carry a
/// key — a certificate alone cannot authenticate anyone. `auth` est envoyé en
/// Basic sur les deux téléchargements : le lien qui demande la connexion est
/// celui qui la prouve déjà.
#[tauri::command]
pub async fn install_client_certificate_from_url(
    cert_url: String,
    ca_url: Option<String>,
    auth: Option<DownloadAuth>,
) -> Result<CertificateStatus, String> {
    if !cert_url.starts_with("https://") {
        return Err("Le certificat doit être téléchargé en HTTPS.".into());
    }
    let client = reqwest::Client::builder()
        .user_agent("Locaryn-Desktop")
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| format!("client HTTP : {e}"))?;
    let pem = client
        .get(cert_url.trim())
        .basic_auth_if(&auth)
        .send()
        .await
        .map_err(|e| format!("téléchargement du certificat : {e}"))?
        .error_for_status()
        .map_err(|e| format!("téléchargement du certificat : {e}"))?
        .text()
        .await
        .map_err(|e| format!("lecture du certificat : {e}"))?;
    let ca = match ca_url.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        None => None,
        Some(u) if !u.starts_with("https://") => {
            return Err("Le certificat d'autorité doit être téléchargé en HTTPS.".into());
        }
        Some(u) => Some(
            client
                .get(u)
                .basic_auth_if(&auth)
                .send()
                .await
                .map_err(|e| format!("téléchargement de l'autorité : {e}"))?
                .error_for_status()
                .map_err(|e| format!("téléchargement de l'autorité : {e}"))?
                .text()
                .await
                .map_err(|e| format!("lecture de l'autorité : {e}"))?,
        ),
    };
    let statut = register_client_certificate(&pem, ca.as_deref())?;
    if let (Some(source), Some(ca)) = (&ca_url, &ca) {
        remplacer_l_epingle(&cert_dir(), source, ca)?;
    }
    Ok(statut)
}

/// Helper local : Basic seulement quand des identifiants ont été fournis —
/// une autorité servie publiquement ne veut aucun en-tête de plus.
trait BasicAuthOpt {
    fn basic_auth_if(self, auth: &Option<DownloadAuth>) -> Self;
}

impl BasicAuthOpt for reqwest::RequestBuilder {
    fn basic_auth_if(self, auth: &Option<DownloadAuth>) -> Self {
        match auth {
            Some(a) => self.basic_auth(&a.user, Some(&a.password)),
            None => self,
        }
    }
}

/// The shared vetting-and-storing path: PEM bundle must carry a key, files are
/// written inside the application's own directory and locked down.
fn register_client_certificate(pem: &str, ca: Option<&str>) -> Result<CertificateStatus, String> {
    // Reject early and clearly. A certificate without its key cannot
    // authenticate anything, and the two files look alike to a non-specialist.
    if !pem.contains("BEGIN CERTIFICATE") {
        return Err(
            "Ce fichier ne contient pas de certificat. Utilisez le fichier « .pem »              fourni par votre administrateur."
                .into(),
        );
    }
    if !pem.contains("PRIVATE KEY") {
        return Err(
            "Ce fichier contient un certificat mais pas sa clé privée : il ne peut pas              servir à vous identifier. Demandez le fichier complet à votre administrateur."
                .into(),
        );
    }

    fichier_prive::ecrire(&cert_path(), pem).map_err(|e| format!("copie : {e}"))?;

    if let Some(ca) = ca.map(str::trim).filter(|s| !s.is_empty()) {
        if ca.contains("BEGIN CERTIFICATE") {
            std::fs::write(ca_path(), ca).map_err(|e| format!("copie autorité : {e}"))?;
        }
    }

    tracing::info!("certificat client installé");
    client_certificate_status()
}

#[tauri::command(async)]
pub fn remove_client_certificate() -> Result<CertificateStatus, String> {
    let _ = std::fs::remove_file(cert_path());
    let _ = std::fs::remove_file(ca_path());
    client_certificate_status()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!(
            "locaryn_cc_{tag}_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn the_name_inside_a_real_certificate_is_read_back() {
        let dir = scratch("name");
        // A genuine certificate, issued the way the server issues them.
        let cred = locaryn_config::mtls::issue_client(&dir, "marie", 30).unwrap();
        assert_eq!(common_name(&cred.bundle_pem).as_deref(), Some("marie"));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn a_certificate_without_its_key_is_refused_with_a_usable_message() {
        let dir = scratch("nokey");
        let cred = locaryn_config::mtls::issue_client(&dir, "paul", 30).unwrap();
        // Strip the key: the classic mistake of sending only the certificate.
        let cert_only: String = cred
            .bundle_pem
            .lines()
            .take_while(|l| !l.contains("PRIVATE KEY"))
            .collect::<Vec<_>>()
            .join("\n");
        let p = dir.join("cert-only.pem");
        std::fs::write(&p, cert_only).unwrap();

        let err = install_client_certificate(p.to_string_lossy().to_string(), None).unwrap_err();
        assert!(err.contains("clé privée"), "message peu clair : {err}");
        assert!(err.contains("administrateur"), "message sans issue : {err}");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn a_file_that_is_not_a_certificate_is_refused() {
        let dir = scratch("junk");
        let p = dir.join("notes.txt");
        std::fs::write(&p, "bonjour").unwrap();
        let err = install_client_certificate(p.to_string_lossy().to_string(), None).unwrap_err();
        assert!(err.contains("pas de certificat"), "got: {err}");

        let missing = install_client_certificate("D:/nope/absent.pem".into(), None).unwrap_err();
        assert!(missing.contains("introuvable"), "got: {missing}");
        std::fs::remove_dir_all(&dir).ok();
    }

    /// Hôte réinstallé, autorité neuve reçue de lui par un lien : elle prend
    /// la place de l'épingle, sans toucher à celle d'un autre serveur.
    #[test]
    fn une_autorite_recue_d_un_serveur_remplace_son_epingle() {
        const ANCIENNE: &str = "-----BEGIN CERTIFICATE-----ancienne";
        const NEUVE: &str = "-----BEGIN CERTIFICATE-----neuve";
        let dir = scratch("epingle");
        let (ici, autre) = (
            epingle_path(&dir, "https://192.168.1.10:7474/"),
            epingle_path(&dir, "https://192.168.1.11:7474"),
        );
        let source = "https://192.168.1.10:7474/v1/pairing/ca";
        remplacer_l_epingle(&dir, source, NEUVE).unwrap();
        assert!(!ici.exists(), "aucune épingle : rien à remplacer");
        fichier_prive::ecrire(&ici, ANCIENNE).unwrap();
        fichier_prive::ecrire(&autre, ANCIENNE).unwrap();
        remplacer_l_epingle(&dir, source, "<html>").unwrap();
        assert_eq!(std::fs::read_to_string(&ici).unwrap(), ANCIENNE);
        remplacer_l_epingle(&dir, source, NEUVE).unwrap();
        assert_eq!(std::fs::read_to_string(&ici).unwrap(), NEUVE);
        assert_eq!(std::fs::read_to_string(&autre).unwrap(), ANCIENNE);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn garbage_does_not_produce_a_fake_name() {
        assert_eq!(common_name("pas du pem"), None);
        assert_eq!(common_name(""), None);
    }
}

/// Where the session token is kept between launches.
fn token_path() -> PathBuf {
    locaryn_config::default_data_dir().join("session-token.json")
}

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub struct Session {
    pub server_url: String,
    pub username: String,
    pub token: String,
}

/// Garder la session ouverte, et l'hôte dans l'historique.
fn retenir_la_session(session: Session) -> Result<Session, String> {
    let json =
        serde_json::to_string_pretty(&session).map_err(|e| format!("sérialisation : {e}"))?;
    fichier_prive::ecrire(&token_path(), json).map_err(|e| format!("écriture du jeton : {e}"))?;
    // L'historique ne doit jamais empêcher de se connecter. Aucun mot de passe
    // ici — il ne l'est que sur choix explicite (`server_history::store_password`).
    if let Err(e) = super::server_history::record(&session.server_url, &session.username, false) {
        tracing::warn!(erreur = %e, "serveur non retenu dans l'historique");
    }
    Ok(session)
}

/// Le refus d'un serveur, avec sa raison quand il la donne (« Trop d'essais,
/// réessayez dans 60 s ») plutôt qu'un simple code.
async fn refus_explique(action: &str, resp: reqwest::Response) -> String {
    let statut = resp.status();
    let corps: serde_json::Value = resp.json().await.unwrap_or_default();
    corps
        .pointer("/detail")
        .or_else(|| corps.pointer("/error/message"))
        .and_then(|d| d.as_str())
        .map(str::to_string)
        .unwrap_or_else(|| format!("Le serveur a refusé {action} ({statut})."))
}

/// L'autorité qu'un serveur publie, lue sans la vérifier (elle est publique ;
/// c'est la personne qui la vérifie, par son empreinte).
async fn premiere_autorite(server_url: &str) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;
    let r = client
        .get(format!(
            "{}/v1/pairing/ca",
            server_url.trim_end_matches('/')
        ))
        .send()
        .await
        .map_err(|e| {
            format!(
                "Serveur injoignable ({e}). Vérifiez qu'il est allumé et que vous êtes \
                 sur le bon réseau."
            )
        })?;
    let pem = r.text().await.map_err(|e| e.to_string())?;
    if !pem.contains("BEGIN CERTIFICATE") {
        return Err(
            "Ce serveur ne publie pas son autorité : mettez Locaryn à jour sur l'hôte, \
             ou connectez-vous avec le fichier de déploiement."
                .into(),
        );
    }
    Ok(pem)
}

/// Exchange credentials for a token and remember it.
///
/// The password is used once and never written anywhere: only the token it
/// produced is stored, and that token can be revoked from the server without
/// the user having to change their password.
#[tauri::command]
pub async fn sign_in(
    server_url: String,
    username: String,
    password: String,
    empreinte: Option<String>,
) -> Result<Session, String> {
    let url = format!("{}/v1/auth/login", server_url.trim_end_matches('/'));
    // Un mot de passe ne part pas en clair sur le réseau.
    if locaryn_config::reseau::en_clair_sur_le_reseau(&server_url) {
        return Err(
            "Adresse non chiffrée refusée : un serveur Locaryn se joint en \
             https://. Remplacez « http:// » par « https:// »."
                .into(),
        );
    }

    // The fingerprint is read here rather than taken from the caller: it is the
    // one thing that decides whether this really is the company's server, and a
    // value arriving from the interface could have come from anywhere.
    let fingerprint = locaryn_config::provision::load()
        .ok()
        .flatten()
        .and_then(|p| p.certificate_fingerprint);

    // Une adresse saisie à la main, sans fichier de déploiement ni autorité
    // connue : rien ne vérifiait le serveur, et le mot de passe partait vers
    // quiconque répondait. On récupère son autorité, la personne compare son
    // empreinte avec celle de l'écran Serveur de l'hôte, puis on l'épingle.
    let mut autorite =
        autorite_pour(&server_url).filter(|pem| encore_valable(pem, empreinte.as_deref()));
    let mut a_epingler = None;
    if fingerprint.is_none() && autorite.is_none() {
        let pem = premiere_autorite(&server_url).await?;
        let vue = locaryn_config::provision::certificate_fingerprint(&pem)
            .ok_or("Le serveur a fourni un certificat illisible.")?;
        match empreinte.as_deref() {
            None => return Err(format!("{PREFIXE_EMPREINTE}{vue}")),
            Some(e) if !e.trim().eq_ignore_ascii_case(&vue) => {
                return Err(
                    "L'empreinte a changé depuis votre vérification : ne continuez \
                     pas, quelqu'un d'autre répond peut-être à cette adresse."
                        .into(),
                )
            }
            Some(_) => {}
        }
        autorite = Some(pem.clone());
        a_epingler = Some(pem);
    }

    let client = crate::secure_client::build(
        std::fs::read_to_string(cert_path()).ok().as_deref(),
        autorite.as_deref(),
        fingerprint.as_deref(),
        std::time::Duration::from_secs(20),
    )?;

    let envoi = client
        .post(&url)
        .json(&serde_json::json!({ "username": username, "password": password }))
        .send()
        .await;
    if let (Err(_), None, None, Some(connue)) =
        (&envoi, &fingerprint, &a_epingler, autorite.as_deref())
    {
        if let Some(a_confirmer) = autorite_changee(&server_url, connue).await {
            return Err(a_confirmer);
        }
    }
    let resp = envoi.map_err(|e| {
        // A refused certificate is not a network problem, and telling the
        // user to check their cable would send them the wrong way.
        let chain = {
            let mut s = String::new();
            let mut cur: Option<&dyn std::error::Error> = Some(&e);
            while let Some(c) = cur {
                s.push_str(&c.to_string());
                s.push(' ');
                cur = c.source();
            }
            s
        };
        if chain.contains("empreinte") {
            "Le certificat présenté ne correspond pas à l'empreinte fournie par votre \
                 administrateur. Ne saisissez pas votre mot de passe : signalez-le d'abord."
                .to_string()
        } else if chain.contains("certificate required") || chain.contains("CertificateRequired") {
            "Ce serveur exige un certificat client. Installez celui que votre \
                 administrateur vous a transmis, puis réessayez."
                .to_string()
        } else {
            format!(
                "Serveur injoignable ({e}). Vérifiez qu'il est allumé et que vous êtes \
                     sur le bon réseau."
            )
        }
    })?;

    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("Identifiant ou mot de passe incorrect.".into());
    }
    if !resp.status().is_success() {
        return Err(refus_explique("la connexion", resp).await);
    }

    let body: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("réponse illisible : {e}"))?;
    let token = body
        .get("token")
        .and_then(|t| t.as_str())
        .ok_or("Le serveur n'a pas renvoyé de jeton.")?
        .to_string();

    if let Some(pem) = a_epingler {
        fichier_prive::ecrire(&epingle_path(&cert_dir(), &server_url), pem)
            .map_err(|e| format!("certificat du serveur non retenu : {e}"))?;
    }

    let session = Session {
        server_url: server_url.trim_end_matches('/').to_string(),
        username,
        token,
    };
    retenir_la_session(session)
}

/// The stored session, if the user already signed in.
#[tauri::command(async)]
pub fn current_session() -> Result<Option<Session>, String> {
    let path = token_path();
    if !path.is_file() {
        return Ok(None);
    }
    let raw = std::fs::read_to_string(&path).map_err(|e| format!("lecture : {e}"))?;
    Ok(serde_json::from_str(&raw).ok())
}

/// Se déconnecter : le serveur révoque le jeton, puis on l'oublie ici.
/// Effacer le seul fichier le laissait valable 30 jours sur le serveur. Un
/// serveur injoignable n'empêche pas de se déconnecter de ce poste.
#[tauri::command]
pub async fn sign_out() -> Result<(), String> {
    if let Ok(Some(session)) = current_session() {
        let fingerprint = locaryn_config::provision::load()
            .ok()
            .flatten()
            .and_then(|p| p.certificate_fingerprint);
        if let Ok(client) = crate::secure_client::build(
            std::fs::read_to_string(cert_path()).ok().as_deref(),
            autorite_pour(&session.server_url).as_deref(),
            fingerprint.as_deref(),
            std::time::Duration::from_secs(5),
        ) {
            let url = format!(
                "{}/v1/auth/session",
                session.server_url.trim_end_matches('/')
            );
            let _ = client.delete(url).bearer_auth(&session.token).send().await;
        }
    }
    let _ = std::fs::remove_file(token_path());
    Ok(())
}

/// Circuit B, étape 1bis : « j'ai choisi cet hôte, je suis là ».
///
/// Le dire avant de pouvoir confirmer quoi que ce soit : c'est cette annonce
/// qui fait apparaître le code sur l'écran de l'hôte, avec le nom de ce poste
/// et l'adresse d'où il vient. Sans elle, le code ne s'affiche jamais.
///
/// Rend `false` plutôt qu'une erreur quand l'hôte ne connaît pas la route :
/// une version antérieure affiche son code d'emblée, et l'écran doit alors
/// demander le code comme avant.
#[tauri::command]
pub async fn announce_pairing(
    server_url: String,
    device_label: Option<String>,
) -> Result<bool, String> {
    let url = format!("{}/v1/auth/pair/announce", server_url.trim_end_matches('/'));
    let fingerprint = locaryn_config::provision::load()
        .ok()
        .flatten()
        .and_then(|p| p.certificate_fingerprint);
    let client = crate::secure_client::build(
        std::fs::read_to_string(cert_path()).ok().as_deref(),
        autorite_pour(&server_url).as_deref(),
        fingerprint.as_deref(),
        std::time::Duration::from_secs(20),
    )?;
    let resp = client
        .post(&url)
        .json(&serde_json::json!({
            "device_label": device_label.unwrap_or_else(|| "desktop".into()),
        }))
        .send()
        .await
        .map_err(|_| "Serveur injoignable. Vérifiez que l'hôte est allumé.".to_string())?;
    if resp.status() == reqwest::StatusCode::GONE {
        return Err("Ce QR a expiré. Affichez-en un nouveau sur l'hôte.".into());
    }
    if resp.status() == reqwest::StatusCode::CONFLICT {
        return Err(
            "Aucun appairage en cours sur cet hôte. Affichez le QR, puis réessayez.".into(),
        );
    }
    Ok(resp.status().is_success())
}

/// Circuit B, step 2: the person types the 6-digit code shown under the QR
/// on the host. The server validates it (2 min TTL, single use, 5 attempts)
/// and answers with a device session token — stored exactly like a sign-in
/// token, so every later request rides the standard Bearer circuit.
#[tauri::command]
pub async fn confirm_pairing(
    server_url: String,
    pairing_code: String,
    device_label: Option<String>,
) -> Result<Session, String> {
    let url = format!("{}/v1/auth/pair/confirm", server_url.trim_end_matches('/'));

    let fingerprint = locaryn_config::provision::load()
        .ok()
        .flatten()
        .and_then(|p| p.certificate_fingerprint);

    let client = crate::secure_client::build(
        std::fs::read_to_string(cert_path()).ok().as_deref(),
        autorite_pour(&server_url).as_deref(),
        fingerprint.as_deref(),
        std::time::Duration::from_secs(20),
    )?;

    let resp = client
        .post(&url)
        .json(&serde_json::json!({
            "pairing_code": pairing_code.trim(),
            "device_label": device_label.unwrap_or_else(|| "desktop".into()),
        }))
        .send()
        .await
        .map_err(|e| {
            let chain = {
                let mut s = String::new();
                let mut cur: Option<&dyn std::error::Error> = Some(&e);
                while let Some(c) = cur {
                    s.push_str(&c.to_string());
                    s.push(' ');
                    cur = c.source();
                }
                s
            };
            if chain.contains("empreinte") {
                "Le certificat présenté ne correspond pas à l'empreinte fournie par votre \
                 administrateur. Ne saisissez pas le code : signalez-le d'abord."
                    .to_string()
            } else {
                format!(
                    "Serveur injoignable ({e}). Vérifiez qu'il est allumé et que vous êtes \
                     sur le bon réseau."
                )
            }
        })?;

    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("Code incorrect ou expiré. Affichez un nouveau QR sur l'hôte.".into());
    }
    if resp.status() == reqwest::StatusCode::CONFLICT {
        return Err(
            "Aucun compte administrateur sur ce serveur : l'appairage par code exige un compte \
             à appairer."
                .into(),
        );
    }
    if !resp.status().is_success() {
        return Err(refus_explique("l'appairage", resp).await);
    }

    let body: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("réponse illisible : {e}"))?;
    let token = body
        .get("token")
        .and_then(|t| t.as_str())
        .ok_or("Le serveur n'a pas renvoyé de jeton.")?
        .to_string();
    let device_label = body
        .get("device_label")
        .and_then(|d| d.as_str())
        .unwrap_or("desktop")
        .to_string();

    let session = Session {
        server_url: server_url.trim_end_matches('/').to_string(),
        username: device_label,
        token,
    };
    retenir_la_session(session)
}
