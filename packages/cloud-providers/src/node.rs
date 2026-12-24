//! Le Node.js d'une passerelle : trouver celui de la machine, ou en poser un.
//!
//! Sur un PC neuf, Node est le premier obstacle : absent, trop vieux, d'une
//! branche que la passerelle refuse, ou installé pendant que l'application
//! tournait — son `PATH`, figé à son lancement, ne le voit alors pas. On
//! regarde donc aussi aux endroits où il s'installe d'habitude, et on lit sa
//! version avant de s'y fier.
//!
//! Quand rien ne convient, Locaryn pose le sien dans le dossier des
//! passerelles, depuis nodejs.org et après vérification de son empreinte. Ni
//! le `PATH` ni un Node déjà présent ne sont touchés.

use crate::pannes::Panne;
use locaryn_extensions::manifest::CloudLocalRuntime;
use sha2::Digest as _;
use std::collections::HashMap;
use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{LazyLock, Mutex};

/// Sans exigence déclarée, le minimum que demandent les paquets actuels.
const PAR_DEFAUT: &str = ">=20";

/// Un Node utilisable.
#[derive(Debug, Clone, PartialEq)]
pub struct Node {
    pub programme: PathBuf,
    pub version: semver::Version,
    /// Posé par Locaryn pour les passerelles.
    pub prive: bool,
}

/// Ce que la machine offre.
#[derive(Debug, Clone, PartialEq)]
pub enum Trouve {
    Convient(Node),
    /// Il y en a un, mais la passerelle n'en veut pas.
    Refuse(Node),
    Absent,
}

/// Où Locaryn pose ses Node.
pub fn dossier_prive() -> PathBuf {
    locaryn_config::gateways_dir().join(".node")
}

/// Cette passerelle a-t-elle besoin de Node ?
pub fn necessaire(local: &CloudLocalRuntime) -> bool {
    local.install.as_ref().is_some_and(|i| i.kind == "npm")
        || local.start.first().is_some_and(|t| t == "node")
}

/// Les versions que la passerelle accepte : son manifeste, sinon ce que
/// déclare le paquet installé.
pub fn exigence(local: &CloudLocalRuntime, dir: &Path) -> String {
    let install = local.install.as_ref();
    install
        .and_then(|i| i.node.clone())
        .filter(|n| !n.trim().is_empty())
        .or_else(|| {
            let paquet = install?.package.as_deref()?.trim();
            let texte =
                std::fs::read_to_string(dir.join("node_modules").join(paquet).join("package.json"))
                    .ok()?;
            serde_json::from_str::<serde_json::Value>(&texte)
                .ok()?
                .pointer("/engines/node")?
                .as_str()
                .map(str::to_string)
        })
        .unwrap_or_else(|| PAR_DEFAUT.to_string())
}

/// Les alternatives d'une plage npm (`>=22.22.2 <23 || >=24 <27`), dans
/// l'ordre où elles sont écrites.
fn alternatives(plage: &str) -> Vec<semver::VersionReq> {
    plage
        .split("||")
        .filter_map(|a| {
            let virgules = a.split_whitespace().collect::<Vec<_>>().join(",");
            // `>= 22` s'écrit aussi avec une espace : la virgule qu'on vient
            // d'y mettre n'a pas de sens.
            let propre = virgules.replace("=,", "=").replace(">,", ">");
            match semver::VersionReq::parse(&propre) {
                Ok(v) => Some(v),
                Err(e) => {
                    tracing::warn!(plage = a, erreur = %e, "exigence de Node illisible, ignorée");
                    None
                }
            }
        })
        .collect()
}

/// Cette version entre-t-elle dans la plage ? Une plage illisible accepte tout.
pub fn accepte(plage: &str, version: &semver::Version) -> bool {
    let alternatives = alternatives(plage);
    alternatives.is_empty() || alternatives.iter().any(|a| a.matches(version))
}

/// La plage, dite pour quelqu'un : « 22.22.2 ou plus, ou 24 ou plus ».
pub fn en_clair(plage: &str) -> String {
    let dites: Vec<String> = plage
        .split("||")
        .filter_map(|a| a.split_whitespace().find(|m| !m.starts_with('<')))
        .map(|m| {
            let v = m.trim_start_matches(['>', '=', '^', '~']);
            let v = v.trim_end_matches(".0.0");
            format!("{v} ou plus récent")
        })
        .collect();
    if dites.is_empty() {
        plage.to_string()
    } else {
        dites.join(", ou ")
    }
}

