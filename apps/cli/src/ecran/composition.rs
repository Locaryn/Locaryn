//! Ce que montre le bas de l'écran : la réponse qui s'écrit, l'activité, les
//! messages en attente, puis la saisie, une liste ou une question.

use super::equipe;
use super::journal::Genre;
use super::saisie::invite;
use super::service::Moteur;
use super::style::{accent, alerte, doux, simple};
use super::texte::{couper_ligne, duree, ligne_partagee, tronquer, tronquer_chemin};
use super::vues::{Activite, Cle, Contenu};
use super::zone::{Curseur, Image};
use super::App;
use locaryn_shared_types::TrustLevel;
use ratatui::text::{Line, Span};
use std::time::{Duration, Instant};

/// Le signe de vie : un point qui respire.
const SOUFFLE: [&str; 4] = ["·", "•", "●", "•"];
/// Rangs de la saisie au plus.
const SAISIE_MAX: usize = 8;
/// Longueur d'une barre d'avancement.
const BARRE: usize = 20;
/// Sans réponse du modèle, on dit ce qui se passe après ce temps.
const PATIENCE: Duration = Duration::from_secs(1);

/// Le nom d'une permission, comme dans les autres interfaces.
pub fn nom_de_permission(p: TrustLevel) -> &'static str {
    match p {
        TrustLevel::Sandbox => "Aperçu seul",
        TrustLevel::Untrusted => "Prudent",
        TrustLevel::Trusted => "Confiance",
        TrustLevel::Autonomous => "Autonome",
        TrustLevel::Unrestricted => "Tout autoriser",
    }
}

fn souffle(depuis: Instant) -> &'static str {
    let pas = depuis.elapsed().as_millis() / super::BATTEMENT.as_millis();
    SOUFFLE[(pas % SOUFFLE.len() as u128) as usize]
}

impl App {
    /// La réponse qui s'écrit, puis ce qui tient au bas de la fenêtre :
    /// l'activité et la saisie.
    pub(super) fn composer(&mut self) -> Image {
        let place = self.place();
        let (pied, curseur) = self.pied(place);
        let mut bas = vec![Line::default()];
        let activite = self.lignes_d_activite(place);
        if !activite.is_empty() {
            bas.extend(activite);
            bas.push(Line::default());
        }
        let depuis = bas.len();
        bas.extend(pied);
        let curseur = curseur.map(|(r, c)| (r + depuis, c));
        let (bas, curseur) = borner(bas, curseur, self.rangs);
        // Une ligne au moins reste à la conversation.
        let libre = self
            .rangs
            .saturating_sub(bas.len() + 2)
            .min(self.rangs * 2 / 3);
        Image {
            direct: self.en_direct(place, libre),
            bas,
            curseur,
        }
    }

