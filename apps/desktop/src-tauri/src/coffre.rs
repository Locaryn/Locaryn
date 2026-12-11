//! Le coffre : les secrets repérés dans les messages, et la vérification
//! d'identité qui garde leur affichage.
//!
//! Un jeton, un mot de passe ou une clé collés dans la conversation
//! s'affichent masqués (les premiers caractères seulement, pour les
//! reconnaître). Les voir en entier ou les copier passe par la vérification
//! du système — Windows Hello (code PIN, visage, empreinte), adossée au TPM —
//! comme les mots de passe enregistrés d'un navigateur.
//!
//! Chaque secret envoyé est aussi rangé au trousseau du système (Gestionnaire
//! d'identifiants sous Windows) : la valeur n'est écrite que là. Ce fichier-ci
//! n'en garde que la description visible à l'écran — nature, premiers
//! caractères, date — pour la liste du coffre.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// Ce que la liste du coffre montre d'un secret, jamais sa valeur.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entree {
    pub id: String,
    /// « Clé OpenAI », « Jeton GitHub », « Mot de passe »…
    pub nature: String,
    /// Les premiers caractères, ceux que l'interface montre déjà.
    pub debut: String,
    pub longueur: usize,
    /// Epoch secondes.
    pub ajoute: u64,
}

/// Nombre de caractères laissés visibles : assez pour reconnaître un jeton
/// (« sk-p », « ghp_ »), trop peu pour en deviner le reste.
pub const VISIBLES: usize = 4;

fn chemin() -> std::path::PathBuf {
    locaryn_config::default_data_dir().join("coffre.json")
}

fn cle(id: &str) -> String {
    format!("locaryn/coffre/{id}")
}

/// Identité stable d'un secret : le même jeton collé deux fois n'occupe
/// qu'une place.
fn identifiant(valeur: &str) -> String {
    let h = Sha256::digest(valeur.as_bytes());
    h.iter().take(12).map(|b| format!("{b:02x}")).collect()
}

fn debut(valeur: &str) -> String {
    valeur.chars().take(VISIBLES).collect()
}

pub fn charger() -> Vec<Entree> {
    std::fs::read(chemin())
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn ecrire(entrees: &[Entree]) -> Result<(), String> {
    let p = chemin();
    if let Some(d) = p.parent() {
        std::fs::create_dir_all(d).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_vec_pretty(entrees).map_err(|e| e.to_string())?;
    std::fs::write(p, json).map_err(|e| e.to_string())
}

/// Ranger un secret ; rien ne change s'il y est déjà.
pub fn garder(core: &super::Core, valeur: &str, nature: &str) -> Result<Entree, String> {
    let valeur = valeur.trim();
    if valeur.chars().count() <= VISIBLES {
        return Err("secret trop court pour être rangé".into());
    }
    let id = identifiant(valeur);
    let mut entrees = charger();
    if let Some(e) = entrees.iter().find(|e| e.id == id) {
        return Ok(e.clone());
    }
    core.keychain
        .put(&cle(&id), valeur)
        .map_err(|e| format!("trousseau du système indisponible : {e}"))?;
    let entree = Entree {
        id,
        nature: nature.chars().take(60).collect(),
        debut: debut(valeur),
        longueur: valeur.chars().count(),
        ajoute: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0),
    };
    entrees.push(entree.clone());
    ecrire(&entrees)?;
    Ok(entree)
}

pub fn oublier(core: &super::Core, id: &str) -> Result<(), String> {
    let mut entrees = charger();
    entrees.retain(|e| e.id != id);
    ecrire(&entrees)?;
    core.keychain.delete(&cle(id)).map_err(|e| e.to_string())
}

/// Issue d'une vérification d'identité.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(not(windows), allow(dead_code))]
pub enum Verification {
    /// La personne s'est identifiée.
    Verifiee,
    /// Elle a annulé, ou l'identification a échoué.
    Refusee,
    /// Le système n'a pas de vérification configurée (pas de code PIN Windows
    /// Hello) ou ne sait pas en faire : rien ne protège davantage l'affichage
    /// que la session ouverte elle-même.
    Indisponible,
}

/// Demander au système de vérifier l'identité de la personne devant l'écran.
pub fn verifier(app: &tauri::AppHandle, raison: &str) -> Verification {
    #[cfg(windows)]
    {
        windows_hello(app, raison)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, raison);
        Verification::Indisponible
    }
}

