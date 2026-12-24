//! L'inventaire et l'effacement sur un vrai profil d'essai. Un programme à
//! part : ces essais posent des variables d'environnement, que les autres
//! essais du paquet liraient.

use locaryn_config::donnees::{effacer, inventaire, taille, Categorie};
use std::path::Path;
use std::time::{Duration, Instant};

fn ecrire(chemin: &Path, octets: usize) {
    std::fs::create_dir_all(chemin.parent().unwrap()).unwrap();
    std::fs::write(chemin, vec![0u8; octets]).unwrap();
}

/// Stockage déplacé : les données privées des morphs partent avec les
/// réglages, la liste AirLLM avec les modèles. Un seul essai, car les
/// variables valent pour tout le programme.
#[test]
fn un_stockage_deplace_part_en_entier() {
    let d = std::env::temp_dir().join(format!("locaryn-inventaire-{}", std::process::id()));
    let (profil, stockage) = (d.join("profil"), d.join("stockage"));
    std::env::set_var("LOCARYN_HOME", &profil);
    std::env::set_var("LOCARYN_STORAGE_ROOT", &stockage);
    std::env::remove_var("LOCARYN_MODELS_DIR");
    std::env::remove_var("LOCARYN_PYTHON_VENV");
    ecrire(&profil.join("config.toml"), 3);
    ecrire(&profil.join("data/extensions/morph-ssh/hotes.json"), 5);
    ecrire(&profil.join("data/airllm/installed.json"), 1);
    ecrire(&stockage.join("extensions/morph-ssh/hotes.json"), 7);
    ecrire(&stockage.join("airllm/installed.json"), 2);
    ecrire(&stockage.join("a-la-personne.txt"), 1);

    let elements = inventaire();
    assert!(elements.iter().all(|e| e.chemin.starts_with(&d)));
    let fin = Instant::now() + Duration::from_secs(20);
    assert_eq!(taille(Categorie::Reglages, &elements, fin), (15, true));
    assert_eq!(taille(Categorie::Modeles, &elements, fin), (3, true));

    // Stockage par défaut : le même dossier est dans le profil, compté une fois.
    std::env::remove_var("LOCARYN_STORAGE_ROOT");
    assert_eq!(taille(Categorie::Reglages, &inventaire(), fin), (8, true));

    std::env::set_var("LOCARYN_STORAGE_ROOT", &stockage);
    let bilan = effacer(&Categorie::TOUTES, Duration::ZERO);
    assert!(bilan.echecs.is_empty(), "{:?}", bilan.echecs);
    assert!(!stockage.join("extensions").exists() && !stockage.join("airllm").exists());
    assert!(!profil.exists());
    assert!(stockage.join("a-la-personne.txt").is_file());
    std::fs::remove_dir_all(&d).unwrap();
}