    /// Ce que le modèle écrit en ce moment.
    fn en_direct(&self, place: usize, libre: usize) -> Vec<Line<'static>> {
        let Some(fil) = &self.reponse else {
            return Vec::new();
        };
        let direct = fil.direct(place, libre, souffle(fil.debut));
        if direct.is_empty() {
            return direct;
        }
        let mut lignes = Vec::new();
        if self.journal.ecart(fil.genre_direct()) {
            lignes.push(Line::default());
        }
        lignes.extend(direct);
        lignes
    }

    fn lignes_d_activite(&self, place: usize) -> Vec<Line<'static>> {
        let mut lignes = Vec::new();
        if let Some((quoi, depuis)) = self.activite() {
            let texte = vec![accent(format!("{} ", souffle(depuis))), simple(quoi)];
            let mut texte = texte;
            texte.push(doux(format!("  {}", duree(depuis.elapsed()))));
            texte.push(doux("  Échap arrête"));
            lignes.push(couper_ligne(texte, place));
        }
        if let Some(fil) = &self.reponse {
            lignes.extend(equipe::lignes(&self.equipe, souffle(fil.debut), place));
        }
        if let Some(o) = &self.objectif {
            let but = format!("  {}  {}", o.etat(), tronquer(&o.texte, place / 2));
            lignes.push(couper_ligne(vec![doux(but)], place));
        }
        lignes.extend(self.lignes_de_fond(place));
        for m in &self.file {
            let texte = tronquer(&m.texte.replace('\n', " "), place.saturating_sub(16));
            lignes.push(Line::from(doux(format!("  en attente  {texte}"))));
        }
        lignes
    }

    /// Ce que fait le modèle, et depuis quand.
    fn activite(&self) -> Option<(String, Instant)> {
        if let Some(depuis) = self.juge {
            return Some(("Vérifie l'objectif".into(), depuis));
        }
        let fil = self.reponse.as_ref()?;
        let quoi = if !self.dialogues.is_empty() {
            "Attend votre réponse".to_string()
        } else if fil.recu || fil.debut.elapsed() < PATIENCE {
            fil.activite()
        } else {
            match self.moteur {
                Moteur::Charge => "Charge le modèle".into(),
                Moteur::Pret => fil.activite(),
                Moteur::Inconnu => "Attend le modèle".into(),
            }
        };
        Some((quoi, fil.debut))
    }

    /// Les tâches de fond : une ligne chacune.
    fn lignes_de_fond(&self, place: usize) -> Vec<Line<'static>> {
        let mut lignes = Vec::new();
        if let Some(depuis) = self.compression {
            let texte = format!("Résume les échanges anciens  {}", duree(depuis.elapsed()));
            lignes.push(Line::from(vec![
                accent(format!("{} ", souffle(depuis))),
                doux(texte),
            ]));
        }
        if let Some((a, depuis)) = &self.avancement {
            let mut ligne = vec![accent(format!("{} ", souffle(*depuis)))];
            ligne.push(simple(format!("{}  ", tronquer(&a.nom, place / 3))));
            if let Some(total) = a.total.filter(|t| *t > 0) {
                ligne.extend(barre(a.recu, total));
            }
            let dit = [a.etape.clone(), a.compte(), Some(duree(depuis.elapsed()))];
            let dit: Vec<String> = dit.into_iter().flatten().collect();
            ligne.push(doux(dit.join("  ")));
            lignes.push(couper_ligne(ligne, place));
        }
        for c in &self.commandes {
            let etat = match c.attend {
                true => alerte("attend une réponse  Ctrl+T pour répondre"),
                false => doux(format!("en arrière-plan  {}", duree(c.depuis.elapsed()))),
            };
            let reste = place.saturating_sub(5 + etat.width()).min(place / 2);
            let nom = tronquer(&c.commande, reste);
            lignes.push(couper_ligne(
                vec![
                    accent(format!("{} ", souffle(c.depuis))),
                    simple(format!("{nom}  ")),
                    etat,
                ],
                place,
            ));
        }
        lignes
    }

    /// La saisie et ce qui l'entoure, ou la question qui prend sa place.
    fn pied(&mut self, place: usize) -> (Vec<Line<'static>>, Curseur) {
        let trait_ = || Line::from(doux("─".repeat(place)));
        let rendu = self.saisie.rendu(
            place.saturating_sub(2),
            SAISIE_MAX.min(self.rangs / 3).max(1),
        );
        // Tout s'ouvre vers le haut : le cadre où l'on écrit ne bouge pas.
        let mut lignes = Vec::new();
        let mut reponse = None;
        if let Some(d) = self.dialogues.front() {
            let libre = self.rangs.saturating_sub(rendu.lignes.len() + 5);
            let (corps, curseur) = d.lignes(place, libre);
            lignes.push(trait_());
            lignes.extend(corps);
            reponse = Some(curseur.map(|(r, c)| (r + 1, c)));
        } else if let Some(m) = &self.menu {
            lignes = m.lignes(place, self.rangs / 2);
        }
        lignes.push(trait_());
        let depuis = lignes.len();
        for (i, l) in rendu.lignes.into_iter().enumerate() {
            let mut spans = vec![if i == 0 { accent("› ") } else { simple("  ") }];
            if self.saisie.vide() {
                spans.extend(invite(self.invite()).spans);
            }
            spans.extend(l.spans);
            lignes.push(couper_ligne(spans, place));
        }
        lignes.push(trait_());
        lignes.push(self.ligne_d_etat(place));
        let (rang, colonne) = rendu.curseur;
        let ici = Some((rang + depuis, colonne + 2));
        (lignes, reponse.unwrap_or(ici))
    }

    fn invite(&self) -> &'static str {
        use super::menu::Sujet;
        if !self.dialogues.is_empty() {
            return "Répondez d'abord ci-dessus";
        }
        match self.menu.as_ref().map(|m| m.sujet) {
            Some(Sujet::Conversations) => "Chercher une conversation",
            Some(Sujet::Modeles) => "Chercher un modèle",
            Some(Sujet::Permissions) => "Choisir une permission",
            _ if self.reponse.is_some() => "Ajouter une précision, sans attendre la fin",
            _ => "Écrivez votre demande",
        }
    }

    fn ligne_d_etat(&self, place: usize) -> Line<'static> {
        if let Some((message, _)) = &self.message {
            return couper_ligne(vec![simple("  "), alerte(message.clone())], place);
        }
        let mut dit = vec![self.nom_du_modele()];
        if let Some(p) = self.permission.filter(|_| self.agentic) {
            dit.push(nom_de_permission(p).to_string());
        }
        if self.accepte {
            dit.push("accepte les outils".into());
        }
        if let Some((utilise, fenetre)) = self.occupation() {
            dit.push(format!(
                "contexte {} %",
                (utilise * 100).div_ceil(fenetre).min(100)
            ));
        }
        if let Some(v) = self.vitesse {
            dit.push(format!("{v:.0} jetons/s"));
        }
        let gauche = vec![doux(format!("  {}", dit.join("  ·  ")))];
        ligne_partagee(gauche, vec![doux("? aide")], place)
    }

    pub(super) fn nom_du_modele(&self) -> String {
        self.modele.as_deref().map_or_else(
            || "aucun modèle choisi".to_string(),
            |m| tronquer(&super::service::nom_de_modele(m), 32),
        )
    }

    /// Jetons utilisés et taille de la fenêtre, quand elle est connue.
    pub(super) fn occupation(&self) -> Option<(u64, u64)> {
        let c = self.contexte.as_ref()?;
        c.window
            .filter(|f| *f > 0 && c.used > 0)
            .map(|f| (c.used, f))
    }

    /// La vue ouverte, qui occupe toute la fenêtre.
    pub(super) fn composer_la_vue(&self) -> Image {
        let activites = self.activites();
        let contenu = self.contenu(&activites);
        let Some(vue) = &self.vue else {
            return Image::default();
        };
        let (mut bas, curseur) = vue.lignes(&contenu, self.place(), self.rangs);
        bas.resize(self.rangs, Line::default());
        Image {
            direct: Vec::new(),
            bas,
            curseur,
        }
    }

    pub(super) fn contenu<'a>(&'a self, activites: &'a [Activite]) -> Contenu<'a> {
        Contenu {
            traces: &self.traces,
            outils: self.reponse.as_ref().map_or(&[], |f| f.outils()),
            activites,
            point: self.reponse.as_ref().map_or("•", |f| souffle(f.debut)),
        }
    }

    /// Tout ce qui tourne, pour la vue « En cours ».
    pub(super) fn activites(&self) -> Vec<Activite> {
        let mut liste = Vec::new();
        for o in self.reponse.iter().flat_map(|f| f.outils()) {
            liste.push(Activite {
                cle: Cle::Outil(o.id.clone()),
                titre: super::outils::cible(&o.nom, &o.args),
                etat: "outil en cours".into(),
                depuis: Some(o.temps()),
                attend: false,
            });
        }
        liste.extend(equipe::activites(&self.equipe));
        for c in &self.commandes {
            let etat = if c.attend {
                "attend une réponse"
            } else {
                "en arrière-plan"
            };
            liste.push(Activite {
                cle: Cle::Commande(c.session.clone()),
                titre: c.commande.clone(),
                etat: etat.into(),
                depuis: Some(c.depuis.elapsed()),
                attend: c.attend,
            });
        }
        if let Some((a, depuis)) = &self.avancement {
            liste.push(Activite {
                cle: Cle::Simple,
                titre: a.nom.clone(),
                etat: a.compte().or_else(|| a.etape.clone()).unwrap_or_default(),
                depuis: Some(depuis.elapsed()),
                attend: false,
            });
        }
        for (id, titre) in &self.directs {
            liste.push(Activite {
                cle: Cle::Conversation(id.clone()),
                titre: titre.clone(),
                etat: "une réponse s'y écrit".into(),
                depuis: None,
                attend: false,
            });
        }
        liste
    }

    /// L'accueil : qui, où, avec quoi.
    pub(super) fn accueil(&mut self) {
        let place = self.place();
        let ou = match self.agentic {
            true => tronquer_chemin(&self.dossier, place.saturating_sub(2)),
            false => "Conversation simple, sans accès à vos fichiers".to_string(),
        };
        let titre: Vec<Span<'static>> = vec![
            simple("  "),
            super::style::gras("Locaryn"),
            doux(format!("  {}", env!("CARGO_PKG_VERSION"))),
        ];
        let lignes = vec![
            Line::from(titre),
            Line::from(doux(format!("  {ou}"))),
            Line::from(doux("  / commandes   @ fichiers   ? aide")),
        ];
        self.journal.poser(Genre::Accueil, lignes);
    }
}

