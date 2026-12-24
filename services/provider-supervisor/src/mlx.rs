//! MLX — le moteur d'Apple pour ses puces (M1 à M5), plus rapide que
//! llama.cpp sur Mac à modèle égal.
//!
//! Locaryn l'installe seul, sans rien demander à la personne : `uv` (un
//! binaire épinglé, empreinte vérifiée) pose un Python 3.12 privé et
//! `mlx-lm` dans `<données>/mlx/venv`. Le moteur est ensuite déclaré comme un
//! moteur d'extension (`ext:mlx`) : démarrage, sonde, arrêt et choix du
//! modèle passent par le même chemin que les autres.
//!
//! Les modèles MLX sont des dépôts Hugging Face (`mlx-community/…`) :
//! `mlx_lm.server` les télécharge lui-même au premier chargement.

use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::extension_engine::EngineSource;
use crate::SupervisorError;

/// `uv` épinglé : version et empreinte de l'archive macOS arm64.
const UV_VERSION: &str = "0.13.10";
const UV_SHA256: &str = "e419bf07533bdbf48795fc793601c834dd79db57a8c49ce8e25cfe3a8639958d";
/// `mlx-lm` épinglé (exige Python 3.11 ou plus).
const MLX_LM_VERSION: &str = "0.32.2";
const PYTHON_VERSION: &str = "3.12";
/// Port local du serveur MLX, à l'écart de llama-server (8080-8099).
pub const MLX_PORT: u16 = 8110;
/// Le jeton du moteur, tel que les réglages et le chat le connaissent.
pub const MLX_ENGINE: &str = "ext:mlx";

/// Cette machine sait-elle faire tourner MLX ? Un Mac à puce Apple.
pub fn disponible() -> bool {
    cfg!(all(target_os = "macos", target_arch = "aarch64"))
}

fn racine() -> PathBuf {
    locaryn_config::default_data_dir().join("mlx")
}

fn python_du_venv() -> PathBuf {
    racine().join("venv").join("bin").join("python")
}

fn dossier_manifeste() -> PathBuf {
    racine().join("moteur")
}

/// MLX est-il installé et prêt à servir ?
pub fn installe() -> bool {
    python_du_venv().exists() && racine().join(".installe").exists()
}

fn erreur(message: impl Into<String>) -> SupervisorError {
    SupervisorError::SpawnFailed(
        crate::ProviderEngine::Extension("mlx".into()),
        message.into(),
    )
}

/// Installer MLX : `uv`, puis Python et `mlx-lm` dans un environnement privé.
/// `etape` reçoit une phrase courte à chaque étape.
pub async fn installer(etape: &(dyn Fn(&str) + Send + Sync)) -> Result<(), SupervisorError> {
    if !disponible() {
        return Err(erreur(
            "MLX ne tourne que sur un Mac à puce Apple (M1 ou plus récent).",
        ));
    }
    let racine = racine();
    std::fs::create_dir_all(&racine)?;

    etape("Téléchargement de l'installateur…");
    let uv = installer_uv(&racine).await?;

    etape("Installation de Python…");
    vider_l_environnement(&racine)?;
    let venv = racine.join("venv");
    lancer(
        std::process::Command::new(&uv)
            .args(["venv", "--python", PYTHON_VERSION, "--seed"])
            .arg(&venv)
            .env("UV_PYTHON_INSTALL_DIR", racine.join("python")),
    )
    .await?;

    etape("Installation de MLX…");
    lancer(
        std::process::Command::new(&uv)
            .args(["pip", "install", "--python"])
            .arg(python_du_venv())
            .arg(format!("mlx-lm=={MLX_LM_VERSION}")),
    )
    .await?;

    std::fs::write(racine.join(".installe"), MLX_LM_VERSION)?;
    ecrire_manifeste()?;
    etape("MLX est prêt.");
    Ok(())
}

/// Repartir de zéro : `uv venv` refuse un dossier déjà là, et un essai
/// interrompu en laisse un, parfois trop incomplet pour que `--clear`
/// l'accepte. La marque part d'abord : un nouvel essai interrompu à son tour
/// ne doit pas passer pour une installation finie.
fn vider_l_environnement(racine: &Path) -> std::io::Result<()> {
    let absent_ou_retire = |r: std::io::Result<()>| match r {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        r => r,
    };
    absent_ou_retire(std::fs::remove_file(racine.join(".installe")))?;
    absent_ou_retire(std::fs::remove_dir_all(racine.join("venv")))
}

