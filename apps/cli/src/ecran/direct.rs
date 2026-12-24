//! La sortie d'un outil pendant qu'il tourne.
//!
//! Le service envoie ce qui a changé à l'écran du programme : du texte, `\r`
//! qui revient en début de ligne, et trois séquences — remonter (`ESC [ n A`),
//! effacer la fin de la ligne (`ESC [ K`), effacer la suite (`ESC [ J`). On les
//! rejoue ici pour qu'une barre de progression se redessine sur place.

use super::texte::largeur;

/// Lignes gardées : la fin d'une compilation, pas tout son journal.
const LIGNES_MAX: usize = 2_000;

#[derive(Debug, Default)]
pub struct Direct {
    lignes: Vec<Vec<char>>,
    x: usize,
    y: usize,
    /// Une séquence arrivée à moitié.
    entame: Option<String>,
}

impl Direct {
    pub fn ecrire(&mut self, texte: &str) {
        for c in texte.chars() {
            match self.entame.take() {
                Some(sequence) => self.sequence(sequence, c),
                None => self.lettre(c),
            }
        }
        self.borner();
    }

    fn ligne(&mut self) -> &mut Vec<char> {
        if self.lignes.len() <= self.y {
            self.lignes.resize(self.y + 1, Vec::new());
        }
        &mut self.lignes[self.y]
    }

    fn lettre(&mut self, c: char) {
        match c {
            '\u{1b}' => self.entame = Some(String::new()),
            '\r' => self.x = 0,
            '\n' => {
                self.y += 1;
                self.x = 0;
                self.ligne();
            }
            '\u{8}' => self.x = self.x.saturating_sub(1),
            '\t' => (0..4).for_each(|_| self.poser(' ')),
            c if c.is_control() => {}
            c => self.poser(c),
        }
    }

    fn poser(&mut self, c: char) {
        let x = self.x;
        let ligne = self.ligne();
        if ligne.len() < x {
            ligne.resize(x, ' ');
        }
        match ligne.get_mut(x) {
            Some(place) => *place = c,
            None => ligne.push(c),
        }
        self.x += 1;
    }

    fn sequence(&mut self, mut sequence: String, c: char) {
        sequence.push(c);
        let finie = match sequence.as_bytes()[0] {
            b'[' => sequence.len() > 1 && ('@'..='~').contains(&c),
            b']' => c == '\u{7}' || sequence.ends_with("\u{1b}\\"),
            _ => true,
        };
        if finie {
            self.executer(&sequence);
        } else if sequence.len() < 256 {
            self.entame = Some(sequence);
        }
    }

    fn executer(&mut self, sequence: &str) {
        let Some(corps) = sequence.strip_prefix('[') else {
            return;
        };
        let (nombre, action) = corps.split_at(corps.len() - 1);
        let n: usize = nombre.parse().unwrap_or(0);
        let x = self.x;
        match action {
            "A" => self.y = self.y.saturating_sub(n.max(1)),
            "K" if n == 0 => self.ligne().truncate(x),
            "K" => self.ligne().clear(),
            "J" => {
                self.ligne().truncate(x);
                self.lignes.truncate(self.y + 1);
            }
            _ => {}
        }
    }

    fn borner(&mut self) {
        let trop = self.lignes.len().saturating_sub(LIGNES_MAX).min(self.y);
        self.lignes.drain(..trop);
        self.y -= trop;
    }

    /// Le texte affiché, sans les lignes vides de la fin.
    pub fn texte(&self) -> String {
        let lignes: Vec<String> = self
            .lignes
            .iter()
            .map(|l| l.iter().collect::<String>().trim_end().to_string())
            .collect();
        lignes.join("\n").trim_end().to_string()
    }

    /// Les `n` dernières lignes écrites, et combien les précèdent.
    pub fn fin(&self, n: usize) -> (Vec<String>, usize) {
        fin_de(&self.texte(), n)
    }
}

/// Les `n` dernières lignes non vides de `texte`, et combien les précèdent.
pub fn fin_de(texte: &str, n: usize) -> (Vec<String>, usize) {
    let lignes: Vec<&str> = texte.lines().filter(|l| largeur(l.trim()) > 0).collect();
    let avant = lignes.len().saturating_sub(n);
    let fin = lignes[avant..].iter().map(|l| l.to_string()).collect();
    (fin, avant)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn une_barre_se_redessine_sur_place() {
        let mut d = Direct::default();
        d.ecrire("Téléchargement\n10 %");
        d.ecrire("\r55 %");
        d.ecrire("\r100 %\nfini");
        assert_eq!(d.texte(), "Téléchargement\n100 %\nfini");
    }

    #[test]
    fn une_sequence_coupee_entre_deux_envois_se_rejoue_quand_meme() {
        let mut d = Direct::default();
        d.ecrire("a: 1 %\nb: 1 %");
        d.ecrire("\r\u{1b}[1");
        d.ecrire("Aa: 9 %\u{1b}[K\nb: 9 %\u{1b}[J");
        assert_eq!(d.texte(), "a: 9 %\nb: 9 %");
    }

    #[test]
    fn les_couleurs_ne_laissent_pas_de_trace() {
        let mut d = Direct::default();
        d.ecrire("\u{1b}[1;32mok\u{1b}[0m \u{1b}]0;titre\u{7}fait");
        assert_eq!(d.texte(), "ok fait");
    }

    #[test]
    fn la_memoire_reste_bornee_et_garde_la_fin() {
        let mut d = Direct::default();
        for i in 0..5_000 {
            d.ecrire(&format!("ligne {i}\n"));
        }
        let (fin, avant) = d.fin(2);
        assert_eq!(fin, ["ligne 4998", "ligne 4999"]);
        assert!(avant < LIGNES_MAX);
    }
}
