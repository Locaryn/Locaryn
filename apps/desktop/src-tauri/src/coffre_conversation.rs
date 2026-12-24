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

use locaryn_auth::{Keychain, KeychainError};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::{Mutex, MutexGuard};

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

/// L'entrée qui garde déjà cette valeur : le même jeton collé deux fois
/// n'occupe qu'une place.
///
/// Les valeurs se comparent au trousseau. L'identifiant était l'empreinte
/// SHA-256 du secret : écrite en clair ici, à côté de son début et de sa
/// longueur, elle suffisait à retrouver un mot de passe ordinaire par essais.
fn deja_range<'a>(
    entrees: &'a [Entree],
    valeur: &str,
    lire: impl Fn(&str) -> Option<String>,
) -> Option<&'a Entree> {
    let (debut, longueur) = (debut(valeur), valeur.chars().count());
    entrees
        .iter()
        .filter(|e| e.debut == debut && e.longueur == longueur)
        .find(|e| lire(&e.id).as_deref() == Some(valeur))
}

fn debut(valeur: &str) -> String {
    valeur.chars().take(VISIBLES).collect()
}

/// La liste rangée. Un fichier illisible est une erreur, pas une liste vide :
/// la prochaine écriture effacerait sinon des secrets restés au trousseau.
fn charger(fichier: &Path) -> Result<Vec<Entree>, String> {
    let octets = match std::fs::read(fichier) {
        Ok(b) => b,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(format!("coffre illisible : {e}")),
    };
    serde_json::from_slice(&octets).map_err(|e| format!("coffre illisible : {e}"))
}

fn ecrire(fichier: &Path, entrees: &[Entree]) -> Result<(), String> {
    let json = serde_json::to_vec_pretty(entrees).map_err(|e| e.to_string())?;
    locaryn_config::fichier_prive::ecrire(fichier, json).map_err(|e| e.to_string())
}

/// À tenir de la lecture à l'écriture : un message à deux secrets lance deux
/// rangements à la fois, et le dernier effaçait l'entrée de l'autre.
fn verrou() -> MutexGuard<'static, ()> {
    static MODIFICATION: Mutex<()> = Mutex::new(());
    MODIFICATION.lock().unwrap_or_else(|e| e.into_inner())
}

/// Ranger un secret ; rien ne change s'il y est déjà.
fn garder(
    trousseau: &dyn Keychain,
    fichier: &Path,
    valeur: &str,
    nature: &str,
) -> Result<Entree, String> {
    let valeur = valeur.trim();
    if valeur.chars().count() <= VISIBLES {
        return Err("secret trop court pour être rangé".into());
    }
    let _garde = verrou();
    let mut entrees = charger(fichier)?;
    let lire = |id: &str| trousseau.get(&cle(id)).ok();
    if let Some(e) = deja_range(&entrees, valeur, lire) {
        return Ok(e.clone());
    }
    let id = uuid::Uuid::new_v4().simple().to_string();
    trousseau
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
    ecrire(fichier, &entrees)?;
    Ok(entree)
}

