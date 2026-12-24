//! Ce que les tâches rapportent, et ce que l'écran en fait.

use super::dialogue::{Accord, Dialogue, Objet};
use super::fil::{apercu_de, Fil};
use super::journal::{Genre, Journal};
use super::menu::{Menu, Sujet};
use super::objectif::{Suite, Verdict};
use super::outils::{avis, Ouverte};
use super::reprise;
use super::service::{self, Nouvelle, Reprise};
use super::style::{accent, doux, style_doux};
use super::texte::{duree, paragraphe, pluriel};
use super::vues::{Suivie, Vue};
use super::{App, CommandeSuivie};
use locaryn_events::StreamEvent;
use locaryn_sdk::conversation::{CommandeOuverte, Contexte, Question};
use ratatui::text::Line;
use std::time::{Duration, Instant};

/// Une réponse plus longue dit combien de temps elle a pris.
const LONGUE: Duration = Duration::from_secs(20);

impl App {
    pub(super) fn apprendre(&mut self, n: Nouvelle) {
        match n {
            Nouvelle::Flux { tour, evenement } if tour == self.tour => self.recevoir(evenement),
            Nouvelle::Fin { tour, erreur } if tour == self.tour => self.conclure(erreur),
            Nouvelle::Verdict { tour, verdict } if tour == self.tour => self.poursuivre(verdict),
            Nouvelle::Flux { .. } | Nouvelle::Fin { .. } | Nouvelle::Verdict { .. } => {}
            Nouvelle::Session(id) => {
                self.session = Some(id);
                self.situer();
            }
            Nouvelle::Questions(q) => self.poser_les_questions(q),
            Nouvelle::Moteur(m) => self.moteur = m,
            Nouvelle::Modele(m) => self.connaitre_le_modele(m),
            Nouvelle::Contexte(c) => self.contexte = Some(c),
            Nouvelle::Permission(p) => self.permission = Some(p),
            Nouvelle::Menu(sujet, entrees) => {
                self.menu = Some(Menu::nouveau(sujet, entrees, self.saisie.texte()));
            }
            Nouvelle::Fichiers(f) => self.connaitre_les_fichiers(f),
            Nouvelle::Reprise(r) => self.installer(*r),
            Nouvelle::NonRemis { id, raison } => self.garder_pour_la_fin(&id, &raison),
            Nouvelle::Retires(textes) => self.renvoyer(textes),
            Nouvelle::Anciens(textes) => self.saisie.retenir_avant(textes),
            Nouvelle::Avis { texte, grave } => self.noter(&texte, grave),
            autre => self.apprendre_du_fond(autre),
        }
    }

    fn apprendre_du_fond(&mut self, n: Nouvelle) {
        match n {
            Nouvelle::Telechargement(a) => {
                let depuis = self.avancement.take().map(|(_, d)| d);
                self.avancement = a.map(|a| (a, depuis.unwrap_or_else(Instant::now)));
            }
            Nouvelle::Compresse(fait) => self.finir_la_compression(fait),
            Nouvelle::Commande { session, etat } => self.situer_la_commande(&session, etat),
            Nouvelle::EnDirect(d) => self.directs = d,
            Nouvelle::Equipe(e) => self.connaitre_l_equipe(e),
            Nouvelle::Suivi { session, evenement } => self.suivre_l_autre(&session, evenement),
            _ => {}
        }
    }

    /// Une ligne dans l'historique : grave en rouge, sinon grise.
    pub(super) fn noter(&mut self, texte: &str, grave: bool) {
        let place = self.place();
        let lignes = match grave {
            true => avis(texte, true, place),
            false => paragraphe(texte, place, 2, style_doux()),
        };
        self.journal.poser(Genre::Note, lignes);
    }

    fn recevoir(&mut self, e: StreamEvent) {
        let place = self.place();
        match &e {
            StreamEvent::ToolApproval { .. } => {
                if let Some(a) = Accord::lire(&e, None) {
                    self.demander_l_accord(a);
                }
            }
            StreamEvent::ToolResult { call_id, .. } => {
                self.clore_l_accord(call_id);
                self.equipe.clear();
            }
            StreamEvent::MailRead { ids } => self.montrer_les_lus(ids),
            StreamEvent::Timings {
                generation_tokens_per_sec,
                ..
            } => self.vitesse = Some(*generation_tokens_per_sec).filter(|v| *v > 0.0),
            StreamEvent::ContextUsage { window, parts, .. } => {
                self.contexte = Some(Contexte {
                    used: parts.iter().map(|p| p.tokens).sum(),
                    window: Some(*window),
                    parts: Some(parts.clone()),
                    ..self.contexte.take().unwrap_or_default()
                });
            }
            _ => {}
        }
        if let Some(fil) = &mut self.reponse {
            fil.evenement(e, &mut self.journal, place);
            fil.avancer(&mut self.journal, place);
        }
        self.recueillir_les_traces();
    }