/// Une barre pleine jusqu'à la part reçue.
fn barre(recu: u64, total: u64) -> Vec<Span<'static>> {
    let part = recu.min(total) as f64 / total as f64;
    let plein = (part * BARRE as f64).round() as usize;
    vec![
        accent("━".repeat(plein)),
        doux("─".repeat(BARRE - plein)),
        doux(format!("  {:.0} %  ", part * 100.0)),
    ]
}

/// Garder le bas quand tout ne tient pas : c'est là qu'on écrit.
fn borner(
    mut lignes: Vec<Line<'static>>,
    curseur: Curseur,
    rangs: usize,
) -> (Vec<Line<'static>>, Curseur) {
    let trop = lignes.len().saturating_sub(rangs.max(1));
    let lignes = lignes.split_off(trop);
    (lignes, curseur.map(|(r, c)| (r.saturating_sub(trop), c)))
}

#[cfg(test)]
mod tests {
    use super::super::dialogue::{Accord, Dialogue};
    use super::super::menu::Sujet;
    use super::super::zone::{Taille, Zone};
    use super::*;
    use crate::ecran::essai::{application, Fenetre};

    fn peindre(app: &mut App, zone: &mut Zone, fenetre: &mut Fenetre) -> Vec<String> {
        let mut octets = Vec::new();
        let histoire = app.journal.prendre();
        zone.peindre(&mut octets, histoire, app.composer())
            .expect("écriture en mémoire");
        fenetre.ecrire(&octets);
        fenetre.montre()
    }

