//! Tout ce que Locaryn pose sur le disque, par catégorie, et comment l'effacer.
//!
//! La désinstallation ne retirait que le programme et le cache d'affichage :
//! les réglages, les conversations, les modèles (des dizaines de Go) et les
//! moteurs restaient, sans que personne ne le dise. L'installeur Windows et
//! l'écran Stockage proposent donc le même choix, catégorie par catégorie, et
//! passent tous les deux par ce module.
//!
//! Deux précautions gouvernent l'effacement :
//! - seuls des sous-dossiers que Locaryn crée lui-même sont effacés, jamais la
//!   racine de stockage : la personne a pu désigner un dossier qui contient
//!   aussi autre chose ;
//! - une catégorie gardée le reste même quand elle vit à l'intérieur d'une
//!   catégorie effacée (`~/.locaryn/data/models` est dans `~/.locaryn`).

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

/// Ce qu'on peut garder ou effacer séparément.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Categorie {
    /// Réglages, conversations, comptes, clés et morphs installés.
    Reglages,
    /// Poids de modèles téléchargés, et leurs caches.
    Modeles,
    /// Moteurs, passerelles, environnement Python, fichiers temporaires :
    /// tout ce que l'application sait retélécharger.
    Moteurs,
    /// Images et voix produites, pièces jointes des conversations.
    Creations,
}

impl Categorie {
    pub const TOUTES: [Self; 4] = [
        Self::Reglages,
        Self::Modeles,
        Self::Moteurs,
        Self::Creations,
    ];

    /// Le nom stable, pour la ligne de commande et l'interface.
    pub fn cle(self) -> &'static str {
        match self {
            Self::Reglages => "reglages",
            Self::Modeles => "modeles",
            Self::Moteurs => "moteurs",
            Self::Creations => "creations",
        }
    }

    pub fn depuis_cle(cle: &str) -> Option<Self> {
        Self::TOUTES.into_iter().find(|c| c.cle() == cle.trim())
    }
}

/// Un dossier de Locaryn présent sur le disque.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Element {
    pub categorie: Categorie,
    pub chemin: PathBuf,
}

/// Ce qu'un effacement a donné.
#[derive(Debug, Default)]
pub struct Bilan {
    pub effaces: Vec<PathBuf>,
    /// Ce qui a résisté (fichier ouvert, droits), avec la raison.
    pub echecs: Vec<String>,
}

/// Les dossiers de données que Locaryn crée, présents ou non.
fn emplacements() -> Vec<Element> {
    let racine = crate::storage_root();
    let lourdes = crate::heavy_data_root();
    let mut liste = Vec::new();
    let mut ajouter = |categorie, chemin: PathBuf| liste.push(Element { categorie, chemin });

    ajouter(Categorie::Reglages, crate::global_dir());
    for ancien in anciens_reglages() {
        ajouter(Categorie::Reglages, ancien);
    }
    // Les données privées des morphs suivent le stockage choisi.
    ajouter(Categorie::Reglages, racine.join("extensions"));
    // Désigné par une variable d'environnement : ce dossier appartient à la
    // personne, qui l'a rempli elle-même. On ne l'efface pas.
    if std::env::var_os("LOCARYN_MODELS_DIR").is_none_or(|v| v.is_empty()) {
        ajouter(Categorie::Modeles, crate::models_dir());
    }
    ajouter(Categorie::Modeles, crate::hf_cache_dir());
    ajouter(Categorie::Modeles, crate::shap_e_cache_dir());
    // La liste des modèles AirLLM ; leurs poids sont dans `hf_cache`.
    ajouter(Categorie::Modeles, racine.join("airllm"));

    ajouter(Categorie::Moteurs, crate::bin_dir());
    ajouter(Categorie::Moteurs, crate::gateways_dir());
    ajouter(Categorie::Moteurs, crate::temp_dir());
    ajouter(Categorie::Moteurs, lourdes.join("python-tools"));
    if std::env::var_os("LOCARYN_PYTHON_VENV").is_none_or(|v| v.is_empty()) {
        ajouter(Categorie::Moteurs, crate::python_env_dir());
    }

    ajouter(Categorie::Creations, racine.join("free_chats"));
    ajouter(Categorie::Creations, crate::generated_images_dir());
    ajouter(Categorie::Creations, crate::generated_audio_dir());
    liste.extend(restes_internes());
    liste
}

/// Avant qu'une autre racine soit choisie, tout vivait ici ; « changer sans
/// déplacer » y a laissé les fichiers. Rangés à leur place, ils ne partent
/// pas avec les réglages.
fn restes_internes() -> impl Iterator<Item = Element> {
    let interne = crate::default_data_dir();
    [
        (Categorie::Modeles, "models"),
        (Categorie::Modeles, "hf_cache"),
        (Categorie::Modeles, "airllm"),
        (Categorie::Moteurs, "bin"),
        (Categorie::Creations, "free_chats"),
        (Categorie::Creations, "generated_images"),
        (Categorie::Creations, "generated_audio"),
    ]
    .into_iter()
    .map(move |(categorie, nom)| Element {
        categorie,
        chemin: interne.join(nom),
    })
}

