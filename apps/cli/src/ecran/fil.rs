//! La réponse en train de se faire : ce qui est fini part au journal, le reste
//! s'affiche en direct au-dessus de la saisie.

use super::journal::{Genre, Journal};
use super::markdown::{self, Markdown};
use super::outils::{avis, verbe, Etat, Outil, EN_DIRECT};
use super::style::{accent, doux, style_doux};
use super::texte::{duree, largeur, nombre, paragraphe, propre, tronquer_chemin};
use locaryn_agent_runtime::reasoning::{peek, split_reasoning, Split};
use locaryn_events::{LogLevel, StreamEvent};
use ratatui::text::Line;
use std::collections::BTreeMap;
use std::time::{Duration, Instant};

/// En dessous, une réflexion ne mérite pas sa ligne dans l'historique.
const REFLEXION_A_DIRE: Duration = Duration::from_secs(2);

#[derive(Debug)]
struct Brouillon {
    outil: String,
    chemin: Option<String>,
    lettres: u64,
    fin: String,
}

/// Une réflexion du modèle, gardée pour la vue détaillée.
#[derive(Debug, Clone)]
pub struct Reflexion {
    pub texte: String,
    pub duree: Duration,
}

/// Ce qui est fini et se relit dans la vue détaillée.
#[derive(Debug)]
pub enum Trace {
    Outil(Box<Outil>),
    Reflexion(Reflexion),
}

pub struct Fil {
    pub debut: Instant,
    /// Le texte pas encore passé au journal.
    texte: String,
    markdown: Markdown,
    reflexion: Option<Instant>,
    pub montrer_reflexion: bool,
    outils: Vec<Outil>,
    brouillons: BTreeMap<u32, Brouillon>,
    resume: Option<Instant>,
    media: Option<(String, u32)>,
    /// Le service a répondu quelque chose.
    pub recu: bool,
    /// Le texte de la réponse, sans réflexion.
    pub reponse: String,
    pub traces: Vec<Trace>,
}

impl Fil {
    pub fn nouveau(montrer_reflexion: bool) -> Self {
        Self {
            debut: Instant::now(),
            texte: String::new(),
            markdown: Markdown::default(),
            reflexion: None,
            montrer_reflexion,
            outils: Vec::new(),
            brouillons: BTreeMap::new(),
            resume: None,
            media: None,
            recu: false,
            reponse: String::new(),
            traces: Vec::new(),
        }
    }

    /// Un outil tourne-t-il ? C'est alors qu'une question peut arriver.
    pub fn outil_en_cours(&self) -> bool {
        self.outils.iter().any(|o| o.etat == Etat::EnCours)
    }

    /// La personne vient d'autoriser cet appel.
    pub fn autoriser(&mut self, call_id: &str) {
        if let Some(o) = self.outils.iter_mut().find(|o| o.id == call_id) {
            o.commencer();
        }
    }

    pub fn outils(&self) -> &[Outil] {
        &self.outils
    }

    /// Prendre en compte un événement du flux.
    pub fn evenement(&mut self, e: StreamEvent, journal: &mut Journal, colonnes: usize) {
        self.recu = true;
        match e {
            StreamEvent::Token { text } => {
                self.brouillons.clear();
                self.texte.push_str(&text);
            }
            StreamEvent::ToolDraft {
                index,
                tool,
                path,
                chars,
                tail,
            } => self.ecrire_un_appel(index, (tool, path, chars, tail), journal, colonnes),
            StreamEvent::ToolCall {
                call_id,
                tool,
                args,
            } => {
                self.finir_le_texte(journal, colonnes);
                self.brouillons.clear();
                self.outils.push(Outil::nouveau(call_id, tool, args));
            }
            StreamEvent::ToolOutput { call_id, text } => {
                if let Some(o) = self.outils.iter_mut().find(|o| o.id == call_id) {
                    o.direct.ecrire(&text);
                }
            }
            StreamEvent::ToolResult {
                call_id,
                ok,
                output,
            } => self.rendre_un_outil(&call_id, ok, output, journal, colonnes),
            autre => self.annonce(autre, journal, colonnes),
        }
    }