fn nom_du_programme() -> &'static str {
    if cfg!(windows) {
        "node.exe"
    } else {
        "node"
    }
}

/// Un Node posé par un dossier : `node.exe` à sa racine sous Windows, dans
/// `bin` ailleurs.
fn programme_dans(racine: &Path) -> PathBuf {
    if cfg!(windows) {
        racine.join("node.exe")
    } else {
        racine.join("bin").join("node")
    }
}

/// Les Node posés par Locaryn, le plus récent d'abord.
fn prives() -> Vec<PathBuf> {
    let Ok(entrees) = std::fs::read_dir(dossier_prive()) else {
        return Vec::new();
    };
    let mut trouves: Vec<(semver::Version, PathBuf)> = entrees
        .flatten()
        .filter_map(|e| {
            let nom = e.file_name().to_string_lossy().into_owned();
            let version = semver::Version::parse(nom.strip_prefix('v')?).ok()?;
            Some((version, programme_dans(&e.path())))
        })
        .filter(|(_, p)| p.is_file())
        .collect();
    trouves.sort_by(|a, b| b.0.cmp(&a.0));
    trouves.into_iter().map(|(_, p)| p).collect()
}

/// Les Node de la machine : le `PATH`, puis les emplacements habituels — un
/// Node installé après le lancement de l'application n'est pas dans son
/// `PATH`, et une application lancée par son icône n'hérite pas de celui du
/// terminal.
fn de_la_machine() -> Vec<PathBuf> {
    let mut dossiers: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).collect())
        .unwrap_or_default();
    let depuis = |variable: &str, suite: &str| {
        std::env::var_os(variable).map(|v| PathBuf::from(v).join(suite))
    };
    if cfg!(windows) {
        dossiers.extend(
            [
                depuis("ProgramFiles", "nodejs"),
                depuis("ProgramW6432", "nodejs"),
                depuis("LOCALAPPDATA", "Programs\\nodejs"),
                depuis("LOCALAPPDATA", "Volta\\bin"),
                depuis("NVM_SYMLINK", ""),
            ]
            .into_iter()
            .flatten(),
        );
    } else {
        dossiers.extend(["/usr/local/bin", "/opt/homebrew/bin", "/usr/bin"].map(PathBuf::from));
        dossiers.extend(depuis("HOME", ".volta/bin"));
        if let Some(Ok(versions)) = depuis("HOME", ".nvm/versions/node").map(std::fs::read_dir) {
            dossiers.extend(versions.flatten().map(|v| v.path().join("bin")));
        }
    }
    let mut vus = std::collections::HashSet::new();
    dossiers
        .into_iter()
        .map(|d| d.join(nom_du_programme()))
        .filter(|p| p.is_file() && vus.insert(p.clone()))
        .collect()
}

/// La version d'un programme `node`, gardée tant que le fichier ne change pas :
/// l'état d'une passerelle est relu toutes les quelques secondes.
fn version_de(programme: &Path) -> Option<semver::Version> {
    type Memoire = HashMap<PathBuf, (Option<std::time::SystemTime>, semver::Version)>;
    static LUES: LazyLock<Mutex<Memoire>> = LazyLock::new(Default::default);
    let modifie = std::fs::metadata(programme).and_then(|m| m.modified()).ok();
    if let Some((quand, version)) = LUES
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(programme)
    {
        if *quand == modifie {
            return Some(version.clone());
        }
    }
    let mut command = Command::new(programme);
    command.arg("--version").stdin(std::process::Stdio::null());
    crate::gateway::quiet(&mut command);
    let sortie = command.output().ok().filter(|s| s.status.success())?;
    let texte = String::from_utf8_lossy(&sortie.stdout);
    let version = semver::Version::parse(texte.trim().trim_start_matches('v')).ok()?;
    LUES.lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(programme.to_path_buf(), (modifie, version.clone()));
    Some(version)
}