/// Les autres dossiers de réglages : celui d'avant le changement de nom, et
/// celui que partagent les morphs. Laisser `~/.lochor` ferait réapparaître les
/// vieilles données à la prochaine installation.
fn anciens_reglages() -> Vec<PathBuf> {
    if crate::profil_d_essai().is_some() {
        return Vec::new();
    }
    let mut liste = Vec::new();
    if let Some(maison) = dirs::home_dir() {
        liste.push(maison.join(".locaryn"));
        liste.push(maison.join(".lochor"));
    }
    if let Some(partage) = dirs::config_dir() {
        liste.push(partage.join("locaryn"));
    }
    liste
}

/// Les dossiers de Locaryn présents sur cette machine, sans doublon : ni deux
/// fois le même, ni un dossier déjà compris dans un autre de sa catégorie, que
/// [`taille`] compterait deux fois.
pub fn inventaire() -> Vec<Element> {
    let mut vus: Vec<Element> = Vec::new();
    for e in emplacements() {
        let deja = vus.iter().any(|v| {
            v.chemin == e.chemin || (v.categorie == e.categorie && e.chemin.starts_with(&v.chemin))
        });
        if !deja && e.chemin.is_dir() && effacable(&e.chemin) {
            vus.push(e);
        }
    }
    vus
}

/// Garde-fou : ni la racine d'un disque, ni le dossier personnel, ni un
/// dossier qui le contient, ni un lien vers ailleurs.
fn effacable(chemin: &Path) -> bool {
    if !chemin.is_absolute() || chemin.parent().is_none_or(|p| p.as_os_str().is_empty()) {
        return false;
    }
    if std::fs::symlink_metadata(chemin).is_ok_and(|m| m.file_type().is_symlink()) {
        return false;
    }
    !dirs::home_dir().is_some_and(|maison| maison.starts_with(chemin))
}

/// La taille d'une catégorie, en s'arrêtant à l'échéance. Le second membre
/// dit si le compte est complet.
pub fn taille(categorie: Categorie, elements: &[Element], echeance: Instant) -> (u64, bool) {
    let ailleurs: Vec<&Path> = elements
        .iter()
        .filter(|e| e.categorie != categorie)
        .map(|e| e.chemin.as_path())
        .collect();
    let mut total = 0;
    let mut complet = true;
    let mut pile: Vec<PathBuf> = elements
        .iter()
        .filter(|e| e.categorie == categorie)
        .map(|e| e.chemin.clone())
        .collect();
    while let Some(dossier) = pile.pop() {
        if Instant::now() >= echeance {
            return (total, false);
        }
        let Ok(entrees) = std::fs::read_dir(&dossier) else {
            complet = false;
            continue;
        };
        for entree in entrees.flatten() {
            let chemin = entree.path();
            match entree.metadata() {
                Ok(m) if m.is_dir() && !ailleurs.contains(&chemin.as_path()) => pile.push(chemin),
                Ok(m) if m.is_file() => total += m.len(),
                Ok(_) => {}
                Err(_) => complet = false,
            }
        }
    }
    (total, complet)
}

/// Effacer les catégories demandées, et elles seules.
///
/// Un fichier encore tenu par un processus qui se ferme est réessayé pendant
/// `patience`. Le reste est effacé quand même : un seul fichier verrouillé ne
/// doit pas laisser quarante gigaoctets derrière lui.
pub fn effacer(categories: &[Categorie], patience: Duration) -> Bilan {
    let elements = inventaire();
    let mut garder: Vec<PathBuf> = elements
        .iter()
        .filter(|e| !categories.contains(&e.categorie))
        .map(|e| e.chemin.clone())
        .collect();
    // Tant que des données restent sur un dossier choisi, le pointeur qui le
    // nomme reste aussi : sans lui, la prochaine installation ne les
    // retrouverait pas.
    let reste_ailleurs = elements
        .iter()
        .any(|e| !categories.contains(&e.categorie) && e.categorie != Categorie::Reglages);
    if reste_ailleurs && crate::configured_storage_root().is_some() {
        garder.push(crate::storage_pointer_path());
    }

    let fin = Instant::now() + patience;
    let mut bilan = Bilan::default();
    for element in elements
        .iter()
        .filter(|e| categories.contains(&e.categorie))
    {
        // Déjà parti avec son dossier parent.
        if !element.chemin.exists() {
            continue;
        }
        match effacer_un(&element.chemin, &garder, fin) {
            Ok(()) => bilan.effaces.push(element.chemin.clone()),
            Err(e) => bilan
                .echecs
                .push(format!("{} : {e}", element.chemin.display())),
        }
    }
    bilan
}