    /// Les événements qui ne sont ni du texte ni un outil.
    fn annonce(&mut self, e: StreamEvent, journal: &mut Journal, colonnes: usize) {
        match e {
            StreamEvent::Artifact { path, .. } => {
                self.media = None;
                let ligne = Line::from(vec![doux("    fichier  "), accent(path)]);
                journal.poser(Genre::Outil, vec![ligne]);
            }
            StreamEvent::MediaPending { kind, count, .. } => {
                self.media = Some((kind, count));
            }
            StreamEvent::ContextCompaction { phase, detail } => {
                self.compression(&phase, &detail, journal, colonnes);
            }
            StreamEvent::Log {
                level: level @ (LogLevel::Warn | LogLevel::Error),
                msg,
                ..
            } => {
                self.finir_le_texte(journal, colonnes);
                let grave = matches!(level, LogLevel::Error);
                journal.poser(Genre::Note, avis(&msg, grave, colonnes));
            }
            _ => {}
        }
    }

    fn compression(&mut self, phase: &str, detail: &str, journal: &mut Journal, colonnes: usize) {
        if phase == "started" {
            self.resume = Some(Instant::now());
            return;
        }
        self.resume = None;
        let texte = match (phase, detail.trim()) {
            ("failed", "") => "Les échanges anciens n'ont pas pu être résumés.".to_string(),
            (_, "") => "Échanges anciens résumés pour tenir dans la fenêtre du modèle.".into(),
            (_, d) => propre(d),
        };
        journal.poser(Genre::Note, paragraphe(&texte, colonnes, 2, style_doux()));
    }

    fn ecrire_un_appel(
        &mut self,
        rang: u32,
        (outil, chemin, lettres, fin): (String, Option<String>, u64, String),
        journal: &mut Journal,
        colonnes: usize,
    ) {
        self.finir_le_texte(journal, colonnes);
        let brouillon = Brouillon {
            outil,
            chemin,
            lettres,
            fin,
        };
        self.brouillons.insert(rang, brouillon);
    }

    fn rendre_un_outil(
        &mut self,
        id: &str,
        ok: bool,
        sortie: String,
        journal: &mut Journal,
        colonnes: usize,
    ) {
        if let Some(o) = self.outils.iter_mut().find(|o| o.id == id) {
            o.finir(ok, sortie);
        }
        self.ranger_les_outils(journal, colonnes, false);
    }

    /// Passer au journal les outils finis, dans l'ordre des appels.
    fn ranger_les_outils(&mut self, journal: &mut Journal, colonnes: usize, tous: bool) {
        while self
            .outils
            .first()
            .is_some_and(|o| tous || o.etat != Etat::EnCours)
        {
            let mut outil = self.outils.remove(0);
            if outil.etat == Etat::EnCours {
                outil.finir(false, "Arrêté avant la fin.".into());
            }
            journal.poser(Genre::Outil, outil.fini(colonnes));
            self.traces.push(Trace::Outil(Box::new(outil)));
        }
    }

    /// Passer au journal les lignes complètes du texte reçu.
    pub fn avancer(&mut self, journal: &mut Journal, colonnes: usize) {
        let coupe = separer(&self.texte);
        if coupe.in_progress {
            self.reflexion.get_or_insert_with(Instant::now);
            return;
        }
        let temps = self
            .reflexion
            .take()
            .map_or(Duration::ZERO, |d| d.elapsed());
        self.noter_la_reflexion(coupe.reasoning, temps, journal, colonnes);
        let Some(fin) = coupe.answer.rfind('\n') else {
            // La réflexion est notée : ne garder que ce qui la suit.
            self.texte = coupe.answer;
            return;
        };
        for l in coupe.answer[..fin].split('\n') {
            journal.poser(Genre::Texte, self.markdown.ligne(l, colonnes));
        }
        self.reponse.push_str(&coupe.answer[..=fin]);
        self.texte = coupe.answer[fin + 1..].to_string();
    }