/// Le Node à utiliser pour cette plage de versions. Celui de la machine
/// d'abord ; celui de Locaryn ensuite.
pub fn chercher(plage: &str) -> Trouve {
    let mut refuse = None;
    let machine = de_la_machine().into_iter().map(|p| (p, false));
    for (programme, prive) in machine.chain(prives().into_iter().map(|p| (p, true))) {
        let Some(version) = version_de(&programme) else {
            continue;
        };
        let convient = accepte(plage, &version);
        let node = Node {
            programme,
            version,
            prive,
        };
        if convient {
            return Trouve::Convient(node);
        }
        refuse.get_or_insert(node);
    }
    refuse.map_or(Trouve::Absent, Trouve::Refuse)
}

/// Le script d'npm livré avec ce Node : lancé par `node`, il évite `npm.cmd`,
/// que `cmd.exe` interprète mal quand le dossier porte des parenthèses ou une
/// esperluette.
pub fn script_npm(node: &Node) -> Option<PathBuf> {
    let dossier = node.programme.parent()?;
    let mut candidats = vec![dossier.join("node_modules/npm/bin/npm-cli.js")];
    if let Some(racine) = dossier.parent() {
        candidats.push(racine.join("lib/node_modules/npm/bin/npm-cli.js"));
        candidats.push(racine.join("share/nodejs/npm/bin/npm-cli.js"));
    }
    candidats.into_iter().find(|p| p.is_file())
}

/// Mettre ce Node en tête du `PATH` d'un processus : les scripts d'un paquet
/// appellent `node` par son nom.
pub fn en_tete_du_path(command: &mut Command, node: &Node) {
    let Some(dossier) = node.programme.parent() else {
        return;
    };
    let actuels = std::env::var_os("PATH").unwrap_or_default();
    let tous = std::iter::once(dossier.to_path_buf()).chain(std::env::split_paths(&actuels));
    match std::env::join_paths(tous) {
        Ok(path) => {
            command.env("PATH", path);
        }
        Err(e) => tracing::warn!(erreur = %e, "PATH de la passerelle non complété"),
    }
}

// ============================================================================
// En poser un
// ============================================================================

/// D'où vient Node. `NODEJS_ORG_MIRROR` est la variable que lisent déjà les
/// outils de Node derrière un réseau fermé.
fn miroir() -> String {
    std::env::var("NODEJS_ORG_MIRROR")
        .ok()
        .filter(|m| !m.trim().is_empty())
        .unwrap_or_else(|| "https://nodejs.org/dist".into())
        .trim_end_matches('/')
        .to_string()
}

/// Le nom de l'archive de cette machine, et comment l'index la désigne.
fn plateforme(os: &str, arch: &str) -> Option<(&'static str, &'static str)> {
    Some(match (os, arch) {
        ("windows", "x86_64") => ("win-x64-zip", "win-x64.zip"),
        ("windows", "aarch64") => ("win-arm64-zip", "win-arm64.zip"),
        ("linux", "x86_64") => ("linux-x64", "linux-x64.tar.gz"),
        ("linux", "aarch64") => ("linux-arm64", "linux-arm64.tar.gz"),
        ("macos", "x86_64") => ("osx-x64-tar", "darwin-x64.tar.gz"),
        ("macos", "aarch64") => ("osx-arm64-tar", "darwin-arm64.tar.gz"),
        _ => return None,
    })
}

/// La version à poser : la plus récente à support long de la première
/// alternative qui en a une.
fn choisir(index: &serde_json::Value, plage: &str, designation: &str) -> Option<semver::Version> {
    let publiees: Vec<semver::Version> = index
        .as_array()?
        .iter()
        .filter(|v| v.get("lts").is_some_and(|l| l.is_string()))
        .filter(|v| {
            v.get("files")
                .and_then(serde_json::Value::as_array)
                .is_some_and(|f| f.iter().any(|n| n == designation))
        })
        .filter_map(|v| {
            semver::Version::parse(v.get("version")?.as_str()?.trim_start_matches('v')).ok()
        })
        .collect();
    alternatives(plage)
        .iter()
        .find_map(|a| publiees.iter().filter(|v| a.matches(v)).max().cloned())
}

/// L'empreinte d'un fichier dans `SHASUMS256.txt`.
fn empreinte_attendue(sommes: &str, fichier: &str) -> Option<String> {
    sommes.lines().find_map(|l| {
        let (somme, nom) = l.split_once(char::is_whitespace)?;
        (nom.trim() == fichier).then(|| somme.to_ascii_lowercase())
    })
}

