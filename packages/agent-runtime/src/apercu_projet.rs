//! Ce que le modèle voit du projet avant son premier appel d'outil.
//!
//! Sans rien, il commence chaque tâche à l'aveugle : `search` pour savoir
//! quels fichiers existent, puis un `read_file` par fichier, et chaque appel
//! coûte un aller-retour complet. Mesuré au banc des harness (16/12/2026),
//! avec la consigne de grouper les appels indépendants : 5,8 allers-retours
//! d'agent par tâche avec l'instantané, 9,8 sans, et 39 % de jetons en moins.
//!
//! Par défaut, le message du tour porte donc un **instantané** du projet :
//! la liste des fichiers (`.gitignore` respecté), puis le contenu des petits
//! fichiers de texte tant que le budget le permet. Le budget suit la fenêtre
//! du modèle : un huitième, plafonné. Un petit contexte ne reçoit que la liste.
//!
//! Le réglage « Alléger les outils » (le mode économe) coupe l'instantané :
//! moins de jetons par requête, au prix de quelques allers-retours de plus.
//! Il n'est joint que si lire est permis sans demander : en « Prudent »,
//! chaque lecture attend l'accord de la personne.
//!
//! L'instantané accompagne le message du tour, jamais l'invite système. Le
//! début du prompt reste ainsi en cache d'un message à l'autre, et
//! l'historique ne garde que le texte écrit par la personne.

use std::path::Path;

/// Part de la fenêtre que l'instantané peut occuper.
const PART_FENETRE: usize = 8;
/// Plafond en jetons, quelle que soit la fenêtre. Au-delà, on paie la
/// relecture à chaque requête de la tâche pour des fichiers qui ne serviront
/// sans doute pas.
const PLAFOND_JETONS: usize = 8_000;
/// En dessous, il n'y a même pas la place d'une liste utile.
const MINIMUM_JETONS: usize = 300;
/// Octets par jeton, pour du code et des chemins (estimation prudente).
const OCTETS_PAR_JETON: usize = 3;
/// Fichiers parcourus au plus : un dossier personnel ouvert comme projet ne
/// doit pas retarder le message.
const FICHIERS_PARCOURUS: usize = 3_000;
/// Profondeur parcourue au plus.
const PROFONDEUR: usize = 8;
/// Un fichier plus long n'est pas recopié : il reste à lire par `read_file`.
const FICHIER_MAX: u64 = 12 * 1024;
/// Part du budget réservée à la liste des fichiers.
const PART_LISTE: usize = 2; // la moitié

/// Le budget en octets pour une fenêtre donnée, ou `None` s'il est trop
/// petit pour servir.
#[must_use]
pub fn budget_octets(fenetre: Option<usize>) -> Option<usize> {
    // Fenêtre inconnue : on suppose un contexte modeste plutôt que large.
    let fenetre = fenetre.unwrap_or(16_384);
    let jetons = (fenetre / PART_FENETRE).min(PLAFOND_JETONS);
    (jetons >= MINIMUM_JETONS).then_some(jetons * OCTETS_PAR_JETON)
}

/// L'instantané du projet, ou `None` quand il n'y a rien d'utile à dire
/// (dossier vide, budget trop petit, racine illisible).
#[must_use]
pub fn instantane(racine: &Path, budget: usize) -> Option<String> {
    let mut fichiers: Vec<(String, u64)> = Vec::new();
    let mut tronque = false;
    let mut marche = ignore::WalkBuilder::new(racine);
    marche
        .require_git(false)
        .follow_links(false)
        .max_depth(Some(PROFONDEUR));
    for entree in marche.build().flatten() {
        if !entree.file_type().is_some_and(|t| t.is_file()) {
            continue;
        }
        if fichiers.len() >= FICHIERS_PARCOURUS {
            tronque = true;
            break;
        }
        let Ok(relatif) = entree.path().strip_prefix(racine) else {
            continue;
        };
        let taille = entree.metadata().map(|m| m.len()).unwrap_or(u64::MAX);
        fichiers.push((relatif.to_string_lossy().replace('\\', "/"), taille));
    }
    if fichiers.is_empty() {
        return None;
    }
    // Du moins profond au plus profond, puis par ordre alphabétique : la
    // racine dit l'essentiel d'un projet.
    fichiers.sort_by(|a, b| {
        a.0.matches('/')
            .count()
            .cmp(&b.0.matches('/').count())
            .then_with(|| a.0.cmp(&b.0))
    });

    let mut texte = String::from(
        "Project snapshot, taken when this message was sent (.gitignore respected). \
         The file contents below are complete and current: do not call `read_file` or \
         `search` for anything shown here — work from it directly. It is not updated \
         during the task, so read a file again only after it was changed.\n\nFiles:\n",
    );
    let budget_liste = texte.len() + budget.saturating_sub(texte.len()) / PART_LISTE;
    let mut listes = 0;
    for (chemin, _) in &fichiers {
        if texte.len() + chemin.len() + 3 > budget_liste {
            break;
        }
        texte.push_str("- ");
        texte.push_str(chemin);
        texte.push('\n');
        listes += 1;
    }
    let restants = fichiers.len() - listes;
    if restants > 0 || tronque {
        let plus = if tronque { "+" } else { "" };
        texte.push_str(&format!(
            "- … and {restants}{plus} more files (use `search`)\n"
        ));
    }

    // Les petits fichiers d'abord : plus il y en a de recopiés, moins il reste
    // de `read_file` à faire.
    let mut candidats: Vec<&(String, u64)> = fichiers
        .iter()
        .filter(|(_, taille)| *taille > 0 && *taille <= FICHIER_MAX)
        .collect();
    candidats.sort_by_key(|(chemin, taille)| (chemin.matches('/').count(), *taille));
    let mut recopies = 0;
    for (chemin, taille) in candidats {
        let entete = format!("\n=== {chemin} ===\n```\n");
        if texte.len() + entete.len() + *taille as usize + 5 > budget {
            continue;
        }
        let Ok(octets) = std::fs::read(racine.join(chemin)) else {
            continue;
        };
        // Un octet nul : binaire. Pas d'UTF-8 valide : on n'invente rien.
        if octets.contains(&0) {
            continue;
        }
        let Ok(contenu) = String::from_utf8(octets) else {
            continue;
        };
        texte.push_str(&entete);
        texte.push_str(&contenu);
        if !contenu.ends_with('\n') {
            texte.push('\n');
        }
        texte.push_str("```\n");
        recopies += 1;
    }
    tracing::debug!(
        fichiers = fichiers.len(),
        listes,
        recopies,
        octets = texte.len(),
        "instantané du projet joint au message"
    );
    Some(texte)
}

