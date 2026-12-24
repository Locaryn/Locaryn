//! Transport encryption for the daemon.
//!
//! Once the daemon is reachable from the network, every request carries a
//! bearer token — and over plain HTTP that token is readable by anyone on the
//! path. Encryption is therefore not optional for an exposed daemon.
//!
//! Two ways to get a certificate:
//!
//! * **Supplied** — point `tls_cert` / `tls_key` at real files. This is what a
//!   company with its own certificate authority will use.
//! * **Generated** — for a machine on a local network with no certificate at
//!   all, one is created on first exposure and reused afterwards. Clients see
//!   an untrusted-issuer warning, which is expected: the fingerprint is logged
//!   so it can be compared once and accepted deliberately.
//!
//! A self-signed certificate stops passive eavesdropping. It does not by
//! itself prove *which* machine answered, so the fingerprint check matters.

use anyhow::Context;
use axum_server::tls_rustls::RustlsConfig;
use locaryn_config::mtls::ensure_server_cert;
use std::path::{Path, PathBuf};

#[derive(Debug)]
pub struct TlsFiles {
    pub cert: PathBuf,
    pub key: PathBuf,
    /// True when this pair was generated rather than supplied.
    pub self_signed: bool,
}

/// Resolve the certificate to serve with, generating one if needed.
pub fn resolve(
    data_dir: &Path,
    cert: Option<&str>,
    key: Option<&str>,
    host: &str,
) -> anyhow::Result<TlsFiles> {
    match (cert, key) {
        (Some(c), Some(k)) => {
            let (c, k) = (PathBuf::from(c), PathBuf::from(k));
            // Fail loudly. Falling back to plaintext when a certificate was
            // requested is how someone ends up believing they are encrypted.
            anyhow::ensure!(c.is_file(), "certificat TLS introuvable : {}", c.display());
            anyhow::ensure!(k.is_file(), "clé TLS introuvable : {}", k.display());
            Ok(TlsFiles {
                cert: c,
                key: k,
                self_signed: false,
            })
        }
        (None, None) => generate(data_dir, host),
        _ => anyhow::bail!(
            "TLS incomplet : indiquez le certificat *et* la clé, ou aucun des deux \
             (un certificat sera alors généré)."
        ),
    }
}

/// Le certificat que le service présente en ce moment, et de quoi le refaire.
struct Presente {
    config: RustlsConfig,
    data_dir: PathBuf,
    noms: std::sync::Mutex<Vec<String>>,
    /// Le port du service exige-t-il un certificat client ?
    clients_exiges: bool,
}

static PRESENTE: std::sync::OnceLock<Presente> = std::sync::OnceLock::new();

/// Présenter un certificat signé par l'autorité locale, et le retenir pour
/// [`couvrir`].
pub async fn presenter(
    data_dir: &Path,
    noms: Vec<String>,
    clients_exiges: bool,
) -> anyhow::Result<RustlsConfig> {
    let (cert, cle) = ensure_server_cert(data_dir, noms.clone())?;
    let config = if clients_exiges {
        RustlsConfig::from_config(exiger_un_certificat(data_dir, &cert, &cle)?)
    } else {
        RustlsConfig::from_pem_file(&cert, &cle)
            .await
            .context("chargement du certificat TLS")?
    };
    let retenu = PRESENTE.set(Presente {
        config: config.clone(),
        data_dir: data_dir.to_path_buf(),
        noms: std::sync::Mutex::new(noms),
        clients_exiges,
    });
    if retenu.is_err() {
        tracing::warn!("certificat déjà présenté : une nouvelle adresse ne le mettra pas à jour");
    }
    Ok(config)
}

/// Every client must present a certificate this server issued. The handshake
/// fails without one, so an unauthorised caller never reaches the application
/// at all — which is what makes forwarding a port to the internet defensible.
fn exiger_un_certificat(
    data_dir: &Path,
    cert: &Path,
    cle: &Path,
) -> anyhow::Result<std::sync::Arc<rustls::ServerConfig>> {
    let ca = crate::mtls::authority(data_dir)?;
    let config = crate::mtls::server_config_requiring_clients(cert, cle, &ca.cert_pem)?;
    Ok(std::sync::Arc::new(config))
}