async fn lire(http: &reqwest::Client, url: &str) -> Result<reqwest::Response, Panne> {
    let reponse = http
        .get(url)
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|e| Panne::telechargement_de_node(&e.to_string()))?;
    Ok(reponse)
}

/// Télécharger une archive en vérifiant son empreinte au passage.
async fn telecharger(
    http: &reqwest::Client,
    url: &str,
    vers: &Path,
    attendue: &str,
    avancement: &(dyn Fn(u64, Option<u64>) + Send + Sync),
) -> Result<(), Panne> {
    let mut reponse = lire(http, url).await?;
    let total = reponse.content_length();
    let mut fichier = std::fs::File::create(vers).map_err(|e| Panne::ecriture(vers, &e))?;
    let mut calcul = sha2::Sha256::new();
    let mut recus = 0u64;
    loop {
        let morceau = reponse
            .chunk()
            .await
            .map_err(|e| Panne::telechargement_de_node(&e.to_string()))?;
        let Some(morceau) = morceau else { break };
        fichier
            .write_all(&morceau)
            .map_err(|e| Panne::ecriture(vers, &e))?;
        calcul.update(&morceau);
        recus += morceau.len() as u64;
        avancement(recus, total);
    }
    fichier.sync_all().map_err(|e| Panne::ecriture(vers, &e))?;
    let obtenue: String = calcul
        .finalize()
        .iter()
        .map(|o| format!("{o:02x}"))
        .collect();
    if obtenue != attendue {
        return Err(Panne::telechargement_de_node(&format!(
            "l'archive reçue n'a pas l'empreinte publiée ({obtenue} au lieu de {attendue})"
        )));
    }
    Ok(())
}

/// Extraire une archive dans `dossier`. Les chemins qui en sortiraient sont
/// refusés par les deux bibliothèques.
fn extraire(archive: &Path, dossier: &Path) -> std::io::Result<()> {
    let fichier = std::fs::File::open(archive)?;
    if archive.extension().is_some_and(|e| e == "zip") {
        zip::ZipArchive::new(fichier)
            .and_then(|mut z| z.extract(dossier))
            .map_err(std::io::Error::other)
    } else {
        tar::Archive::new(flate2::read::GzDecoder::new(fichier)).unpack(dossier)
    }
}

/// Poser l'archive dans sa place définitive, d'un seul renommage : une
/// extraction interrompue ne passe jamais pour un Node installé.
fn installer_l_archive(archive: &Path, racine: &Path, version: &str) -> std::io::Result<PathBuf> {
    let provisoire = racine.join(format!(".partiel-{version}"));
    let definitif = racine.join(format!("v{version}"));
    for d in [&provisoire, &definitif] {
        if d.exists() {
            std::fs::remove_dir_all(d)?;
        }
    }
    std::fs::create_dir_all(&provisoire)?;
    extraire(archive, &provisoire)?;
    let contenu = std::fs::read_dir(&provisoire)?
        .flatten()
        .map(|e| e.path())
        .find(|p| p.is_dir())
        .ok_or_else(|| std::io::Error::other("archive de Node vide"))?;
    std::fs::rename(contenu, &definitif)?;
    std::fs::remove_dir_all(&provisoire)?;
    std::fs::remove_file(archive)?;
    Ok(programme_dans(&definitif))
}

/// Poser le Node des passerelles.
pub async fn installer(
    http: &reqwest::Client,
    plage: &str,
    avancement: &(dyn Fn(u64, Option<u64>) + Send + Sync),
) -> Result<Node, Panne> {
    let (designation, suffixe) = plateforme(std::env::consts::OS, std::env::consts::ARCH)
        .ok_or_else(|| Panne::node_a_installer(plage))?;
    let miroir = miroir();
    let index: serde_json::Value = lire(http, &format!("{miroir}/index.json"))
        .await?
        .json()
        .await
        .map_err(|e| Panne::telechargement_de_node(&e.to_string()))?;
    let version =
        choisir(&index, plage, designation).ok_or_else(|| Panne::node_a_installer(plage))?;
    let fichier = format!("node-v{version}-{suffixe}");
    let sommes = lire(http, &format!("{miroir}/v{version}/SHASUMS256.txt"))
        .await?
        .text()
        .await
        .map_err(|e| Panne::telechargement_de_node(&e.to_string()))?;
    let attendue = empreinte_attendue(&sommes, &fichier).ok_or_else(|| {
        Panne::telechargement_de_node(&format!("aucune empreinte publiée pour {fichier}"))
    })?;

    let racine = dossier_prive();
    std::fs::create_dir_all(&racine).map_err(|e| Panne::ecriture(&racine, &e))?;
    let archive = racine.join(&fichier);
    let url = format!("{miroir}/v{version}/{fichier}");
    tracing::info!(%url, "Node posé pour les passerelles");
    telecharger(http, &url, &archive, &attendue, avancement).await?;

    let (pour_la_tache, texte) = (racine.clone(), version.to_string());
    let programme =
        tokio::task::spawn_blocking(move || installer_l_archive(&archive, &pour_la_tache, &texte))
            .await
            .map_err(|e| Panne::telechargement_de_node(&e.to_string()))?
            .map_err(|e| Panne::ecriture(&racine, &e))?;
    match version_de(&programme) {
        Some(version) => Ok(Node {
            programme,
            version,
            prive: true,
        }),
        None => Err(Panne::telechargement_de_node(&format!(
            "{} ne se lance pas",
            programme.display()
        ))),
    }
}

