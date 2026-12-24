//! La sortie d'un outil, envoyée à l'écran pendant qu'il tourne.
//!
//! Un programme peut écrire cinquante mégaoctets, ou redessiner sa barre
//! mille fois par seconde. Ce qui part n'est donc pas sa sortie brute, mais
//! ce qui a changé à l'écran depuis le dernier envoi : du texte, `\r` et
//! `\n`, et trois séquences seulement — remonter de n lignes (`ESC [ n A`),
//! effacer la fin de la ligne (`ESC [ K`), effacer tout ce qui suit
//! (`ESC [ J`). Une interface qui ignore les séquences reste lisible.

use super::ecran::{Ecran, Repere, Suite};
use locaryn_events::StreamEvent;
use std::sync::Mutex;
use std::time::Duration;
use tokio::sync::mpsc::Sender;

/// Entre deux envois.
pub(crate) const CADENCE: Duration = Duration::from_millis(200);
/// Lignes envoyées d'un coup au plus : le reste est passé trop vite pour être
/// lu, et sera dans le résultat.
const LIGNES_MAX: usize = 60;
const LIGNE_MAX: usize = 2_000;

/// Vers qui part la sortie en direct d'un appel. `muet` : personne ne regarde.
pub struct Direct {
    vers: Option<(Sender<StreamEvent>, String)>,
    repere: Mutex<Repere>,
}

impl Direct {
    pub fn pour_l_outil(tx: &Sender<StreamEvent>, call_id: &str) -> Self {
        Self {
            vers: Some((tx.clone(), call_id.to_string())),
            repere: Mutex::default(),
        }
    }

    pub fn muet() -> Self {
        Self {
            vers: None,
            repere: Mutex::default(),
        }
    }

    /// La réponse que cet appel servait a été arrêtée : plus personne n'écoute.
    pub(super) fn abandonne(&self) -> bool {
        self.vers.as_ref().is_some_and(|(tx, _)| tx.is_closed())
    }

    /// Repartir de ce qui a déjà été montré ailleurs.
    pub(super) fn a_partir_de(&self, repere: Repere) {
        *self.repere.lock().unwrap_or_else(|e| e.into_inner()) = repere;
    }

    /// Envoyer ce qui a changé. Une file pleine n'est pas attendue : l'envoi
    /// suivant portera aussi ce changement.
    pub(crate) fn montrer(&self, ecran: &Ecran) {
        let Some((tx, call_id)) = &self.vers else {
            return;
        };
        let mut repere = self.repere.lock().unwrap_or_else(|e| e.into_inner());
        let mut suivant = repere.clone();
        let suite = ecran.suite(&mut suivant, &crate::coffre::masquer);
        let text = redessiner(repere.cadre(), suite);
        if text.is_empty() {
            *repere = suivant;
            return;
        }
        let envoi = tx.try_send(StreamEvent::ToolOutput {
            call_id: call_id.clone(),
            text,
        });
        if envoi.is_ok() {
            *repere = suivant;
        }
    }
}

/// Sortie en direct gardée telle quelle pour un écran qui rejoint la réponse
/// en route.
const RECOLLEE_MAX: usize = 32 * 1024;

/// Recoller deux envois d'un même appel. Une barre redessinée pendant une
/// heure tient dans ce qu'elle affiche : au-delà d'une taille, l'histoire est
/// remplacée par l'écran qu'elle donne.
pub fn recoller(deja: &mut String, suite: &str) {
    deja.push_str(suite);
    if deja.len() <= RECOLLEE_MAX {
        return;
    }
    let mut ecran = Ecran::nouveau(LIGNE_MAX, super::RANGS_RELAIS, true);
    ecran.ecrire(deja);
    let lignes = ecran.suite(&mut Repere::default(), &str::to_string).lignes;
    let mut place = RECOLLEE_MAX / 2;
    let gardees = lignes
        .iter()
        .rev()
        .take_while(|l| {
            place = place.saturating_sub(l.len() + 1);
            place > 0
        })
        .count();
    *deja = lignes[lignes.len() - gardees..].join("\n");
}

