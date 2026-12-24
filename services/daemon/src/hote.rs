//! Le secret de l'hôte : ce qui distingue l'application de cette machine d'un
//! appelant quelconque.
//!
//! « L'adresse du pair est la boucle locale, donc c'est cette machine » ne
//! tient plus dès qu'un relais local existe : le tunnel du mode Remote
//! (cloudflared, ngrok, `ssh -R`) se connecte depuis 127.0.0.1 et y amène
//! tout Internet. La preuve est donc la possession d'un secret écrit au
//! démarrage dans un fichier que seul le compte de la personne peut lire, et
//! que l'application de bureau envoie dans l'en-tête [`EN_TETE`].
//!
//! Il ouvre ce que seul l'hôte doit voir (le code d'appairage, le QR de
//! connexion d'un compte) et vaut un compte administrateur auprès du service :
//! qui peut lire ce fichier peut déjà lire la base.

use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex, OnceLock};
use std::time::{Duration, Instant};

/// L'en-tête qui porte le secret.
pub const EN_TETE: &str = "x-locaryn-host";

static SECRET: OnceLock<String> = OnceLock::new();

pub fn fichier(data_dir: &Path) -> PathBuf {
    data_dir.join("host.token")
}

/// Trente-deux octets du système, en hexadécimal.
fn secret_neuf() -> String {
    use rand::RngCore;
    let mut b = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut b);
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// Tirer un nouveau secret et l'écrire, lisible du seul propriétaire.
/// Un secret par démarrage : un fichier copié la veille ne sert plus.
///
/// À n'appeler qu'une fois le port pris. Un second service lancé par erreur
/// (l'application et `locaryn daemon start`) échoue sur le port occupé ; s'il
/// avait déjà réécrit ce fichier, celui qui tourne refusait ensuite
/// l'application de sa propre machine jusqu'au redémarrage.
pub fn initialiser(data_dir: &Path) -> std::io::Result<()> {
    // Un seul secret par processus : le fichier est réécrit avec lui.
    let secret = SECRET.get_or_init(secret_neuf);
    locaryn_config::fichier_prive::ecrire(&fichier(data_dir), secret)?;
    // Le même, là où `locaryn` tapé dans un terminal de cette machine le lit :
    // il l'envoie en jeton (« Bearer »), faute de connaître l'en-tête.
    locaryn_config::fichier_prive::ecrire(&locaryn_config::cli_token_file(data_dir), secret)
}

fn egal(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |d, (x, y)| d | (x ^ y)) == 0
}

/// L'application de cette machine : la boucle locale **et** le secret. La
/// boucle seule ne suffit pas (le tunnel en vient), et le secret présenté du
/// réseau n'a rien à y faire : l'application s'adresse toujours à 127.0.0.1.
pub fn est_ici(pair: std::net::SocketAddr, headers: &axum::http::HeaderMap) -> bool {
    pair.ip().to_canonical().is_loopback() && est_hote(headers)
}

/// La requête porte-t-elle le secret de l'hôte ?
pub fn est_hote(headers: &axum::http::HeaderMap) -> bool {
    let Some(secret) = SECRET.get() else {
        return false;
    };
    let texte = |nom: &str| headers.get(nom).and_then(|v| v.to_str().ok());
    let jeton = texte("authorization").and_then(|v| v.strip_prefix("Bearer "));
    [texte(EN_TETE), jeton]
        .into_iter()
        .flatten()
        .any(|v| egal(v.trim().as_bytes(), secret.as_bytes()))
}

// --- Échecs par adresse --------------------------------------------------------

/// Échecs récents par adresse et par porte (connexion, appairage, code) : un
/// plafond par adresse ne laisse pas un inconnu bloquer tout le monde, et
/// survit à la régénération d'un code.
type Echecs = std::collections::HashMap<(&'static str, IpAddr), Vec<Instant>>;

static ECHECS: LazyLock<Mutex<Echecs>> =
    LazyLock::new(|| Mutex::new(std::collections::HashMap::new()));

const FENETRE: Duration = Duration::from_secs(600);

/// Trop d'échecs récents depuis cette adresse pour cette porte ?
pub fn bloque(porte: &'static str, ip: IpAddr, max: usize) -> bool {
    let mut m = ECHECS.lock().unwrap_or_else(|e| e.into_inner());
    m.retain(|_, v| {
        v.retain(|t| t.elapsed() < FENETRE);
        !v.is_empty()
    });
    m.get(&(porte, ip.to_canonical()))
        .is_some_and(|v| v.len() >= max)
}

pub fn echec(porte: &'static str, ip: IpAddr) {
    ECHECS
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .entry((porte, ip.to_canonical()))
        .or_default()
        .push(Instant::now());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_secret_ouvre_et_rien_d_autre() {
        let d = std::env::temp_dir().join(format!("locaryn-hote-{}", std::process::id()));
        initialiser(&d).unwrap();
        let secret = std::fs::read_to_string(fichier(&d)).unwrap();
        let mut h = axum::http::HeaderMap::new();
        assert!(!est_hote(&h));
        h.insert(EN_TETE, "faux".parse().unwrap());
        assert!(!est_hote(&h));
        h.insert(EN_TETE, secret.parse().unwrap());
        assert!(est_hote(&h));
        // Le terminal de cette machine lit le même, et l'envoie en jeton.
        let poste = std::fs::read_to_string(locaryn_config::cli_token_file(&d)).unwrap();
        let mut h = axum::http::HeaderMap::new();
        h.insert("authorization", format!("Bearer {poste}").parse().unwrap());
        assert!(est_hote(&h));
        h.insert("authorization", "Bearer faux".parse().unwrap());
        assert!(!est_hote(&h));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt as _;
            let mode = std::fs::metadata(fichier(&d)).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        let _ = std::fs::remove_dir_all(d);
    }

    /// La boucle locale passe, en IPv4 comme en IPv6 ; une adresse du réseau
    /// est refusée, et le tunnel (127.0.0.1 sans le secret) aussi.
    #[test]
    fn seule_l_application_de_cette_machine_est_ici() {
        let d = std::env::temp_dir().join(format!("locaryn-ici-{}", uuid::Uuid::new_v4()));
        initialiser(&d).unwrap();
        let mut hote = axum::http::HeaderMap::new();
        let secret = std::fs::read_to_string(fichier(&d)).unwrap();
        hote.insert(EN_TETE, secret.parse().unwrap());
        let ici = |a: &str, h: &axum::http::HeaderMap| est_ici(a.parse().unwrap(), h);
        for local in ["127.0.0.1:5000", "[::1]:5000", "[::ffff:127.0.0.1]:5000"] {
            assert!(ici(local, &hote), "{local}");
        }
        assert!(!ici("192.168.1.40:5000", &hote));
        assert!(!ici("[::ffff:192.168.1.40]:5000", &hote));
        assert!(!ici("127.0.0.1:5000", &axum::http::HeaderMap::new()));
        std::fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn les_echecs_se_comptent_par_adresse() {
        let a: IpAddr = "10.9.8.7".parse().unwrap();
        let b: IpAddr = "10.9.8.6".parse().unwrap();
        for _ in 0..3 {
            echec("test", a);
        }
        assert!(bloque("test", a, 3));
        assert!(!bloque("test", b, 3));
        assert!(!bloque("autre", a, 3));
    }
}