/// Que le certificat vaille pour cette adresse, dès maintenant.
///
/// Un portable change de Wi-Fi sans redémarrer le service : l'adresse donnée
/// aux autres PC suivait, le certificat restait à l'ancienne, et leur
/// connexion vérifiée échouait jusqu'au redémarrage.
pub async fn couvrir(adresse: &str) -> anyhow::Result<()> {
    let Some(p) = PRESENTE.get() else {
        return Ok(());
    };
    let noms = {
        let mut noms = p.noms.lock().unwrap_or_else(|e| e.into_inner());
        if noms.iter().any(|n| n == adresse) {
            return Ok(());
        }
        noms.push(adresse.to_string());
        noms.clone()
    };
    let (cert, cle) = ensure_server_cert(&p.data_dir, noms)?;
    if p.clients_exiges {
        p.config
            .reload_from_config(exiger_un_certificat(&p.data_dir, &cert, &cle)?);
    } else {
        p.config
            .reload_from_pem_file(&cert, &cle)
            .await
            .context("rechargement du certificat TLS")?;
    }
    tracing::info!(adresse, "certificat étendu à la nouvelle adresse de ce PC");
    Ok(())
}

/// Create — or reuse — a self-signed certificate under `<data_dir>/tls`.
fn generate(data_dir: &Path, host: &str) -> anyhow::Result<TlsFiles> {
    let dir = data_dir.join("tls");
    std::fs::create_dir_all(&dir).context("création du dossier tls")?;
    let cert_path = dir.join("daemon-cert.pem");
    let key_path = dir.join("daemon-key.pem");

    if cert_path.is_file() && key_path.is_file() {
        tracing::info!(cert = %cert_path.display(), "certificat auto-signé réutilisé");
        return Ok(TlsFiles {
            cert: cert_path,
            key: key_path,
            self_signed: true,
        });
    }

    // Names clients might use to reach this machine. A certificate valid only
    // for "localhost" would be rejected the moment someone connects by IP.
    let mut names = vec!["localhost".to_string(), "127.0.0.1".to_string()];
    if !host.is_empty() && host != "0.0.0.0" && !names.contains(&host.to_string()) {
        names.push(host.to_string());
    }
    if let Ok(name) = hostname() {
        if !names.contains(&name) {
            names.push(name);
        }
    }
    for ip in local_ips() {
        if !names.contains(&ip) {
            names.push(ip);
        }
    }

    let generated = rcgen::generate_simple_self_signed(names.clone())
        .context("génération du certificat auto-signé")?;
    std::fs::write(&cert_path, generated.cert.pem()).context("écriture du certificat")?;
    locaryn_config::fichier_prive::ecrire(&key_path, generated.key_pair.serialize_pem())
        .context("écriture de la clé")?;

    tracing::warn!(
        "certificat auto-signé généré pour {} — les clients afficheront un \
         avertissement d'émetteur inconnu au premier contact, c'est attendu. \
         Empreinte à comparer : {}",
        names.join(", "),
        fingerprint(generated.cert.der())
    );
    Ok(TlsFiles {
        cert: cert_path,
        key: key_path,
        self_signed: true,
    })
}

/// SHA-256 of the DER certificate, in the colon-separated form browsers show.
fn fingerprint(der: &[u8]) -> String {
    // Shared with the provisioning command and the client, so all three print
    // the same value for the same certificate.
    locaryn_config::provision::sha256(der)
        .iter()
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join(":")
}

