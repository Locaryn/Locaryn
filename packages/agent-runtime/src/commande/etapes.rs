//! Les étapes marquantes d'une progression.
//!
//! À la fin, une barre ne laisse voir que « 100 % ». Le modèle doit pourtant
//! savoir ce qu'elle a fait : on retient chaque quart franchi, et chaque
//! nouvelle phase, avec l'heure.

use regex::Regex;
use std::sync::LazyLock;
use std::time::Duration;

/// Étapes gardées au plus : le début, puis les plus récentes.
const ETAPES_MAX: usize = 12;
const DEBUT_GARDE: usize = 4;
const TEXTE_MAX: usize = 100;

static POURCENTAGE: LazyLock<Regex> = LazyLock::new(|| motif(r"(\d{1,3})(?:[.,]\d+)?\s?%"));
static RAPPORT: LazyLock<Regex> =
    LazyLock::new(|| motif(r"\b(\d{1,7})(?:[.,]\d+)?\s?/\s?(\d{1,7})(?:[.,]\d+)?\b"));

fn motif(source: &str) -> Regex {
    Regex::new(source).expect("motif de progression valide")
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Etape {
    secondes: u64,
    texte: String,
}

#[derive(Default)]
pub(crate) struct Etapes {
    gardees: Vec<Etape>,
    /// Le dernier quart vu de chaque barre, reconnue à son intitulé.
    barres: Vec<(String, u64)>,
}

/// Quel quart de l'avancement cette ligne annonce (0 à 4).
fn quart(ligne: &str) -> Option<u64> {
    if let Some(p) = POURCENTAGE.captures(ligne) {
        return Some(p[1].parse::<u64>().ok()?.min(100) / 25);
    }
    let r = RAPPORT.captures(ligne)?;
    let (fait, total) = (r[1].parse::<u64>().ok()?, r[2].parse::<u64>().ok()?);
    (total > 0 && fait <= total).then(|| fait * 4 / total)
}

/// Ce qui nomme une barre : ses mots avant le premier chiffre.
fn intitule(ligne: &str) -> String {
    ligne
        .chars()
        .take_while(|c| !c.is_ascii_digit())
        .filter(|c| c.is_alphabetic() || c.is_whitespace())
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

impl Etapes {
    /// Une ligne réécrite sur place, vue à cet instant.
    pub fn voir(&mut self, ligne: &str, ecoule: Duration) {
        let nom = intitule(ligne);
        let q = quart(ligne);
        // Ni nombre ni mot : un tourniquet.
        if q.is_none() && nom.is_empty() {
            return;
        }
        let q = q.unwrap_or(0);
        match self.barres.iter_mut().find(|(n, _)| *n == nom) {
            Some((_, vu)) if *vu >= q => return,
            Some((_, vu)) => *vu = q,
            None => self.barres.push((nom, q)),
        }
        self.garder(Etape {
            secondes: ecoule.as_secs(),
            texte: ligne.trim().chars().take(TEXTE_MAX).collect(),
        });
    }

    fn garder(&mut self, etape: Etape) {
        if self.gardees.len() >= ETAPES_MAX {
            self.gardees.remove(DEBUT_GARDE);
        }
        self.gardees.push(etape);
        if self.barres.len() > 200 {
            self.barres.drain(..100);
        }
    }

    /// Les étapes, une par ligne ; vide quand la sortie finale dit déjà tout.
    pub fn raconter(&mut self, sortie: &str) -> Option<String> {
        let etapes = std::mem::take(&mut self.gardees);
        let nouvelles: Vec<String> = etapes
            .iter()
            .filter(|e| !sortie.contains(&e.texte))
            .map(|e| format!("{:>4} s  {}", e.secondes, e.texte))
            .collect();
        (!nouvelles.is_empty()).then(|| nouvelles.join("\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn suivre(lignes: &[String]) -> Option<String> {
        let mut e = Etapes::default();
        for (i, l) in lignes.iter().enumerate() {
            e.voir(l, Duration::from_secs(i as u64));
        }
        e.raconter("Téléchargement 100%")
    }

    #[test]
    fn une_barre_se_resume_a_ses_quarts() {
        let lignes: Vec<String> = (0..=100).map(|p| format!("Téléchargement {p}%")).collect();
        let r = suivre(&lignes).expect("des étapes");
        assert_eq!(
            r,
            "   0 s  Téléchargement 0%\n  25 s  Téléchargement 25%\n  50 s  Téléchargement 50%\n  75 s  Téléchargement 75%"
        );
    }

    #[test]
    fn une_nouvelle_phase_est_une_etape() {
        let r = suivre(&[
            "| Résolution".into(),
            "/ Résolution".into(),
            "- Résolution".into(),
            "| Compilation 1/8".into(),
            "| Compilation 6/8".into(),
            "⠋".into(),
        ])
        .expect("des étapes");
        assert_eq!(r.lines().count(), 3, "{r}");
    }

    #[test]
    fn les_etapes_sont_bornees() {
        let lettres: Vec<char> = ('a'..='z').collect();
        let lignes: Vec<String> = lettres
            .iter()
            .flat_map(|a| lettres.iter().map(move |b| format!("phase {a}{b}")))
            .collect();
        let r = suivre(&lignes).expect("des étapes");
        assert_eq!(r.lines().count(), ETAPES_MAX);
        assert!(r.starts_with("   0 s  phase aa") && r.ends_with("phase zz"));
    }
}