    fn noter_la_reflexion(
        &mut self,
        texte: String,
        duree_: Duration,
        journal: &mut Journal,
        colonnes: usize,
    ) {
        if texte.trim().is_empty() {
            return;
        }
        if self.montrer_reflexion {
            let texte = propre(texte.trim());
            journal.poser(Genre::Note, paragraphe(&texte, colonnes, 2, style_doux()));
        } else if duree_ >= REFLEXION_A_DIRE {
            let ligne = format!("  Réfléchi pendant {}", duree(duree_));
            journal.poser(Genre::Note, vec![Line::from(doux(ligne))]);
        }
        self.traces.push(Trace::Reflexion(Reflexion {
            texte,
            duree: duree_,
        }));
    }

    /// Le texte s'arrête là : la dernière ligne, incomplète, est définitive.
    fn finir_le_texte(&mut self, journal: &mut Journal, colonnes: usize) {
        if !self.texte.is_empty() {
            self.texte.push('\n');
            self.avancer(journal, colonnes);
            if self.reflexion.is_some() {
                self.clore_la_reflexion(journal, colonnes);
            }
        }
        journal.poser(Genre::Texte, self.markdown.finir(colonnes));
        self.markdown = Markdown::default();
    }

    /// Une réflexion coupée avant sa fin (arrêt, appel d'outil).
    fn clore_la_reflexion(&mut self, journal: &mut Journal, colonnes: usize) {
        let coupe = separer(&self.texte);
        if let Some(debut) = self.reflexion.take() {
            self.noter_la_reflexion(coupe.reasoning, debut.elapsed(), journal, colonnes);
        }
        self.texte.clear();
    }

    /// La réponse est finie, ou arrêtée : tout passe au journal.
    pub fn finir(&mut self, journal: &mut Journal, colonnes: usize) {
        self.finir_le_texte(journal, colonnes);
        self.brouillons.clear();
        self.ranger_les_outils(journal, colonnes, true);
    }

    /// Ce qui se fait, en un mot, pour la ligne d'activité.
    pub fn activite(&self) -> String {
        if self.resume.is_some() {
            return "Résume les échanges anciens".into();
        }
        if let Some((genre, n)) = &self.media {
            let quoi = match genre.as_str() {
                "image" => "image",
                "audio" => "son",
                "video" => "vidéo",
                _ => "fichier",
            };
            return format!("Fabrique {}", super::texte::pluriel(*n as usize, quoi));
        }
        if let Some(b) = self.brouillons.values().next_back() {
            return b.activite();
        }
        if self.outil_en_cours() {
            return "Travaille".into();
        }
        if self.reflexion.is_some() {
            return "Réfléchit".into();
        }
        if self.texte.is_empty() && self.reponse.is_empty() {
            return "Lit la demande".into();
        }
        "Répond".into()
    }