fn oublier(trousseau: &dyn Keychain, fichier: &Path, id: &str) -> Result<(), String> {
    let _garde = verrou();
    let mut entrees = charger(fichier)?;
    entrees.retain(|e| e.id != id);
    ecrire(fichier, &entrees)?;
    match trousseau.delete(&cle(id)) {
        // Déjà parti du trousseau : c'est ce qu'on demandait.
        Ok(()) | Err(KeychainError::NotFound(_)) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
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
    // Windows Hello s'ouvre derrière et l'application semble figée. `get_window`
    // la rend aussi quand un onglet du navigateur intégré y est ouvert.
    let hwnd = match app.get_window(crate::startup::MAIN_LABEL).map(|w| w.hwnd()) {
        Some(Ok(h)) => HWND(h.0),
        Some(Err(e)) => {
            tracing::warn!(erreur = %e, "Windows Hello s'ouvre sans fenêtre parente");
            HWND::default()
        }
        None => HWND::default(),
    };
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

#[tauri::command(async)]
pub fn coffre_garder(
    core: tauri::State<'_, super::Core>,
    valeur: String,
    nature: String,
) -> Result<Entree, String> {
    garder(core.keychain.as_ref(), &chemin(), &valeur, &nature)
}

#[tauri::command(async)]
pub fn coffre_liste() -> Result<Vec<Entree>, String> {
    let mut e = charger(&chemin())?;
    e.sort_by(|a, b| b.ajoute.cmp(&a.ajoute));
    Ok(e)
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
            Err(KeychainError::NotFound(_)) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command(async)]
pub fn coffre_oublier(core: tauri::State<'_, super::Core>, id: String) -> Result<(), String> {
    oublier(core.keychain.as_ref(), &chemin(), &id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_meme_secret_n_occupe_qu_une_place() {
        let entree = |id: &str| Entree {
            id: id.into(),
            nature: "Jeton".into(),
            debut: "ghp_".into(),
            longueur: 12,
            ajoute: 0,
        };
        let entrees = [entree("a"), entree("b")];
        // Deux jetons de même début et de même longueur : seule la valeur
        // gardée au trousseau les distingue.
        let lire = |id: &str| (id == "b").then(|| "ghp_deuxieme".to_string());
        let trouve = deja_range(&entrees, "ghp_deuxieme", lire).map(|e| e.id.as_str());
        assert_eq!(trouve, Some("b"));
        assert!(deja_range(&entrees, "ghp_autrecho", lire).is_none());
        assert_eq!(debut("ghp_abcdefgh"), "ghp_");
    }

    #[derive(Default)]
    struct TrousseauEnMemoire(Mutex<std::collections::HashMap<String, String>>);

    impl Keychain for TrousseauEnMemoire {
        fn put(&self, cle: &str, valeur: &str) -> Result<(), KeychainError> {
            self.0.lock().unwrap().insert(cle.into(), valeur.into());
            Ok(())
        }
        fn get(&self, cle: &str) -> Result<String, KeychainError> {
            let absent = || KeychainError::NotFound(cle.into());
            self.0.lock().unwrap().get(cle).cloned().ok_or_else(absent)
        }
        fn delete(&self, cle: &str) -> Result<(), KeychainError> {
            let absent = || KeychainError::NotFound(cle.into());
            self.0
                .lock()
                .unwrap()
                .remove(cle)
                .map(drop)
                .ok_or_else(absent)
        }
    }

    /// Un message collé avec plusieurs secrets les range tous à la fois.
    #[test]
    fn des_rangements_simultanes_ne_perdent_aucune_entree() {
        let dossier = std::env::temp_dir().join(format!("locaryn-coffre-{}", std::process::id()));
        let fichier = dossier.join("coffre.json");
        let trousseau = TrousseauEnMemoire::default();
        let ids: Vec<String> = std::thread::scope(|s| {
            let taches: Vec<_> = (0..8)
                .map(|i| {
                    let (t, f) = (&trousseau, &fichier);
                    s.spawn(move || garder(t, f, &format!("ghp_secret{i}"), "Jeton").unwrap().id)
                })
                .collect();
            taches.into_iter().map(|t| t.join().unwrap()).collect()
        });
        assert_eq!(charger(&fichier).unwrap().len(), 8);

        std::thread::scope(|s| {
            for id in &ids[1..] {
                s.spawn(|| oublier(&trousseau, &fichier, id).unwrap());
            }
        });
        let restes = charger(&fichier).unwrap();
        assert_eq!(restes.len(), 1);
        assert_eq!(restes[0].id, ids[0]);
        assert_eq!(trousseau.0.lock().unwrap().len(), 1);
        std::fs::remove_dir_all(&dossier).unwrap();
    }
}
