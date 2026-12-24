//! Les commandes `/` et l'aide des touches : une seule table, que la palette,
//! l'aide et l'exécution lisent toutes.

use super::menu::Entree;
use super::style::{accent, doux, gras, simple};
use super::texte::{envelopper, largeur};
use ratatui::text::Line;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Commande {
    Aide,
    Nouveau,
    Reprendre,
    Modele,
    Permissions,
    Objectif,
    EnCours,
    Details,
    Reflexion,
    Contexte,
    Compresser,
    Etat,
    Effacer,
    Quitter,
}

struct Fiche {
    commande: Commande,
    nom: &'static str,
    /// Les autres noms acceptés, dont les noms anglais.
    alias: &'static str,
    detail: &'static str,
}

const fn fiche(
    commande: Commande,
    nom: &'static str,
    alias: &'static str,
    detail: &'static str,
) -> Fiche {
    Fiche {
        commande,
        nom,
        alias,
        detail,
    }
}

const TABLE: &[Fiche] = &[
    fiche(
        Commande::Aide,
        "aide",
        "help touches",
        "Les commandes et les touches",
    ),
    fiche(
        Commande::Nouveau,
        "nouveau",
        "new clear",
        "Commencer une nouvelle conversation",
    ),
    fiche(
        Commande::Reprendre,
        "reprendre",
        "resume sessions conversations historique",
        "Reprendre une conversation de ce projet",
    ),
    fiche(
        Commande::Modele,
        "modele",
        "model models modeles",
        "Changer de modèle, ou en installer un : /modele qwen3:8b",
    ),
    fiche(
        Commande::Permissions,
        "permissions",
        "trust confiance",
        "Ce que le modèle peut faire sans demander",
    ),
    fiche(
        Commande::Objectif,
        "objectif",
        "goal but",
        "Travailler jusqu'à ce que des conditions soient remplies",
    ),
    fiche(
        Commande::EnCours,
        "encours",
        "agents tasks taches",
        "Ce qui tourne : commandes, téléchargements, conversations",
    ),
    fiche(
        Commande::Details,
        "details",
        "",
        "La sortie complète des outils et la réflexion",
    ),
    fiche(
        Commande::Reflexion,
        "reflexion",
        "think raisonnement",
        "Montrer ou masquer la réflexion",
    ),
    fiche(
        Commande::Contexte,
        "contexte",
        "context",
        "Ce que la conversation occupe",
    ),
    fiche(
        Commande::Compresser,
        "compresser",
        "compact compress",
        "Résumer les échanges anciens",
    ),
    fiche(
        Commande::Etat,
        "etat",
        "status",
        "Service, modèle et dossier",
    ),
    fiche(
        Commande::Effacer,
        "effacer",
        "cls",
        "Vider l'écran, sans toucher à la conversation",
    ),
    fiche(Commande::Quitter, "quitter", "exit quit q", "Quitter"),
];

const TOUCHES: &[(&str, &str)] = &[
    (
        "Entrée",
        "envoyer ; pendant une réponse, le message attend son tour",
    ),
    (
        "Alt+Entrée",
        "passer à la ligne ; aussi \\ puis Entrée, ou Ctrl+J",
    ),
    ("Échap", "arrêter la réponse, fermer une liste"),
    ("Ctrl+C", "arrêter, vider la saisie, puis quitter"),
    (
        "Haut, Bas",
        "se déplacer dans le texte, puis dans les messages d'avant",
    ),
    ("@", "citer un fichier du dossier"),
    ("Tab", "compléter le choix de la liste"),
    ("Maj+Tab", "changer de permission"),
    ("Ctrl+O", "la sortie complète des outils et la réflexion"),
    ("Ctrl+T", "ce qui tourne en ce moment"),
    ("Ctrl+L", "redessiner l'écran"),
];

/// Les entrées de la palette `/`.
pub fn entrees() -> Vec<Entree> {
    TABLE
        .iter()
        .map(|f| {
            let nom = format!("/{}", f.nom);
            let mut e = Entree::nouvelle(&nom, &nom, f.detail);
            e.mots = f.alias.to_string();
            e
        })
        .collect()
}

/// La commande et ce qui la suit. `None` : ce n'est pas une commande, un
/// chemin comme `/etc/hosts` se lit comme un message.
pub fn lire(saisie: &str) -> Option<Result<(Commande, &str), String>> {
    let corps = saisie.strip_prefix('/')?;
    let (mot, reste) = corps.split_once(char::is_whitespace).unwrap_or((corps, ""));
    if mot.contains(['/', '.', '\\']) {
        return None;
    }
    let mot = super::texte::plat(mot);
    let trouvee = TABLE
        .iter()
        .find(|f| f.nom == mot || f.alias.split(' ').any(|a| !a.is_empty() && a == mot));
    Some(match trouvee {
        Some(f) => Ok((f.commande, reste.trim())),
        None => Err(format!(
            "Commande inconnue : /{mot}. Tapez / pour les voir toutes."
        )),
    })
}

/// L'aide entière, pour la vue plein écran.
pub fn aide(colonnes: usize) -> Vec<Line<'static>> {
    let mut lignes = vec![Line::from(vec![simple("  "), gras("Commandes")])];
    let noms: Vec<String> = TABLE.iter().map(|f| format!("/{}", f.nom)).collect();
    let large = noms.iter().map(|n| largeur(n)).max().unwrap_or(0) + 2;
    for (nom, f) in noms.iter().zip(TABLE) {
        lignes.extend(rang(nom, f.detail, large, colonnes));
    }
    lignes.push(Line::default());
    lignes.push(Line::from(vec![simple("  "), gras("Touches")]));
    for (touche, detail) in TOUCHES {
        lignes.extend(rang(touche, detail, large, colonnes));
    }
    lignes
}

fn rang(nom: &str, detail: &str, large: usize, colonnes: usize) -> Vec<Line<'static>> {
    let blanc = " ".repeat(large.saturating_sub(largeur(nom)));
    let tete = vec![simple("  "), accent(nom), simple(blanc)];
    let suite = [simple(" ".repeat(large + 2))];
    envelopper(&[doux(detail)], colonnes, tete, &suite)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn les_noms_anglais_et_les_accents_menent_a_la_meme_commande() {
        for t in ["/modele qwen", "/modèle qwen", "/model qwen"] {
            assert_eq!(lire(t), Some(Ok((Commande::Modele, "qwen"))));
        }
        assert_eq!(lire("/exit"), Some(Ok((Commande::Quitter, ""))));
    }

    #[test]
    fn un_chemin_ou_un_texte_n_est_pas_une_commande() {
        assert_eq!(lire("/etc/hosts dit quoi ?"), None);
        assert_eq!(lire("bonjour"), None);
        assert!(matches!(lire("/zzz"), Some(Err(_))));
    }

    #[test]
    fn aucun_nom_n_est_pris_deux_fois() {
        let mut noms: Vec<&str> = TABLE
            .iter()
            .flat_map(|f| f.alias.split(' ').chain([f.nom]))
            .filter(|n| !n.is_empty())
            .collect();
        let total = noms.len();
        noms.sort_unstable();
        noms.dedup();
        assert_eq!(noms.len(), total);
    }

    #[test]
    fn l_aide_tient_a_quatre_vingts_colonnes() {
        assert!(aide(79).iter().all(|l| l.width() <= 79));
        assert!(aide(79).len() < 40);
    }
}
