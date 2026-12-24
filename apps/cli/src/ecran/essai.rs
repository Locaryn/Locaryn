//! Rendre des lignes dans un terminal d'essai, pour les tests.

use super::service::{Nouvelle, Poste};
use super::{App, Depart};
use locaryn_sdk::LocarynClient;
use ratatui::backend::TestBackend;
use ratatui::text::Line;
use ratatui::widgets::Paragraph;
use ratatui::Terminal;
use tokio::sync::mpsc::{self, UnboundedReceiver};

/// L'application sans terminal ni service, et ce que ses tâches rapportent.
pub(super) fn application(colonnes: usize, rangs: usize) -> (App, UnboundedReceiver<Nouvelle>) {
    let poste = Poste {
        client: LocarynClient::new("http://127.0.0.1:9", None).expect("client"),
        local: false,
    };
    let depart = Depart {
        projet: String::new(),
        dossier: "D:/projet".into(),
        agentic: true,
        permission: None,
        permission_demandee: None,
        accepte: false,
        reprise: None,
        message: None,
    };
    let (fil, nouvelles) = mpsc::unbounded_channel();
    let mut app = App::nouvelle_app(poste, &depart, fil);
    (app.colonnes, app.rangs) = (colonnes, rangs);
    (app, nouvelles)
}

/// Ce que montre un écran de `largeur` sur `hauteur`, rang par rang.
pub fn a_l_ecran(lignes: Vec<Line<'static>>, largeur: u16, hauteur: u16) -> Vec<String> {
    let mut terminal = Terminal::new(TestBackend::new(largeur, hauteur)).expect("terminal d'essai");
    terminal
        .draw(|f| f.render_widget(Paragraph::new(lignes), f.area()))
        .expect("dessin en mémoire");
    let tampon = terminal.backend().buffer().clone();
    (0..hauteur)
        .map(|y| (0..largeur).map(|x| tampon[(x, y)].symbol()).collect())
        .collect()
}

/// Un terminal d'essai qui défile : ce qui sort par le haut est gardé, comme
/// dans l'historique d'un vrai terminal.
pub struct Fenetre {
    colonnes: usize,
    rangs: Vec<Vec<char>>,
    sorti: Vec<String>,
    rang: usize,
    colonne: usize,
}

impl Fenetre {
    pub fn nouvelle(colonnes: usize, rangs: usize) -> Self {
        Self {
            colonnes,
            rangs: vec![Vec::new(); rangs],
            sorti: Vec::new(),
            rang: 0,
            colonne: 0,
        }
    }

    pub fn ecrire(&mut self, octets: &[u8]) {
        let texte = std::str::from_utf8(octets).expect("utf-8");
        let mut lettres = texte.chars();
        while let Some(c) = lettres.next() {
            match c {
                '\u{1b}' => self.sequence(&mut lettres),
                '\r' => self.colonne = 0,
                '\n' => self.descendre(),
                c => self.poser(c),
            }
        }
    }

    fn sequence(&mut self, lettres: &mut std::str::Chars<'_>) {
        match lettres.next() {
            Some('D') => return self.descendre(),
            Some('[') => {}
            autre => panic!("séquence inattendue : {autre:?}"),
        }
        let mut nombres = String::new();
        let action = loop {
            match lettres.next().expect("séquence finie") {
                c @ '@'..='~' => break c,
                c => nombres.push(c),
            }
        };
        match action {
            'H' => {
                let mut n = nombres.split(';').map(|n| n.parse().unwrap_or(1));
                self.rang = (n.next().unwrap_or(1) - 1).min(self.rangs.len() - 1);
                self.colonne = n.next().unwrap_or(1) - 1;
            }
            'K' => self.rangs[self.rang].truncate(self.colonne),
            'J' => {
                self.rangs[self.rang].truncate(self.colonne);
                self.rangs[self.rang + 1..].iter_mut().for_each(Vec::clear);
            }
            'h' | 'l' | 'm' => {}
            autre => panic!("séquence inattendue : {nombres}{autre}"),
        }
    }

    fn poser(&mut self, c: char) {
        assert!(
            self.colonne + 1 < self.colonnes,
            "la dernière colonne doit rester vide"
        );
        let ligne = &mut self.rangs[self.rang];
        if ligne.len() <= self.colonne {
            ligne.resize(self.colonne + 1, ' ');
        }
        ligne[self.colonne] = c;
        self.colonne += 1;
    }

    fn descendre(&mut self) {
        if self.rang + 1 < self.rangs.len() {
            self.rang += 1;
            return;
        }
        let sortie = self.rangs.remove(0);
        self.sorti.push(en_texte(&sortie));
        self.rangs.push(Vec::new());
    }

    /// Changer de taille comme une console Windows : les lignes trop longues
    /// se replient, le trop-plein sort par le haut, le vide s'ajoute en bas.
    /// Rend le rang où se retrouve le curseur.
    pub fn retailler(&mut self, colonnes: usize, rangs: usize) -> usize {
        let mut replies: Vec<Vec<char>> = Vec::new();
        let mut rang = 0;
        for (i, l) in self.rangs.iter().enumerate() {
            if i == self.rang {
                rang = replies.len() + self.colonne / colonnes;
            }
            match l.is_empty() {
                true => replies.push(Vec::new()),
                false => replies.extend(l.chunks(colonnes).map(<[char]>::to_vec)),
            }
        }
        // Le vide sous le curseur se retire avant de faire sortir le haut.
        while replies.len() > rangs
            && replies.len() > rang + 1
            && replies.last().is_some_and(Vec::is_empty)
        {
            replies.pop();
        }
        let trop = replies.len().saturating_sub(rangs).min(rang);
        self.sorti
            .extend(replies.drain(..trop).map(|l| en_texte(&l)));
        replies.resize(rangs, Vec::new());
        (self.colonnes, self.rangs) = (colonnes, replies);
        self.rang = rang - trop;
        self.rang
    }

    /// Ce qui se voit, rang par rang.
    pub fn montre(&self) -> Vec<String> {
        self.rangs.iter().map(|l| en_texte(l)).collect()
    }

    pub fn sorti(&self) -> &[String] {
        &self.sorti
    }

    pub fn curseur(&self) -> (usize, usize) {
        (self.rang, self.colonne)
    }
}

fn en_texte(l: &[char]) -> String {
    l.iter().collect::<String>().trim_end().to_string()
}