async fn installer_uv(racine: &Path) -> Result<PathBuf, SupervisorError> {
    let dossier = racine.join("uv");
    let binaire = dossier.join("uv");
    if binaire.exists() {
        return Ok(binaire);
    }
    std::fs::create_dir_all(&dossier)?;
    let archive = dossier.join("uv.tar.gz");
    let url = format!(
        "https://github.com/astral-sh/uv/releases/download/{UV_VERSION}/uv-aarch64-apple-darwin.tar.gz"
    );
    crate::runtime_install::download(&url, &archive, None).await?;
    let octets = std::fs::read(&archive)?;
    let empreinte = {
        use sha2::Digest as _;
        let h = sha2::Sha256::digest(&octets);
        h.iter().map(|b| format!("{b:02x}")).collect::<String>()
    };
    if empreinte != UV_SHA256 {
        let _ = std::fs::remove_file(&archive);
        return Err(erreur(
            "l'installateur téléchargé ne correspond pas à l'empreinte attendue — rien n'a été lancé",
        ));
    }
    crate::runtime_install::extract_tar_gz(&archive, &dossier)?;
    let _ = std::fs::remove_file(&archive);
    if !binaire.exists() {
        if let Some(trouve) = crate::runtime_install::find_file(&dossier, "uv", 2) {
            std::fs::rename(trouve, &binaire)?;
        }
    }
    binaire
        .exists()
        .then_some(binaire)
        .ok_or_else(|| erreur("uv introuvable dans l'archive"))
}

/// Lancer une étape d'installation, sans console, et rendre sa fin d'erreur.
async fn lancer(commande: &mut std::process::Command) -> Result<(), SupervisorError> {
    locaryn_config::hide_console(commande);
    let mut commande = tokio::process::Command::from(std::mem::replace(
        commande,
        std::process::Command::new("true"),
    ));
    let sortie = commande.output().await?;
    if sortie.status.success() {
        return Ok(());
    }
    let texte = String::from_utf8_lossy(&sortie.stderr);
    let fin: String = texte
        .lines()
        .rev()
        .take(4)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect::<Vec<_>>()
        .join("\n");
    Err(erreur(format!("installation de MLX interrompue : {fin}")))
}

/// Le manifeste du moteur `ext:mlx`, écrit à côté de l'environnement.
fn ecrire_manifeste() -> Result<(), SupervisorError> {
    let dossier = dossier_manifeste();
    std::fs::create_dir_all(&dossier)?;
    let texte = serde_json::to_string_pretty(&manifeste())
        .map_err(|e| erreur(format!("manifeste MLX : {e}")))?;
    std::fs::write(dossier.join("morph.json"), texte)?;
    Ok(())
}

fn manifeste() -> serde_json::Value {
    let python = python_du_venv().to_string_lossy().into_owned();
    serde_json::json!({
        "apiVersion": "0.1",
        "name": "mlx",
        "version": MLX_LM_VERSION,
        "description": "MLX d'Apple, intégré à Locaryn pour les Mac à puce Apple.",
        "author": "Locaryn",
        "license": "MIT",
        "engine": {
            "id": "mlx",
            "label": "MLX (Apple)",
            "driver": "openai_compat",
            "api_url": format!("http://127.0.0.1:{MLX_PORT}"),
            "port": MLX_PORT,
            "install": { "kind": "existing", "package": "mlx-lm", "version": MLX_LM_VERSION },
            "lifecycle": {
                "start": [
                    python, "-m", "mlx_lm.server",
                    "--host", "127.0.0.1", "--port", "{{port}}",
                    "--model", "{{model}}"
                ],
                "env": {
                    "HF_HOME": locaryn_config::hf_cache_dir().to_string_lossy(),
                    "HF_HUB_DISABLE_TELEMETRY": "1"
                },
                "health": {
                    "method": "GET",
                    "url": format!("http://127.0.0.1:{MLX_PORT}/v1/models"),
                    "retries": 900,
                    "interval_ms": 2000
                },
                "requires_model": true
            },
            "model_formats": { "hf_repo_ids": true, "directories": true,
                               "directory_markers": ["config.json"] },
            // Un premier chargement télécharge le modèle : des minutes.
            "startup_timeout_secs": 1800,
            "requires": { "os": ["macos"], "gpu": "apple" }
        }
    })
}

/// La source du moteur MLX pour la liste des moteurs, quand il est installé.
pub fn source() -> Option<EngineSource> {
    if !disponible() || !installe() {
        return None;
    }
    let dossier = dossier_manifeste();
    if !dossier.join("morph.json").exists() && ecrire_manifeste().is_err() {
        return None;
    }
    Some(EngineSource {
        manifest_path: dossier.join("morph.json"),
        enabled: true,
    })
}

/// Un modèle MLX conseillé.
#[derive(Debug, Clone, Serialize)]
pub struct ModeleConseille {
    /// Dépôt Hugging Face, servi tel quel par `mlx_lm.server`.
    pub repo: &'static str,
    pub nom: &'static str,
    /// Taille des poids, en Go.
    pub taille_go: f64,
    /// Ce qu'il fait bien, en trois mots.
    pub usage: &'static str,
}