    /// Ce qui s'écrit, au-dessus de la saisie : `rangs` lignes au plus, la fin.
    pub fn direct(&self, colonnes: usize, rangs: usize, point: &'static str) -> Vec<Line<'static>> {
        let mut lignes = if self.reflexion.is_some() {
            self.reflexion_en_direct(colonnes)
        } else {
            self.markdown
                .apercu(sans_balise_entamee(&self.texte), colonnes)
        };
        for b in self.brouillons.values() {
            lignes.extend(b.lignes(colonnes, point));
        }
        let sortie = (rangs / self.outils.len().max(1)).saturating_sub(1);
        for o in &self.outils {
            lignes.extend(o.en_cours(colonnes, point, sortie.min(EN_DIRECT)));
        }
        let trop = lignes.len().saturating_sub(rangs);
        lignes.split_off(trop)
    }

    /// De quelle nature est ce qui s'affiche en direct.
    pub fn genre_direct(&self) -> Genre {
        if self.reflexion.is_some() {
            Genre::Note
        } else if self.outils.is_empty() && self.brouillons.is_empty() {
            Genre::Texte
        } else {
            Genre::Outil
        }
    }

    fn reflexion_en_direct(&self, colonnes: usize) -> Vec<Line<'static>> {
        let coupe = separer(&self.texte);
        if self.montrer_reflexion {
            let texte = propre(coupe.reasoning.trim());
            return paragraphe(&texte, colonnes, 2, style_doux());
        }
        let place = colonnes.saturating_sub(4);
        let vu = propre(&peek(&coupe.reasoning, place));
        match largeur(&vu) {
            0 => Vec::new(),
            _ => vec![Line::from(doux(format!(
                "  {}",
                super::texte::tronquer(&vu, place)
            )))],
        }
    }
}

impl Brouillon {
    fn activite(&self) -> String {
        if self.outil.is_empty() {
            return "Prépare un appel".into();
        }
        format!(
            "{} · {} caractères",
            verbe(&self.outil, false),
            nombre(self.lettres)
        )
    }

