//! Ce qui a empêché une passerelle de s'installer ou de démarrer, dit pour la
//! personne qui l'a devant elle.
//!
//! npm et Node parlent en codes (`ENOTFOUND`, `ERR_DLOPEN_FAILED`) noyés dans
//! une trace. Ce texte était montré tel quel, ou n'atteignait que le journal
//! quand la préparation se faisait en arrière-plan. Une panne garde donc une
//! phrase qui dit quoi faire, et le texte technique à part, pour le
//! diagnostic. La dernière de chaque passerelle est retenue : l'écran la
//! retrouve, quel que soit ce qui l'a provoquée.

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, MutexGuard, OnceLock};

/// La famille d'une panne : ce qui décide du geste proposé.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Genre {
    /// Node manque et n'a pas pu être posé.
    Node,
    /// Le réseau, le pare-feu ou le proxy.
    Reseau,
    /// Plus de place, dossier interdit, fichier tenu par un autre programme.
    Disque,
    /// Un autre programme occupe le port de la passerelle.
    Port,
    /// Les fichiers de la passerelle sont incomplets ou faits pour un autre
    /// Node : les reposer suffit.
    Incomplete,
    Autre,
}

/// Une panne : quoi faire, et ce qu'a dit le programme.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Panne {
    pub genre: Genre,
    pub message: String,
    pub technique: String,
}

impl Panne {
    pub fn nouvelle(genre: Genre, message: impl Into<String>, technique: &str) -> Self {
        Self {
            genre,
            message: message.into(),
            technique: technique.trim().to_string(),
        }
    }

    pub fn telechargement_de_node(technique: &str) -> Self {
        Self::nouvelle(
            Genre::Reseau,
            "Locaryn n'a pas pu télécharger Node.js depuis nodejs.org. Vérifiez la connexion, le \
             pare-feu ou le proxy, puis réessayez — ou installez Node.js vous-même : Locaryn le \
             trouvera sans redémarrer.",
            technique,
        )
    }

    pub fn node_a_installer(plage: &str) -> Self {
        Self::nouvelle(
            Genre::Node,
            format!(
                "Il faut Node.js {}. Locaryn ne sait pas le poser sur cette machine : \
                 installez-le depuis nodejs.org, puis réessayez.",
                crate::node::en_clair(plage)
            ),
            "",
        )
    }

    pub fn ecriture(chemin: &Path, erreur: &std::io::Error) -> Self {
        let technique = format!("{} : {erreur}", chemin.display());
        expliquer(&technique).unwrap_or_else(|| {
            Self::nouvelle(
                Genre::Disque,
                format!("Locaryn n'a pas pu écrire dans {}.", chemin.display()),
                &technique,
            )
        })
    }

    /// Le message, suivi de ce qu'a dit le programme : pour les appelants qui
    /// n'ont qu'un texte.
    pub fn en_texte(&self) -> String {
        if self.technique.is_empty() {
            self.message.clone()
        } else {
            format!("{}\n{}", self.message, self.technique)
        }
    }
}

/// Ce que chaque code veut dire. L'ordre compte : le premier trouvé gagne.
const CODES: [(&[&str], Genre, &str); 6] = [
    (
        &["ENOSPC", "no space left", "os error 112"],
        Genre::Disque,
        "Il n'y a plus de place sur le disque des données de Locaryn. Libérez de l'espace, ou \
         déplacez les données dans Réglages → Stockage, puis réessayez.",
    ),
    (
        &[
            "SELF_SIGNED_CERT",
            "UNABLE_TO_GET_ISSUER_CERT",
            "UNABLE_TO_VERIFY_LEAF",
            "CERT_HAS_EXPIRED",
            "certificate",
        ],
        Genre::Reseau,
        "La connexion sécurisée est interceptée, par un antivirus ou un proxy d'entreprise. \
         Autorisez registry.npmjs.org dans ce programme, puis réessayez.",
    ),
    (
        &[
            "ENOTFOUND",
            "EAI_AGAIN",
            "ECONNREFUSED",
            "ECONNRESET",
            "ETIMEDOUT",
            "ERR_SOCKET_TIMEOUT",
            "ENETUNREACH",
            "network request",
        ],
        Genre::Reseau,
        "Le téléchargement n'a pas abouti : la connexion est coupée, ou un pare-feu ou un proxy \
         bloque registry.npmjs.org. Vérifiez-la, puis réessayez.",
    ),
    (
        &[
            "NODE_MODULE_VERSION",
            "ERR_DLOPEN_FAILED",
            "ERR_MODULE_NOT_FOUND",
            "MODULE_NOT_FOUND",
            "Cannot find module",
            "Cannot find package",
        ],
        Genre::Incomplete,
        "Des fichiers de la passerelle manquent ou ne vont pas avec ce Node.js. Réparez \
         l'installation : vos comptes connectés sont gardés.",
    ),
    (
        &["EADDRINUSE", "address already in use"],
        Genre::Port,
        "Un autre programme occupe déjà le port de la passerelle. Fermez-le, puis réessayez.",
    ),
    (
        &[
            "EPERM",
            "EACCES",
            "EBUSY",
            "ENOTEMPTY",
            "os error 5)",
            "os error 32)",
        ],
        Genre::Disque,
        "Un fichier est tenu par un autre programme, souvent l'antivirus, ou le dossier refuse \
         l'écriture. Attendez un instant, puis réessayez.",
    ),
];