#[cfg(windows)]
fn windows_hello(app: &tauri::AppHandle, raison: &str) -> Verification {
    use tauri::Manager as _;
    use windows::core::{factory, HSTRING};
    use windows::Security::Credentials::UI::{
        UserConsentVerificationResult, UserConsentVerifier, UserConsentVerifierAvailability,
    };
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::WinRT::IUserConsentVerifierInterop;
    use windows_future::IAsyncOperation;

    let dispo = UserConsentVerifier::CheckAvailabilityAsync().and_then(|op| op.get());
    match dispo {
        Ok(UserConsentVerifierAvailability::Available) => {}
        Ok(_) => return Verification::Indisponible,
        Err(e) => {
            tracing::warn!(erreur = %e, "Windows Hello injoignable");
            return Verification::Indisponible;
        }
    }
    // La fenêtre de l'application comme parent : sans elle, la demande de
    // Windows Hello s'ouvre derrière et l'application semble figée.
    let hwnd = app
        .get_webview_window(crate::startup::MAIN_LABEL)
        .and_then(|w| w.hwnd().ok())
        .map(|h| HWND(h.0))
        .unwrap_or_default();
    let resultat = factory::<UserConsentVerifier, IUserConsentVerifierInterop>().and_then(|i| {
        let op: IAsyncOperation<UserConsentVerificationResult> =
            unsafe { i.RequestVerificationForWindowAsync(hwnd, &HSTRING::from(raison))? };
        op.get()
    });
    match resultat {
        Ok(UserConsentVerificationResult::Verified) => Verification::Verifiee,
        Ok(UserConsentVerificationResult::DeviceNotPresent)
        | Ok(UserConsentVerificationResult::NotConfiguredForUser)
        | Ok(UserConsentVerificationResult::DisabledByPolicy) => Verification::Indisponible,
        Ok(_) => Verification::Refusee,
        Err(e) => {
            tracing::warn!(erreur = %e, "vérification Windows Hello en échec");
            Verification::Refusee
        }
    }
}

// --- Commandes ---------------------------------------------------------------

#[tauri::command]
pub async fn verifier_identite(app: tauri::AppHandle, raison: String) -> Verification {
    // L'attente de Windows Hello bloque : hors du fil de l'interface.
    tauri::async_runtime::spawn_blocking(move || verifier(&app, &raison))
        .await
        .unwrap_or(Verification::Refusee)
}

#[tauri::command]
pub fn coffre_garder(
    core: tauri::State<'_, super::Core>,
    valeur: String,
    nature: String,
) -> Result<Entree, String> {
    garder(&core, &valeur, &nature)
}

#[tauri::command]
pub fn coffre_liste() -> Vec<Entree> {
    let mut e = charger();
    e.sort_by(|a, b| b.ajoute.cmp(&a.ajoute));
    e
}

/// La valeur d'un secret du coffre, après vérification de l'identité.
/// `None` quand la personne a refusé ou que l'entrée n'existe plus.
#[tauri::command]
pub async fn coffre_reveler(
    app: tauri::AppHandle,
    core: tauri::State<'_, super::Core>,
    id: String,
) -> Result<Option<String>, String> {
    let keychain = core.keychain.clone();
    let raison = "Locaryn veut afficher un secret enregistré.".to_string();
    tauri::async_runtime::spawn_blocking(move || {
        if verifier(&app, &raison) == Verification::Refusee {
            return Ok(None);
        }
        match keychain.get(&cle(&id)) {
            Ok(v) => Ok(Some(v)),
            Err(locaryn_auth::KeychainError::NotFound(_)) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn coffre_oublier(core: tauri::State<'_, super::Core>, id: String) -> Result<(), String> {
    oublier(&core, &id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identite_stable_et_debut_court() {
        assert_eq!(
            identifiant("sk-abc123456789"),
            identifiant("sk-abc123456789")
        );
        assert_ne!(
            identifiant("sk-abc123456789"),
            identifiant("sk-abc123456780")
        );
        assert_eq!(debut("ghp_abcdefgh"), "ghp_");
        assert_eq!(identifiant("x").len(), 24);
    }
}