fn hostname() -> anyhow::Result<String> {
    let mut command = std::process::Command::new(if cfg!(windows) { "hostname" } else { "uname" });
    command.args(if cfg!(windows) { vec![] } else { vec!["-n"] });
    // Sans ce drapeau, une console clignote au démarrage du service.
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let out = command.output()?;
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

/// Addresses this machine answers on, so a client can connect by IP.
fn local_ips() -> Vec<String> {
    // Deliberately dependency-free: bind a UDP socket to discover the address
    // the OS would route from. No packet is sent.
    let mut out = Vec::new();
    if let Ok(sock) = std::net::UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                out.push(addr.ip().to_string());
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Le PC change de réseau pendant que le service tourne : l'autre PC, qui
    /// vérifie le nom, entre dès la connexion suivante.
    #[tokio::test]
    async fn une_nouvelle_adresse_est_couverte_sans_redemarrer() {
        // Un autre test de ce programme a pu l'installer avant.
        let _ = rustls::crypto::ring::default_provider().install_default();
        let d = std::env::temp_dir().join(format!("locaryn-couvrir-{}", uuid::Uuid::new_v4()));
        let config = presenter(&d, vec!["localhost".into()], false)
            .await
            .unwrap();
        let ecoute = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        ecoute.set_nonblocking(true).unwrap();
        let url = format!("https://{}/", ecoute.local_addr().unwrap());
        let app = axum::Router::new().route("/", axum::routing::get(|| async { "ok" }));
        tokio::spawn(axum_server::from_tcp_rustls(ecoute, config).serve(app.into_make_service()));

        let ca = std::fs::read(d.join("tls").join("ca-cert.pem")).unwrap();
        let appeler = || {
            let client = reqwest::Client::builder()
                .tls_built_in_root_certs(false)
                .add_root_certificate(reqwest::Certificate::from_pem(&ca).unwrap())
                .no_proxy()
                .build()
                .unwrap();
            client.get(&url).send()
        };
        assert!(appeler().await.is_err(), "127.0.0.1 n'est pas couverte");
        couvrir("127.0.0.1").await.unwrap();
        assert!(appeler().await.unwrap().status().is_success());
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn sha256_matches_known_vectors() {
        // Without this the fingerprint we print could be quietly wrong, and a
        // fingerprint nobody can verify is worse than none.
        use locaryn_config::provision::sha256;
        let hex = |d: [u8; 32]| d.iter().map(|b| format!("{b:02x}")).collect::<String>();
        assert_eq!(
            hex(sha256(b"")),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            hex(sha256(b"abc")),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        // Longer than one block, to exercise the multi-block path.
        assert_eq!(
            hex(sha256(
                b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"
            )),
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
        );
    }

    #[test]
    fn a_half_configured_tls_pair_is_refused() {
        let dir = std::env::temp_dir();
        // Silently serving plaintext when a certificate was named is the
        // failure this prevents.
        assert!(resolve(&dir, Some("cert.pem"), None, "127.0.0.1").is_err());
        assert!(resolve(&dir, None, Some("key.pem"), "127.0.0.1").is_err());
    }

    #[test]
    fn a_missing_certificate_file_is_an_error_not_a_downgrade() {
        let dir = std::env::temp_dir();
        let err = resolve(
            &dir,
            Some("D:/nope/cert.pem"),
            Some("D:/nope/key.pem"),
            "127.0.0.1",
        )
        .unwrap_err()
        .to_string();
        assert!(err.contains("introuvable"), "got: {err}");
    }

    #[test]
    fn a_generated_pair_is_reused_on_the_next_start() {
        let dir = std::env::temp_dir().join(format!(
            "locaryn_tls_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();

        let first = resolve(&dir, None, None, "192.168.1.10").expect("génération");
        assert!(first.self_signed);
        assert!(first.cert.is_file() && first.key.is_file());
        let pem = std::fs::read_to_string(&first.cert).unwrap();
        assert!(pem.starts_with("-----BEGIN CERTIFICATE-----"));

        // Regenerating on every start would change the fingerprint each time,
        // making the one-off trust decision meaningless.
        let second = resolve(&dir, None, None, "192.168.1.10").expect("réutilisation");
        assert_eq!(first.cert, second.cert);
        assert_eq!(pem, std::fs::read_to_string(&second.cert).unwrap());

        let _ = std::fs::remove_file(&first.key);
        std::fs::remove_dir_all(&dir).ok();
    }
}
