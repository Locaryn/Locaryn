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

/// Tirer un nouveau secret et l'écrire, lisible du seul propriétaire.
/// Un secret par démarrage : un fichier copié la veille ne sert plus.
pub fn initialiser(data_dir: &Path) -> std::io::Result<()> {
    // Un seul secret par processus : le fichier est réécrit avec lui.
    let secret = SECRET
        .get_or_init(|| {
            use rand::RngCore;
            let mut b = [0u8; 32];
            rand::rngs::OsRng.fill_bytes(&mut b);
            b.iter().map(|x| format!("{x:02x}")).collect()
        })
        .clone();
    std::fs::create_dir_all(data_dir)?;
    let chemin = fichier(data_dir);
    let _ = std::fs::remove_file(&chemin);
    #[cfg(unix)]
    {
        use std::io::Write as _;
        use std::os::unix::fs::OpenOptionsExt as _;
        let mut f = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&chemin)?;
        f.write_all(secret.as_bytes())?;
    }
    // Sous Windows, le dossier de données est dans le profil de la personne,
    // dont les droits excluent déjà les autres comptes.
    #[cfg(not(unix))]
    std::fs::write(&chemin, secret.as_bytes())?;
    Ok(())
}

fn egal(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |d, (x, y)| d | (x ^ y)) == 0
}

/// La requête vient-elle de l'application de cette machine ?
pub fn est_hote(headers: &axum::http::HeaderMap) -> bool {
    let Some(secret) = SECRET.get() else {
        return false;
    };
    headers
        .get(EN_TETE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| egal(v.trim().as_bytes(), secret.as_bytes()))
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
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt as _;
            let mode = std::fs::metadata(fichier(&d)).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        let _ = std::fs::remove_dir_all(d);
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