/// Le Node de cette passerelle, posé s'il manque.
pub async fn obtenir(
    http: &reqwest::Client,
    plage: &str,
    avancement: &(dyn Fn(u64, Option<u64>) + Send + Sync),
) -> Result<Node, Panne> {
    // Deux passerelles préparées ensemble ne posent pas Node deux fois.
    static VERROU: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _garde = VERROU.lock().await;
    let plage_ = plage.to_string();
    let trouve = tokio::task::spawn_blocking(move || chercher(&plage_))
        .await
        .map_err(|e| Panne::telechargement_de_node(&e.to_string()))?;
    match trouve {
        Trouve::Convient(node) => Ok(node),
        Trouve::Refuse(_) | Trouve::Absent => installer(http, plage, avancement).await,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn v(texte: &str) -> semver::Version {
        semver::Version::parse(texte).expect("version")
    }

    /// Une plage npm écarte les branches intermédiaires : Node 23 est « plus
    /// récent que 22 » et la passerelle n'en veut pas.
    #[test]
    fn une_plage_npm_se_lit() {
        let plage = ">=22.22.2 <23 || >=24.0.0 <27";
        for bonne in ["22.22.2", "22.30.0", "24.0.0", "26.3.1"] {
            assert!(accepte(plage, &v(bonne)), "{bonne}");
        }
        for mauvaise in ["18.20.0", "22.10.0", "23.11.0", "27.0.0"] {
            assert!(!accepte(plage, &v(mauvaise)), "{mauvaise}");
        }
        assert!(accepte(">= 20", &v("20.1.0")) && !accepte(">= 20", &v("18.0.0")));
        assert_eq!(
            en_clair(plage),
            "22.22.2 ou plus récent, ou 24 ou plus récent"
        );
    }

    /// La première alternative du manifeste est la préférée, dans sa version à
    /// support long la plus récente, pour la bonne plateforme.
    #[test]
    fn la_version_a_poser_se_choisit() {
        let index = serde_json::json!([
            {"version": "v26.1.0", "lts": "Autre", "files": ["win-x64-zip"]},
            {"version": "v24.9.0", "lts": "Krypton", "files": ["win-x64-zip"]},
            {"version": "v22.31.0", "lts": "Jod", "files": ["linux-x64"]},
            {"version": "v22.30.0", "lts": "Jod", "files": ["win-x64-zip"]},
            {"version": "v22.22.0", "lts": "Jod", "files": ["win-x64-zip"]},
            {"version": "v25.0.0", "lts": false, "files": ["win-x64-zip"]}
        ]);
        let plage = ">=22.22.2 <23 || >=24 <27";
        assert_eq!(choisir(&index, plage, "win-x64-zip"), Some(v("22.30.0")));
        assert_eq!(choisir(&index, ">=25 <26", "win-x64-zip"), None);
    }

    #[test]
    fn l_empreinte_d_un_fichier_se_lit() {
        let sommes = "AB12  node-v22.1.0-win-x64.zip\ncd34  node-v22.1.0-linux-x64.tar.gz\n";
        assert_eq!(
            empreinte_attendue(sommes, "node-v22.1.0-win-x64.zip").as_deref(),
            Some("ab12")
        );
        assert_eq!(empreinte_attendue(sommes, "autre.zip"), None);
    }
}