fn effacer_un(chemin: &Path, garder: &[PathBuf], fin: Instant) -> std::io::Result<()> {
    loop {
        match supprimer_sauf(chemin, garder) {
            Ok(()) => return Ok(()),
            Err(e) if Instant::now() >= fin => return Err(e),
            Err(_) => std::thread::sleep(Duration::from_millis(300)),
        }
    }
}

/// Supprimer `chemin` et son contenu, sauf ce qui est à garder. Va au bout
/// malgré les échecs, et rend le premier.
fn supprimer_sauf(chemin: &Path, garder: &[PathBuf]) -> std::io::Result<()> {
    if garder.iter().any(|g| g == chemin) {
        return Ok(());
    }
    let meta = match std::fs::symlink_metadata(chemin) {
        Ok(m) => m,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(e),
    };
    if !meta.is_dir() {
        return supprimer_entree(chemin, &meta);
    }
    let contient_a_garder = garder.iter().any(|g| g.starts_with(chemin));
    let mut premier_echec = None;
    for entree in std::fs::read_dir(chemin)? {
        let resultat = entree.and_then(|e| supprimer_sauf(&e.path(), garder));
        if let Err(e) = resultat {
            premier_echec.get_or_insert(e);
        }
    }
    match premier_echec {
        Some(e) => Err(e),
        None if contient_a_garder => Ok(()),
        None => std::fs::remove_dir(chemin),
    }
}

/// Un fichier ou un lien. Le lien est retiré, jamais ce qu'il désigne ; un
/// fichier en lecture seule (objets git, cache npm) est rendu effaçable.
fn supprimer_entree(chemin: &Path, meta: &std::fs::Metadata) -> std::io::Result<()> {
    if meta.file_type().is_symlink() {
        // Sous Windows, un lien vers un dossier se retire comme un dossier.
        return std::fs::remove_file(chemin).or_else(|_| std::fs::remove_dir(chemin));
    }
    #[cfg(windows)]
    {
        let mut droits = meta.permissions();
        if droits.readonly() {
            #[allow(clippy::permissions_set_readonly_false)]
            droits.set_readonly(false);
            std::fs::set_permissions(chemin, droits)?;
        }
    }
    std::fs::remove_file(chemin)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dossier(nom: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("locaryn-donnees-{nom}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn ecrire(chemin: &Path, octets: usize) {
        std::fs::create_dir_all(chemin.parent().unwrap()).unwrap();
        std::fs::write(chemin, vec![0u8; octets]).unwrap();
    }

    /// Les modèles vivent par défaut DANS le dossier des réglages : effacer
    /// les réglages en gardant les modèles ne doit pas les emporter.
    #[test]
    fn une_categorie_gardee_survit_dans_un_dossier_efface() {
        let d = dossier("sauf");
        ecrire(&d.join("config.toml"), 3);
        ecrire(&d.join("data/locaryn.db"), 5);
        ecrire(&d.join("data/models/a.gguf"), 7);
        supprimer_sauf(&d, &[d.join("data").join("models")]).unwrap();
        assert!(d.join("data/models/a.gguf").is_file());
        assert!(!d.join("config.toml").exists());
        assert!(!d.join("data/locaryn.db").exists());
        supprimer_sauf(&d, &[]).unwrap();
        assert!(!d.exists());
    }

    #[test]
    fn un_fichier_en_lecture_seule_s_efface() {
        let d = dossier("lecture-seule");
        let f = d.join("objet");
        ecrire(&f, 1);
        let mut droits = std::fs::metadata(&f).unwrap().permissions();
        droits.set_readonly(true);
        std::fs::set_permissions(&f, droits).unwrap();
        supprimer_sauf(&d, &[]).unwrap();
        assert!(!d.exists());
    }

    #[test]
    fn la_taille_ne_compte_pas_les_autres_categories() {
        let d = dossier("taille");
        ecrire(&d.join("config.toml"), 3);
        ecrire(&d.join("data/models/a.gguf"), 7);
        let elements = [
            Element {
                categorie: Categorie::Reglages,
                chemin: d.clone(),
            },
            Element {
                categorie: Categorie::Modeles,
                chemin: d.join("data").join("models"),
            },
        ];
        let fin = Instant::now() + Duration::from_secs(20);
        assert_eq!(taille(Categorie::Reglages, &elements, fin), (3, true));
        assert_eq!(taille(Categorie::Modeles, &elements, fin), (7, true));
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn ni_la_racine_ni_le_dossier_personnel_ne_s_effacent() {
        let maison = dirs::home_dir().unwrap();
        assert!(!effacable(&maison));
        assert!(!effacable(maison.parent().unwrap()));
        assert!(!effacable(Path::new("relatif")));
        assert!(effacable(&maison.join(".locaryn")));
        #[cfg(windows)]
        assert!(!effacable(Path::new(r"D:\")));
    }

    #[test]
    fn les_cles_font_l_aller_retour() {
        for c in Categorie::TOUTES {
            assert_eq!(Categorie::depuis_cle(c.cle()), Some(c));
        }
        assert_eq!(Categorie::depuis_cle("tout"), None);
    }
}