    /// Le fichier qui s'écrit, avec ses dernières lignes.
    fn lignes(&self, colonnes: usize, point: &'static str) -> Vec<Line<'static>> {
        let Some(chemin) = &self.chemin else {
            return Vec::new();
        };
        let mut outil = Outil::nouveau(
            String::new(),
            self.outil.clone(),
            serde_json::json!({ "path": tronquer_chemin(chemin, colonnes) }),
        );
        outil.direct.ecrire(&propre(&self.fin));
        let mut lignes = outil.en_cours(colonnes, point, 3);
        // Le temps de cet outil d'emprunt ne veut rien dire.
        if let Some(titre) = lignes.first_mut() {
            titre.spans.pop();
        }
        lignes
    }
}

/// Séparer la réflexion de la réponse, sans perdre le retrait d'une ligne de
/// code ou de liste : la suite d'un texte commence souvent par des espaces.
fn separer(texte: &str) -> Split {
    let mut coupe = split_reasoning(texte);
    if coupe.reasoning.is_empty() && !coupe.in_progress {
        let retrait = texte.len() - texte.trim_start().len();
        coupe.answer.insert_str(0, &texte[..retrait]);
    }
    coupe
}

/// Une balise de réflexion arrive lettre par lettre : « <thi » ne se montre pas.
fn sans_balise_entamee(t: &str) -> &str {
    match t.rfind('<') {
        Some(i) if t.len() - i < 16 && !t[i..].contains(['>', ' ']) => &t[..i],
        _ => t,
    }
}

/// Le dernier paragraphe d'une réponse, pour en parler ailleurs.
pub fn apercu_de(texte: &str, max: usize) -> String {
    markdown::premiere_ligne(texte, max)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    struct Essai {
        fil: Fil,
        journal: Journal,
        ecrit: Vec<String>,
    }

    impl Essai {
        fn nouveau() -> Self {
            Self {
                fil: Fil::nouveau(false),
                journal: Journal::default(),
                ecrit: Vec::new(),
            }
        }

        fn recevoir(&mut self, e: StreamEvent) {
            self.fil.evenement(e, &mut self.journal, 60);
            self.fil.avancer(&mut self.journal, 60);
            self.relever();
        }

        fn texte(&mut self, t: &str) {
            self.recevoir(StreamEvent::Token { text: t.into() });
        }

        fn relever(&mut self) {
            let lignes = self.journal.prendre();
            self.ecrit.extend(lignes.iter().map(|l| l.to_string()));
        }

        fn direct(&self) -> Vec<String> {
            let lignes = self.fil.direct(60, 10, "•");
            lignes.iter().map(|l| l.to_string()).collect()
        }

        fn finir(&mut self) {
            self.fil.finir(&mut self.journal, 60);
            self.relever();
        }
    }

    #[test]
    fn une_ligne_finie_part_et_la_suite_reste_en_direct() {
        let mut e = Essai::nouveau();
        e.texte("un **deu");
        assert_eq!(e.direct(), ["  un **deu"]);
        e.texte("x**\ntrois");
        assert_eq!(e.ecrit, ["  un deux"]);
        assert_eq!(e.direct(), ["  trois"]);
        e.finir();
        assert_eq!(e.ecrit, ["  un deux", "  trois"]);
        assert_eq!(e.fil.reponse, "un **deux**\ntrois\n");
    }

    #[test]
    fn le_retrait_d_une_ligne_arrive_au_fil_de_l_eau_est_garde() {
        let mut e = Essai::nouveau();
        for t in ["- un\n", "  ", "- <b>\n", "\n```\n", "    x <", " 2\n```\n"] {
            e.texte(t);
        }
        assert_eq!(e.ecrit, ["  • un", "    • <b>", "", "        x < 2"]);
    }

    #[test]
    fn la_reflexion_ne_se_melange_pas_a_la_reponse() {
        let mut e = Essai::nouveau();
        e.texte("<thi");
        assert!(e.direct().is_empty());
        e.texte("nk>je me demande");
        assert_eq!(e.fil.activite(), "Réfléchit");
        assert_eq!(e.direct(), ["  je me demande"]);
        e.texte("\nsuite</think>\n\nBonjour");
        e.finir();
        assert_eq!(e.ecrit, ["  Bonjour"]);
        assert!(matches!(&e.fil.traces[0], Trace::Reflexion(r) if r.texte.contains("suite")));
    }

    #[test]
    fn le_texte_s_ecrit_avant_l_outil_qui_le_suit() {
        let mut e = Essai::nouveau();
        e.texte("Je regarde.");
        e.recevoir(StreamEvent::ToolCall {
            call_id: "1".into(),
            tool: "run_command".into(),
            args: json!({"command":"npm i"}),
        });
        e.recevoir(StreamEvent::ToolOutput {
            call_id: "1".into(),
            text: "10 %".into(),
        });
        e.recevoir(StreamEvent::ToolOutput {
            call_id: "1".into(),
            text: "\r50 %".into(),
        });
        assert_eq!(e.ecrit, ["  Je regarde."]);
        assert_eq!(e.direct(), ["• Exécute   npm i  0 s", "    50 %"]);
        e.recevoir(StreamEvent::ToolResult {
            call_id: "1".into(),
            ok: true,
            output: "[exit 0]\najouté".into(),
        });
        e.texte("Fini.");
        e.finir();
        assert_eq!(
            e.ecrit,
            [
                "  Je regarde.",
                "",
                "• Exécuté   npm i",
                "    ajouté",
                "",
                "  Fini."
            ]
        );
    }

    #[test]
    fn un_arret_ne_laisse_aucun_outil_en_suspens() {
        let mut e = Essai::nouveau();
        e.recevoir(StreamEvent::ToolCall {
            call_id: "1".into(),
            tool: "read_file".into(),
            args: json!({"path":"a"}),
        });
        e.finir();
        assert_eq!(
            e.ecrit,
            ["× Lu        a  échec", "    Arrêté avant la fin."]
        );
    }

    #[test]
    fn un_fichier_qui_s_ecrit_donne_signe_de_vie() {
        let mut e = Essai::nouveau();
        e.recevoir(StreamEvent::ToolDraft {
            index: 0,
            tool: "write_file".into(),
            path: Some("src/a.rs".into()),
            chars: 1240,
            tail: "fn a() {\n  1".into(),
        });
        assert_eq!(e.fil.activite(), "Rédige · 1 240 caractères");
        assert_eq!(
            e.direct(),
            ["• Rédige    src/a.rs", "    fn a() {", "      1"]
        );
    }
}