/// Le catalogue, du plus petit au plus grand. Quantifiés en 4 bits par la
/// communauté MLX : le meilleur compromis qualité / mémoire sur Mac.
const CATALOGUE: &[ModeleConseille] = &[
    ModeleConseille {
        repo: "mlx-community/Qwen3-1.7B-4bit",
        nom: "Qwen3 1.7B",
        taille_go: 1.0,
        usage: "Rapide, léger",
    },
    ModeleConseille {
        repo: "mlx-community/Qwen3-4B-Instruct-2507-4bit",
        nom: "Qwen3 4B",
        taille_go: 2.3,
        usage: "Polyvalent",
    },
    ModeleConseille {
        repo: "mlx-community/Qwen3-8B-4bit",
        nom: "Qwen3 8B",
        taille_go: 4.6,
        usage: "Polyvalent",
    },
    ModeleConseille {
        repo: "mlx-community/Qwen3-14B-4bit",
        nom: "Qwen3 14B",
        taille_go: 8.3,
        usage: "Raisonnement",
    },
    ModeleConseille {
        repo: "mlx-community/gpt-oss-20b-MXFP4-Q8",
        nom: "gpt-oss 20B",
        taille_go: 12.1,
        usage: "Outils, rapide",
    },
    ModeleConseille {
        repo: "mlx-community/GLM-4.7-Flash-4bit",
        nom: "GLM 4.7 Flash",
        taille_go: 16.9,
        usage: "Agent, code",
    },
    ModeleConseille {
        repo: "mlx-community/Qwen3-30B-A3B-Instruct-2507-4bit",
        nom: "Qwen3 30B-A3B",
        taille_go: 17.2,
        usage: "MoE, rapide",
    },
    ModeleConseille {
        repo: "mlx-community/Qwen3-Coder-30B-A3B-Instruct-4bit",
        nom: "Qwen3 Coder 30B",
        taille_go: 17.2,
        usage: "Code",
    },
    ModeleConseille {
        repo: "mlx-community/gpt-oss-120b-MXFP4-Q8",
        nom: "gpt-oss 120B",
        taille_go: 63.4,
        usage: "Très grand",
    },
];

/// Les modèles qui tiennent dans `memoire_gpu_go` (la part de la mémoire
/// unifiée que macOS laisse au GPU), le plus grand d'abord : le premier est
/// la recommandation.
pub fn conseilles(memoire_gpu_go: f64) -> Vec<ModeleConseille> {
    // Il faut aussi la place du contexte : 20 % de marge.
    let mut out: Vec<ModeleConseille> = CATALOGUE
        .iter()
        .filter(|m| m.taille_go * 1.2 <= memoire_gpu_go)
        .cloned()
        .collect();
    out.reverse();
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn un_essai_interrompu_ne_bloque_pas_le_suivant() {
        let racine = std::env::temp_dir().join(format!("locaryn-mlx-{}", std::process::id()));
        std::fs::create_dir_all(racine.join("venv").join("bin")).unwrap();
        std::fs::create_dir_all(racine.join("uv")).unwrap();
        std::fs::write(racine.join(".installe"), "0.1").unwrap();
        vider_l_environnement(&racine).unwrap();
        assert!(!racine.join("venv").exists() && !racine.join(".installe").exists());
        assert!(racine.join("uv").is_dir(), "l'installateur est gardé");
        vider_l_environnement(&racine).expect("rien à retirer n'est pas une erreur");
        std::fs::remove_dir_all(&racine).unwrap();
    }

    #[test]
    fn un_mac_de_16_go_se_voit_conseiller_un_modele_qui_tient() {
        // 16 Go unifiés : macOS en laisse ~10,7 au GPU.
        let liste = conseilles(10.7);
        assert!(!liste.is_empty());
        assert!(liste[0].taille_go * 1.2 <= 10.7);
        assert!(liste.windows(2).all(|w| w[0].taille_go >= w[1].taille_go));
    }

    #[test]
    fn le_manifeste_mlx_est_valide() {
        let m: locaryn_extensions::manifest::PluginManifest =
            serde_json::from_value(manifeste()).expect("manifeste lisible");
        locaryn_extensions::manifest::validate(&m).expect("manifeste valide");
        let spec =
            crate::extension_engine::ExtensionEngineSpec::from_manifest(&m, Path::new("/tmp/mlx"))
                .expect("moteur déclaré");
        assert!(spec.serves_model("mlx-community/Qwen3-4B-Instruct-2507-4bit"));
    }

    #[test]
    fn rien_ne_tient_dans_un_demi_go() {
        assert!(conseilles(0.5).is_empty());
    }
}