/// La panne que raconte cette sortie, si on la reconnaît.
pub fn expliquer(sortie: &str) -> Option<Panne> {
    let bas = sortie.to_ascii_lowercase();
    CODES
        .iter()
        .find(|(codes, _, _)| codes.iter().any(|c| bas.contains(&c.to_ascii_lowercase())))
        .map(|(_, genre, message)| Panne::nouvelle(*genre, *message, &fin(sortie, 12)))
}

/// Les dernières lignes d'un texte, sans les codes de couleur.
pub fn fin(texte: &str, lignes: usize) -> String {
    let propre = sans_couleurs(texte);
    let toutes: Vec<&str> = propre
        .lines()
        .map(str::trim_end)
        .filter(|l| !l.is_empty())
        .collect();
    toutes[toutes.len().saturating_sub(lignes)..].join("\n")
}

/// Retirer les séquences `ESC[…m` d'une sortie de terminal.
fn sans_couleurs(texte: &str) -> String {
    let mut propre = String::with_capacity(texte.len());
    let mut lettres = texte.chars();
    while let Some(c) = lettres.next() {
        if c == '\u{1b}' {
            for suite in lettres.by_ref() {
                if suite.is_ascii_alphabetic() {
                    break;
                }
            }
        } else {
            propre.push(c);
        }
    }
    propre
}

fn dernieres() -> MutexGuard<'static, HashMap<String, Panne>> {
    static DERNIERES: OnceLock<Mutex<HashMap<String, Panne>>> = OnceLock::new();
    DERNIERES
        .get_or_init(Default::default)
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

/// Retenir la panne d'une passerelle.
pub fn retenir(id: &str, panne: &Panne) {
    tracing::warn!(fournisseur = %id, genre = ?panne.genre, technique = %panne.technique, "{}", panne.message);
    dernieres().insert(id.to_string(), panne.clone());
}

/// L'oublier : ce qui l'avait causée a réussi depuis.
pub fn oublier(id: &str) {
    dernieres().remove(id);
}

/// La dernière panne d'une passerelle.
pub fn derniere(id: &str) -> Option<Panne> {
    dernieres().get(id).cloned()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Les vraies sorties d'npm et de Node donnent une phrase et un geste, et
    /// gardent leur texte pour le diagnostic.
    #[test]
    fn les_sorties_connues_s_expliquent() {
        for (sortie, genre) in [
            ("npm error code ENOTFOUND\nnpm error network request to https://registry.npmjs.org/x failed", Genre::Reseau),
            ("npm error code SELF_SIGNED_CERT_IN_CHAIN", Genre::Reseau),
            ("npm error code ENOSPC\nnpm error nospc ENOSPC: no space left on device, write", Genre::Disque),
            ("npm error code EPERM\nnpm error syscall rename", Genre::Disque),
            ("Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'commander'", Genre::Incomplete),
            ("Error: listen EADDRINUSE: address already in use 127.0.0.1:20128", Genre::Port),
        ] {
            let p = expliquer(sortie).expect(sortie);
            assert_eq!(p.genre, genre, "{sortie}");
            assert!(!p.technique.is_empty() && !p.message.contains("npm error"));
        }
        assert!(expliquer("tout va bien").is_none());
    }

    #[test]
    fn les_couleurs_et_les_lignes_vides_disparaissent() {
        assert_eq!(fin("\u{1b}[31mun\u{1b}[0m\n\n\ndeux\n", 1), "deux");
        assert_eq!(fin("\u{1b}[31mun\u{1b}[0m\n\n\ndeux\n", 5), "un\ndeux");
    }

    #[test]
    fn la_derniere_panne_se_retient_et_s_oublie() {
        let p = Panne::nouvelle(Genre::Port, "occupé", "");
        retenir("essai-pannes", &p);
        assert_eq!(derniere("essai-pannes"), Some(p));
        oublier("essai-pannes");
        assert_eq!(derniere("essai-pannes"), None);
    }
}