    /// Passer les outils finis à la vue détaillée, et retenir les commandes
    /// que le modèle laisse ouvertes.
    fn recueillir_les_traces(&mut self) {
        let Some(fil) = &mut self.reponse else {
            return;
        };
        for trace in fil.traces.drain(..) {
            if let super::fil::Trace::Outil(o) = &trace {
                if let Some(c) = o.commande() {
                    let session = o.args["session"].as_str().map(str::to_string);
                    let nom = super::outils::cible(&o.nom, &o.args);
                    retenir_la_commande(&mut self.commandes, c.ouverte, session, nom);
                }
            }
            self.traces.push(trace);
        }
    }

    /// Sans modèle, dire au premier regard comment en avoir un, plutôt qu'à la
    /// première réponse qui ne vient pas.
    fn connaitre_le_modele(&mut self, m: Option<String>) {
        self.modele = m;
        if self.modele.is_none() && !std::mem::replace(&mut self.conseille, true) {
            self.lancer(service::conseiller_un_modele);
        }
    }

    /// Montrer une demande d'accord, ou l'accorder d'avance avec `--yes`.
    pub(super) fn demander_l_accord(&mut self, a: Accord) {
        if self.accepte && a.hors_projet.is_none() {
            return self.accorder(a, Some("once"));
        }
        self.dialogues.push_back(Dialogue::accord(a));
    }

    /// Une demande tranchée ailleurs, ou trop tard, ne reste pas à l'écran.
    fn clore_l_accord(&mut self, call_id: &str) {
        self.dialogues
            .retain(|d| !matches!(&d.objet, Objet::Accord(a) if a.call_id == call_id));
    }

    fn poser_les_questions(&mut self, questions: Vec<Question>) {
        let miennes: Vec<Question> = questions
            .into_iter()
            .filter(|q| q.session_id.is_some() && q.session_id == self.session)
            .collect();
        let encore = |id: &str| miennes.iter().any(|q| q.id == id);
        self.dialogues
            .retain(|d| !matches!(&d.objet, Objet::Question(q) if !encore(&q.id)));
        for q in miennes {
            let connue = |d: &Dialogue| matches!(&d.objet, Objet::Question(d) if d.id == q.id);
            if !self.dialogues.iter().any(connue) {
                self.dialogues.push_back(Dialogue::question(q));
            }
        }
    }

    /// Le modèle vient de lire des messages en attente : ils entrent dans la
    /// conversation.
    fn montrer_les_lus(&mut self, ids: &[String]) {
        let place = self.place();
        let (lus, reste) = std::mem::take(&mut self.file)
            .into_iter()
            .partition(|m| ids.contains(&m.id));
        self.file = reste;
        for m in lus {
            self.journal
                .poser(Genre::Personne, reprise::demande(&m.texte, place));
        }
    }

    fn conclure(&mut self, erreur: Option<String>) {
        let place = self.place();
        self.tache = None;
        self.dialogues.clear();
        self.equipe.clear();
        let Some(mut fil) = self.reponse.take() else {
            return;
        };
        fil.finir(&mut self.journal, place);
        let (temps, texte) = (fil.debut.elapsed(), std::mem::take(&mut fil.reponse));
        self.reponse = Some(fil);
        self.recueillir_les_traces();
        self.reponse = None;
        if temps >= LONGUE && erreur.is_none() {
            self.noter(&format!("Terminé en {}.", duree(temps)), false);
        }
        self.situer();
        if let Some(e) = erreur {
            self.objectif = None;
            self.noter(&e, true);
        }
        if !self.file.is_empty() {
            return self.reprendre_la_file();
        }
        if let Some(o) = &self.objectif {
            self.juge = Some(Instant::now());
            let (texte_but, tour) = (o.texte.clone(), self.tour);
            self.lancer(|p, fil| service::juger(p, texte_but, texte, tour, fil));
        }
    }

    fn poursuivre(&mut self, verdict: Verdict) {
        self.juge = None;
        let Some(objectif) = &mut self.objectif else {
            return;
        };
        match objectif.suite(verdict) {
            Suite::Atteint => {
                self.objectif = None;
                let ligne = Line::from(vec![accent("• "), doux("Objectif atteint.")]);
                self.journal.poser(Genre::Note, vec![ligne]);
            }
            Suite::Abandonner { raison } => {
                self.objectif = None;
                self.noter(&raison, true);
            }
            Suite::Relancer { reste, message } => {
                self.noter(&format!("Il reste : {reste}"), false);
                self.parler(message);
            }
        }
    }

    /// Le modèle ne lira pas ce message en route : il partira après la réponse.
    fn garder_pour_la_fin(&mut self, id: &str, raison: &str) {
        if let Some(m) = self.file.iter_mut().find(|m| m.id == id) {
            m.remis = false;
        }
        self.noter(&format!("Message non remis au modèle : {raison}"), true);
    }