/// Le texte qui fait passer un affichage de `avant` à la suite. Le curseur est
/// toujours à la fin de la dernière ligne de `avant`.
fn redessiner(avant: &[String], mut suite: Suite) -> String {
    if suite.lignes.is_empty() {
        return String::new();
    }
    let mut texte = String::new();
    let de_trop = suite.lignes.len().saturating_sub(LIGNES_MAX);
    let sautees = suite.sautees + de_trop;
    let reprise = avant.get(suite.communes).filter(|_| sautees == 0);
    match reprise {
        // La dernière ligne s'allonge : seule sa suite part.
        Some(ligne)
            if suite.communes + 1 == avant.len() && suite.lignes[0].starts_with(ligne.as_str()) =>
        {
            suite.lignes[0].drain(..ligne.len());
        }
        Some(_) => texte.push_str(&remonter(avant.len() - 1 - suite.communes)),
        None if sautees > 0 && suite.communes < avant.len() => {
            texte.push_str(&remonter(avant.len() - 1 - suite.communes));
        }
        None if !avant.is_empty() => texte.push('\n'),
        None => {}
    }
    if sautees > 0 {
        suite.lignes.drain(..de_trop);
        texte.push_str(&format!("… {sautees} lignes …\n"));
    }
    for (i, ligne) in suite.lignes.iter().enumerate() {
        if i > 0 {
            texte.push('\n');
        }
        texte.extend(ligne.chars().take(LIGNE_MAX));
    }
    texte
}

fn remonter(rangs: usize) -> String {
    if rangs == 0 {
        "\r\u{1b}[K".into()
    } else {
        format!("\u{1b}[{rangs}A\r\u{1b}[J")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Ce qu'une interface affiche en appliquant les envois l'un après l'autre.
    fn rejouer(etapes: &[&str]) -> (Vec<String>, String) {
        let (tx, mut rx) = tokio::sync::mpsc::channel(64);
        let direct = Direct::pour_l_outil(&tx, "c1");
        let mut source = Ecran::nouveau(60, 6, false);
        let mut affiche = Ecran::nouveau(200, 400, true);
        let mut envois = Vec::new();
        for etape in etapes {
            source.ecrire(etape);
            direct.montrer(&source);
            while let Ok(StreamEvent::ToolOutput { text, .. }) = rx.try_recv() {
                affiche.ecrire(&text);
                envois.push(text);
            }
        }
        let vu = affiche.suite(&mut Repere::default(), &str::to_string);
        (envois, vu.lignes.join("\n"))
    }

    #[test]
    fn un_texte_qui_s_allonge_part_tel_quel() {
        let (envois, vu) = rejouer(&["un", "\r\nNom : ", "Ana\r\n", "fin"]);
        assert_eq!(envois, ["un", "\nNom :", " Ana\n", "fin"]);
        assert_eq!(vu, "un\nNom : Ana\nfin");
    }

    #[test]
    fn une_barre_se_redessine_sur_place() {
        let (envois, vu) = rejouer(&["go\r\n 10%", "\r 60%", "\r100%\r\n"]);
        assert_eq!(envois[1], "\r\u{1b}[K 60%");
        assert_eq!(vu, "go\n100%\n");
    }

    #[test]
    fn un_menu_se_redessine_plus_haut() {
        let (_, vu) = rejouer(&[
            "Choix\r\n> A\r\n  B",
            "\u{1b}[1A\r  A\r\n> B",
            "\u{1b}[2J\u{1b}[Hfini",
        ]);
        assert_eq!(vu, "fini");
    }

    #[test]
    fn un_flot_est_borne_et_reste_juste() {
        let flot: String = (0..9_000).map(|i| format!("ligne {i}\r\n")).collect();
        let (envois, vu) = rejouer(&["debut\r\n", &flot, "fin"]);
        assert!(envois.iter().all(|e| e.len() < 20_000));
        assert!(
            vu.contains("lignes …\n") && vu.ends_with("ligne 8999\nfin"),
            "{vu}"
        );
    }

    #[test]
    fn une_longue_histoire_se_reduit_a_ce_qu_elle_affiche() {
        let mut deja = String::from("Installation\n  0 %");
        for i in 0..5_000 {
            recoller(&mut deja, &format!("\r\u{1b}[K{:>3} %", i % 100));
            assert!(deja.len() <= RECOLLEE_MAX);
        }
        let mut e = Ecran::nouveau(80, 20, true);
        e.ecrire(&deja);
        let vu = e.suite(&mut Repere::default(), &str::to_string).lignes;
        assert_eq!(vu.join("\n"), "Installation\n 99 %");
    }

    #[test]
    fn une_file_pleine_ne_perd_rien() {
        let (tx, mut rx) = tokio::sync::mpsc::channel(1);
        let direct = Direct::pour_l_outil(&tx, "c1");
        let mut e = Ecran::nouveau(40, 5, true);
        let mut envois = Vec::new();
        for (morceau, vider) in [("a\n", false), ("b\n", true), ("c", true)] {
            e.ecrire(morceau);
            direct.montrer(&e);
            if vider {
                while let Ok(StreamEvent::ToolOutput { text, .. }) = rx.try_recv() {
                    envois.push(text);
                }
            }
        }
        assert_eq!(envois.concat(), "a\nb\nc");
    }
}
