//! Embarque l'interface web (`apps/web/dist`) dans le service.
//!
//! Elle voyage ainsi avec tous les paquets — bureau, serveur, archives — et
//! reste toujours de la même version que l'API qu'elle appelle. Sans elle (une
//! compilation de développement), le service sert sa page d'accueil ; une
//! release pose `LOCARYN_WEB_REQUIS=1` pour ne jamais partir sans.

use std::path::{Path, PathBuf};
use std::{env, fs, io};

fn main() -> io::Result<()> {
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-env-changed=LOCARYN_WEB_REQUIS");
    let dossier = PathBuf::from(variable("CARGO_MANIFEST_DIR")?).join("../../apps/web/dist");
    let mut fichiers = Vec::new();
    if dossier.join("index.html").is_file() {
        println!("cargo:rerun-if-changed={}", dossier.display());
        ranger(&dossier.canonicalize()?, "", &mut fichiers)?;
        fichiers.sort();
    } else if env::var("LOCARYN_WEB_REQUIS").is_ok_and(|v| v == "1") {
        return Err(io::Error::other(
            "interface web absente : lancez « pnpm --dir apps/web build » avant de compiler le service",
        ));
    }
    let lignes: String = fichiers
        .iter()
        .map(|(nom, chemin)| format!("    ({nom:?}, include_bytes!({chemin:?})),\n"))
        .collect();
    fs::write(
        PathBuf::from(variable("OUT_DIR")?).join("interface_web.rs"),
        format!("&[\n{lignes}]\n"),
    )
}

fn variable(nom: &str) -> io::Result<String> {
    env::var(nom).map_err(io::Error::other)
}

/// Relève les fichiers d'un dossier, nommés comme la page les demande.
fn ranger(dossier: &Path, prefixe: &str, fichiers: &mut Vec<(String, PathBuf)>) -> io::Result<()> {
    for entree in fs::read_dir(dossier)? {
        let entree = entree?;
        let nom = format!("{prefixe}{}", entree.file_name().to_string_lossy());
        if entree.file_type()?.is_dir() {
            ranger(&entree.path(), &format!("{nom}/"), fichiers)?;
        } else {
            fichiers.push((nom, entree.path()));
        }
    }
    Ok(())
}