    fn renvoyer(&mut self, textes: Vec<String>) {
        if textes.is_empty() {
            return;
        }
        let texte = textes.join("\n\n");
        match self.reponse.is_some() || self.arretee {
            // La personne a arrêté : son message lui revient.
            true => self.rendre_a_la_saisie(&texte),
            false => self.envoyer(&texte),
        }
        self.arretee = false;
    }

    fn rendre_a_la_saisie(&mut self, texte: &str) {
        let tape = self.saisie.contenu();
        let tout = match tape.is_empty() {
            true => texte.to_string(),
            false => format!("{texte}\n{tape}"),
        };
        self.saisie.prendre();
        self.saisie.coller(&tout);
    }

    fn connaitre_les_fichiers(&mut self, fichiers: Vec<String>) {
        if fichiers == self.fichiers {
            return;
        }
        self.fichiers = fichiers;
        if self
            .menu
            .as_ref()
            .is_some_and(|m| m.sujet == Sujet::Fichiers)
        {
            self.menu = None;
            self.suivre_la_saisie();
        }
    }

    /// Se placer dans une conversation relue.
    pub(super) fn installer(&mut self, r: Reprise) {
        let place = self.place();
        self.repartir();
        self.session = Some(r.session.id.to_string());
        if r.permission.is_some() {
            self.permission = r.permission;
        }
        let titre = r.session.title.as_deref().unwrap_or("Sans titre");
        self.noter(&format!("Conversation reprise : {titre}"), false);
        reprise::remontrer(&r.messages, &mut self.journal, place);
        self.saisie.retenir_avant(reprise::demandes(&r.messages));
        self.situer();
        if let Some(flux) = r.flux {
            self.reponse = Some(Fil::nouveau(self.montrer_reflexion));
            let tour = self.tour;
            self.tache = Some(self.lancer(|_, fil| service::suivre(flux, tour, fil)));
        }
    }

    fn finir_la_compression(&mut self, fait: Result<u64, String>) {
        self.compression = None;
        match fait {
            Ok(n) => {
                let n = pluriel(usize::try_from(n).unwrap_or(usize::MAX), "message");
                self.noter(&format!("{n} remplacés par un résumé."), false);
            }
            Err(e) => self.noter(&e, false),
        }
        self.situer();
    }

    fn situer_la_commande(&mut self, session: &str, etat: Option<CommandeOuverte>) {
        let vivante = etat.as_ref().filter(|e| e.state != "exited");
        match vivante {
            Some(e) => {
                let attend = e.state == "waiting";
                self.commandes
                    .iter_mut()
                    .filter(|c| c.session == session)
                    .for_each(|c| c.attend = attend);
            }
            None => self.commandes.retain(|c| c.session != session),
        }
        if let Some(Vue::Commande {
            session: s,
            etat: e,
            lue,
            ..
        }) = &mut self.vue
        {
            if s == session {
                // Le dernier écran d'une commande finie reste lisible.
                if etat.is_some() || e.is_none() {
                    *e = etat;
                } else if let Some(e) = e.as_mut().filter(|e| e.state != "exited") {
                    e.state = "exited".into();
                    e.code = None;
                }
                *lue = true;
            }
        }
    }

    pub(super) fn observer(&mut self, session: String, titre: String) {
        self.vue = Some(Vue::Conversation(Box::new(Suivie {
            session: session.clone(),
            titre: apercu_de(&titre, 60),
            fil: Fil::nouveau(false),
            journal: Journal::default(),
            lignes: Vec::new(),
            finie: false,
        })));
        self.observation = Some(self.lancer(|p, fil| service::observer(p, session, fil)));
    }

    fn suivre_l_autre(&mut self, session: &str, e: Option<StreamEvent>) {
        let place = self.place();
        let Some(Vue::Conversation(s)) = &mut self.vue else {
            return;
        };
        if s.session != session {
            return;
        }
        match e {
            Some(e) => {
                s.fil.evenement(e, &mut s.journal, place);
                s.fil.avancer(&mut s.journal, place);
            }
            None => {
                s.fil.finir(&mut s.journal, place);
                s.finie = true;
            }
        }
        s.lignes.extend(s.journal.prendre());
    }
}

/// Tenir à jour la liste des commandes ouvertes d'après un compte rendu.
fn retenir_la_commande(
    commandes: &mut Vec<CommandeSuivie>,
    ouverte: Option<(Ouverte, String)>,
    session: Option<String>,
    commande: String,
) {
    let Some((etat, id)) = ouverte else {
        // Finie : elle quitte la liste.
        if let Some(s) = session {
            commandes.retain(|c| c.session != s);
        }
        return;
    };
    let attend = etat == Ouverte::Attend;
    match commandes.iter_mut().find(|c| c.session == id) {
        Some(c) => c.attend = attend,
        None => commandes.push(CommandeSuivie {
            session: id,
            commande,
            depuis: Instant::now(),
            attend,
        }),
    }
}