    /// Le cadre du bas pendant une question : seule l'invite change.
    fn lancement_occupe(lancement: &[String]) -> Vec<String> {
        let mut bas = lancement[lancement.len() - 4..].to_vec();
        bas[1] = "› Répondez d'abord ci-dessus".into();
        bas
    }

    /// La saisie et la ligne d'état occupent les derniers rangs, quoi qu'il
    /// s'ouvre au-dessus, et l'accueil reste en haut.
    #[test]
    fn la_saisie_reste_au_bas_de_la_fenetre() {
        for (colonnes, rangs) in [(80, 24), (120, 35), (200, 50)] {
            let (mut app, _) = application(colonnes, rangs);
            app.accueil();
            let mut zone = Zone::vide(Taille { colonnes, rangs });
            let mut fenetre = Fenetre::nouvelle(colonnes, rangs);
            let lancement = peindre(&mut app, &mut zone, &mut fenetre);
            assert!(lancement[0].starts_with("  Locaryn"));
            assert!(lancement[rangs - 4].starts_with("───"));
            assert_eq!(lancement[rangs - 3], "› Écrivez votre demande");
            assert!(lancement[rangs - 2].starts_with("───"));
            assert!(lancement[rangs - 1].ends_with("? aide"));

            app.saisie.inserer("un\ndeux\ntrois");
            let haute = peindre(&mut app, &mut zone, &mut fenetre);
            assert_eq!(haute[rangs - 5..rangs - 2], ["› un", "  deux", "  trois"]);
            assert_eq!(haute[rangs - 1], lancement[rangs - 1]);

            app.saisie.remplacer("/");
            app.montrer_la_liste(Sujet::Commandes, "");
            assert!(app.menu.is_some());
            let liste = peindre(&mut app, &mut zone, &mut fenetre);
            assert_eq!(liste[rangs - 3], "› /");
            assert_eq!(liste[rangs - 1], lancement[rangs - 1]);
            assert!(liste.iter().any(|l| l.contains("/aide")));

            app.menu = None;
            app.saisie.remplacer("");
            app.dialogues.push_back(Dialogue::accord(Accord {
                call_id: "1".into(),
                tool: "run_command".into(),
                args: serde_json::json!({"command": "npm test"}),
                reason: String::new(),
                is_remote: false,
                installation: false,
                hors_projet: None,
                de: None,
            }));
            let question = peindre(&mut app, &mut zone, &mut fenetre);
            assert_eq!(question[rangs - 4..], lancement_occupe(&lancement));
            assert_eq!(question[0], lancement[0]);
            assert!(question.iter().any(|l| l == "    npm test"));

            app.dialogues.clear();
            assert_eq!(peindre(&mut app, &mut zone, &mut fenetre), lancement);
        }
    }
}