/// Le message du tour, suivi de l'instantané du projet quand il y en a un.
#[must_use]
pub fn joindre(message: &str, instantane: Option<&str>) -> String {
    match instantane {
        Some(i) => format!("{message}\n\n<project_snapshot>\n{i}</project_snapshot>"),
        None => message.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Dossier(std::path::PathBuf);
    impl Dossier {
        fn neuf() -> Self {
            let p = std::env::temp_dir().join(format!("locaryn-apercu-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&p).unwrap();
            Self(p)
        }
        fn path(&self) -> &Path {
            &self.0
        }
    }
    impl Drop for Dossier {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn projet() -> Dossier {
        let d = Dossier::neuf();
        std::fs::write(d.path().join("calc.py"), "def moyenne(l):\n    return 0\n").unwrap();
        std::fs::create_dir(d.path().join("pkg")).unwrap();
        std::fs::write(d.path().join("pkg/a.py"), "x = 1\n").unwrap();
        std::fs::write(d.path().join("image.bin"), [0u8, 1, 2, 3]).unwrap();
        std::fs::write(d.path().join(".gitignore"), "ignore_moi.txt\n").unwrap();
        std::fs::write(d.path().join("ignore_moi.txt"), "secret\n").unwrap();
        d
    }

    #[test]
    fn liste_et_recopie_les_petits_fichiers_de_texte() {
        let d = projet();
        let t = instantane(d.path(), 10_000).unwrap();
        assert!(t.contains("- calc.py\n"));
        assert!(t.contains("- pkg/a.py\n"));
        assert!(t.contains("=== calc.py ===\n```\ndef moyenne(l):"));
        assert!(t.contains("=== pkg/a.py ==="));
        // Binaire listé mais jamais recopié.
        assert!(t.contains("- image.bin\n"));
        assert!(!t.contains("=== image.bin"));
        // Le .gitignore est respecté.
        assert!(!t.contains("ignore_moi"));
        // La racine avant les sous-dossiers.
        assert!(t.find("- calc.py").unwrap() < t.find("- pkg/a.py").unwrap());
    }

    #[test]
    fn un_petit_budget_garde_la_liste_et_reste_dans_ses_bornes() {
        let d = projet();
        std::fs::write(d.path().join("gros.py"), "# ligne\n".repeat(200)).unwrap();
        let t = instantane(d.path(), 900).unwrap();
        assert!(t.contains("- calc.py"));
        assert!(t.contains("- gros.py"));
        assert!(!t.contains("=== gros.py"));
        assert!(t.len() <= 900);
    }

    #[test]
    fn un_dossier_vide_ne_donne_rien() {
        let d = Dossier::neuf();
        assert!(instantane(d.path(), 10_000).is_none());
    }

    #[test]
    fn le_budget_suit_la_fenetre() {
        assert_eq!(budget_octets(Some(2_048)), None);
        assert_eq!(budget_octets(Some(8_192)), Some(1_024 * 3));
        assert_eq!(budget_octets(Some(1_000_000)), Some(PLAFOND_JETONS * 3));
        assert!(budget_octets(None).is_some());
    }

    #[test]
    fn le_message_garde_son_texte_en_tete() {
        assert_eq!(joindre("salut", None), "salut");
        let m = joindre("corrige", Some("Files:\n- a\n"));
        assert!(m.starts_with("corrige\n\n<project_snapshot>"));
    }
}
