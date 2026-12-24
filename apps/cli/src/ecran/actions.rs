//! Ce que l'application fait à la demande : envoyer, arrêter, et les
//! commandes `/`.

use super::commandes::{self, Commande};
use super::composition::nom_de_permission;
use super::fil::Fil;
use super::journal::{Genre, Journal};
use super::menu::{Entree, Menu, Sujet};
use super::objectif::Objectif;
use super::reprise;
use super::service::{self, Lieu, Moteur};
use super::style::{doux, simple};
use super::texte::{ligne_partagee, nombre};
use super::vues::Vue;
use super::{App, Depart, EnFile};
use locaryn_shared_types::TrustLevel;
use ratatui::text::Line;
use std::time::Instant;

/// Les permissions, de la plus fermée à la plus ouverte.
const PERMISSIONS: [(TrustLevel, &str); 5] = [
    (
        TrustLevel::Sandbox,
        "Lecture seule : toute écriture et toute commande sont refusées",
    ),
    (
        TrustLevel::Untrusted,
        "Chaque fichier, commande ou outil demande votre accord",
    ),
    (
        TrustLevel::Trusted,
        "Les lectures passent ; écrire et exécuter demandent",
    ),
    (
        TrustLevel::Autonomous,
        "Tout passe sur cet ordinateur, sauf installer quelque chose",
    ),
    (
        TrustLevel::Unrestricted,
        "Aucune question, jamais : installations comprises",
    ),
];

impl App {
    /// Le premier écran.
    pub(super) fn commencer(&mut self, depart: Depart) {
        self.accueil();
        let projet = self.projet.clone();
        self.lancer(|p, fil| service::anciens(p, projet, fil));
        self.lancer(|p, fil| service::situer(p, None, fil));
        self.permission = depart.permission;
        if let Some(r) = depart.reprise {
            self.installer(r);
        }
        if let Some(m) = depart.message {
            self.envoyer(&m);
        }
    }

    /// Relire modèle, permission et fenêtre.
    pub(super) fn situer(&mut self) {
        let session = self.session.clone();
        self.lancer(|p, fil| service::situer(p, session, fil));
    }

    /// Envoyer un message de la personne.
    pub(super) fn envoyer(&mut self, texte: &str) {
        let place = self.place();
        self.journal
            .poser(Genre::Personne, reprise::demande(texte, place));
        self.parler(texte.to_string());
    }

    /// Envoyer au modèle, sans rien montrer comme venant de la personne.
    pub(super) fn parler(&mut self, texte: String) {
        self.tour += 1;
        self.arretee = false;
        self.moteur = Moteur::default();
        self.vitesse = None;
        self.reponse = Some(Fil::nouveau(self.montrer_reflexion));
        let lieu = Lieu {
            session: self.session.clone(),
            projet: self.projet.clone(),
            permission: self.permission_choisie,
        };
        let tour = self.tour;
        self.tache = Some(self.lancer(|p, fil| service::repondre(p, lieu, texte, tour, fil)));
    }

    /// Un message tapé pendant une réponse : le modèle le lira à sa prochaine
    /// étape, ou il partira à la fin.
    pub(super) fn mettre_en_file(&mut self, texte: &str) {
        let id = format!(
            "terminal-{}-{}-{}",
            std::process::id(),
            self.tour,
            self.file_vue
        );
        self.file_vue += 1;
        // Derrière un message qui part à la fin, le suivant attend aussi.
        let suit = self.file.iter().all(|m| m.remis);
        let session = self.session.clone().filter(|_| suit);
        self.file.push(EnFile {
            id: id.clone(),
            texte: texte.to_string(),
            remis: session.is_some(),
        });
        if let Some(session) = session {
            let texte = texte.to_string();
            self.lancer(|p, fil| service::deposer(p, session, id, texte, fil));
        }
    }

    /// Reprendre ce qui attend encore : le service peut l'avoir lu entre-temps.
    pub(super) fn reprendre_la_file(&mut self) {
        let file = std::mem::take(&mut self.file);
        match self.session.clone() {
            Some(session) => {
                self.lancer(|p, fil| service::retirer(p, session, file, fil));
            }
            None => {
                let textes = file.into_iter().map(|m| m.texte).collect();
                self.apprendre(service::Nouvelle::Retires(textes));
            }
        }
    }

    /// Arrêter la réponse : tout de suite à l'écran, puis au service.
    pub(super) fn arreter(&mut self) {
        self.tour += 1;
        self.objectif = None;
        self.juge = None;
        if let Some(t) = self.tache.take() {
            t.abort();
        }
        let Some(mut fil) = self.reponse.take() else {
            return self.noter("Objectif arrêté.", false);
        };
        let place = self.place();
        self.equipe.clear();
        fil.finir(&mut self.journal, place);
        self.traces.append(&mut fil.traces);
        self.dialogues.clear();
        self.noter("Arrêté.", false);
        if let Some(session) = self.session.clone() {
            self.lancer(|p, fil| service::arreter(p, session, fil));
        }
        if !self.file.is_empty() {
            self.arretee = true;
            self.reprendre_la_file();
        }
    }

    /// Exécuter une commande `/`.
    pub(super) fn executer(&mut self, texte: &str) {
        let (commande, reste) = match commandes::lire(texte) {
            Some(Ok((c, r))) => (c, r.to_string()),
            Some(Err(e)) => return self.signaler(e),
            None => return,
        };
        match commande {
            Commande::Aide => self.vue = Some(Vue::Aide { haut: 0 }),
            Commande::Nouveau => self.nouvelle_conversation(),
            Commande::Reprendre => self.choisir_une_conversation(&reste),
            Commande::Modele => self.commander_le_modele(&reste),
            Commande::Permissions => self.montrer_les_permissions(),
            Commande::Objectif => self.viser(&reste),
            Commande::EnCours => self.ouvrir_en_cours(),
            Commande::Details => self.vue = Some(Vue::details()),
            Commande::Reflexion => self.basculer_la_reflexion(),
            Commande::Contexte => self.dire_le_contexte(),
            Commande::Compresser => self.compresser(),
            Commande::Etat => self.dire_l_etat(),
            Commande::Effacer => self.tourner_la_page(),
            Commande::Quitter => self.fini = true,
        }
    }

    /// Oublier ce qui appartenait à la conversation quittée.
    pub(super) fn repartir(&mut self) {
        if self.reponse.is_some() {
            self.arreter();
        }
        self.tour += 1;
        self.session = None;
        self.contexte = None;
        self.vitesse = None;
        self.traces.clear();
        self.commandes.clear();
        self.file.clear();
    }

    /// Repartir d'un écran vide, sans ligne vide en tête.
    fn tourner_la_page(&mut self) {
        self.effacement = true;
        self.journal = Journal::default();
    }

    fn nouvelle_conversation(&mut self) {
        self.repartir();
        self.tourner_la_page();
        self.accueil();
    }

    fn choisir_une_conversation(&mut self, filtre: &str) {
        self.saisie.remplacer(filtre);
        let projet = self.projet.clone();
        self.lancer(|p, fil| service::lister_les_conversations(p, projet, fil));
    }

    pub(super) fn reprendre(&mut self, id: &str) {
        let id = id.to_string();
        self.lancer(|p, fil| service::reprendre(p, id, fil));
    }

    /// Sans nom : la liste. Avec : un modèle installé, ou un à télécharger.
    fn commander_le_modele(&mut self, nom: &str) {
        let telechargeable = nom.starts_with("http") || nom.contains(':');
        if telechargeable {
            if self.avancement.is_some() {
                return self.signaler("Un téléchargement est déjà en cours.");
            }
            let nom = nom.to_string();
            self.lancer(|p, fil| service::installer_le_modele(p, nom, fil));
            return;
        }
        self.saisie.remplacer(nom);
        let actif = self.modele.clone();
        self.lancer(|p, fil| service::lister_les_modeles(p, actif, fil));
    }

    pub(super) fn changer_de_modele(&mut self, nom: &str) {
        if self.reponse.is_some() {
            return self.signaler("Attendez la fin de la réponse pour changer de modèle.");
        }
        let nom = nom.to_string();
        self.avancement = Some((service::chargement(&nom), Instant::now()));
        self.lancer(|p, fil| service::charger_le_modele(p, nom, fil));
    }

    fn montrer_les_permissions(&mut self) {
        let entrees = PERMISSIONS
            .iter()
            .map(|(p, detail)| {
                let nom = nom_de_permission(*p);
                Entree::nouvelle(nom, nom, detail)
            })
            .collect();
        self.menu = Some(Menu::nouveau(Sujet::Permissions, entrees, ""));
    }

    pub(super) fn choisir_la_permission(&mut self, nom: &str) {
        let choisie = PERMISSIONS
            .iter()
            .find(|(p, _)| nom_de_permission(*p) == nom);
        if let Some((p, _)) = choisie {
            self.changer_la_permission(*p);
        }
    }

    pub(super) fn changer_la_permission(&mut self, p: TrustLevel) {
        self.permission_choisie = Some(p);
        match self.session.clone() {
            Some(s) => {
                self.lancer(|poste, fil| service::changer_de_permission(poste, s, p, fil));
            }
            // La conversation n'existe pas encore : elle naîtra avec.
            None => self.permission = Some(p),
        }
    }

    fn viser(&mut self, but: &str) {
        if but.is_empty() {
            return self.signaler("Décrivez l'objectif : /objectif les tests passent");
        }
        if self.reponse.is_some() {
            return self.signaler("Une réponse est en cours : arrêtez-la d'abord avec Échap.");
        }
        let objectif = Objectif::nouveau(but);
        let consigne = objectif.consigne();
        let place = self.place();
        self.journal.poser(
            Genre::Personne,
            reprise::demande(&format!("Objectif : {but}"), place),
        );
        self.objectif = Some(objectif);
        self.parler(consigne);
    }

    fn basculer_la_reflexion(&mut self) {
        self.montrer_reflexion = !self.montrer_reflexion;
        if let Some(fil) = &mut self.reponse {
            fil.montrer_reflexion = self.montrer_reflexion;
        }
        self.signaler(match self.montrer_reflexion {
            true => "La réflexion s'affichera en entier.",
            false => "La réflexion ne s'affichera plus que par une ligne.",
        });
    }

    fn compresser(&mut self) {
        let Some(session) = self.session.clone() else {
            return self.signaler("La conversation est vide.");
        };
        if self.reponse.is_some() {
            return self.signaler("Attendez la fin de la réponse pour résumer.");
        }
        self.compression = Some(Instant::now());
        self.lancer(|p, fil| service::compresser(p, session, fil));
    }

    fn dire_le_contexte(&mut self) {
        let Some(c) = self.contexte.clone() else {
            return self.signaler("La conversation est vide.");
        };
        let mut rangs = Vec::new();
        for p in c.parts.iter().flatten() {
            let nom = match p.key.as_str() {
                "system" => "Consignes",
                "tools" => "Outils intégrés",
                "mcp_tools" => "Outils des connecteurs",
                "messages" => "Messages",
                autre => autre,
            };
            rangs.push((nom.to_string(), nombre(p.tokens)));
        }
        let total = match c.window.filter(|f| *f > 0) {
            Some(f) => format!("{} sur {} jetons", nombre(c.used), nombre(f)),
            None => format!("{} jetons", nombre(c.used)),
        };
        rangs.push(("Occupé".into(), total));
        self.poser_un_tableau(&rangs);
    }

    fn dire_l_etat(&mut self) {
        let mut rangs = vec![
            (
                "Service".to_string(),
                self.poste.client.base_url().to_string(),
            ),
            ("Modèle".into(), self.nom_du_modele()),
        ];
        if self.agentic {
            rangs.push(("Dossier".into(), self.dossier.clone()));
            rangs.push((
                "Permission".into(),
                nom_de_permission(self.permission.unwrap_or_default()).into(),
            ));
        }
        if let Some(s) = &self.session {
            rangs.push((
                "Reprendre plus tard".into(),
                format!("locaryn --resume {s}"),
            ));
        }
        self.poser_un_tableau(&rangs);
    }

    fn poser_un_tableau(&mut self, rangs: &[(String, String)]) {
        let place = self.place();
        let large = rangs
            .iter()
            .map(|(n, _)| super::texte::largeur(n))
            .max()
            .unwrap_or(0)
            + 4;
        let lignes: Vec<Line<'static>> = rangs
            .iter()
            .map(|(nom, valeur)| {
                let blanc = " ".repeat(large - super::texte::largeur(nom));
                let gauche = vec![doux(format!("  {nom}{blanc}")), simple(valeur.clone())];
                ligne_partagee(gauche, Vec::new(), place)
            })
            .collect();
        self.journal.poser(Genre::Note, lignes);
    }

    pub(super) fn chercher_les_directs(&mut self) {
        let (projet, ici) = (self.projet.clone(), self.session.clone());
        self.lancer(|p, fil| service::chercher_les_directs(p, projet, ici, fil));
    }

    /// Un regard régulier à ce que le flux ne dit pas.
    pub(super) fn regarder(&mut self) {
        self.regarder_l_equipe();
        if let Some(fil) = &self.reponse {
            if fil.outil_en_cours() {
                self.lancer(service::questions);
            }
            if !fil.recu {
                self.lancer(service::sonder_le_moteur);
            }
        }
        let vue = match &self.vue {
            Some(Vue::Commande { session, .. }) => Some(session.clone()),
            _ => None,
        };
        let suivies = self.commandes.iter().map(|c| c.session.clone());
        let mut a_lire: Vec<String> = suivies.chain(vue).collect();
        a_lire.dedup();
        for commande in a_lire {
            self.lire_la_commande(commande);
        }
    }

    /// Une commande appartient à la conversation où le modèle l'a lancée.
    pub(super) fn lire_la_commande(&self, commande: String) {
        if let Some(ici) = self.session.clone() {
            self.lancer(|p, fil| service::lire_la_commande(p, ici, commande, fil));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::essai::application;
    use super::service::Nouvelle;

    /// Ce que rend la reprise de la file, une fois une conversation ouverte.
    async fn reprises(deposer_avec: Option<&str>) -> Vec<String> {
        let (mut app, mut nouvelles) = application(80, 24);
        app.session = deposer_avec.map(str::to_string);
        app.mettre_en_file("un");
        if deposer_avec.is_some() {
            // Aucun service n'écoute : le dépôt échoue.
            let n = nouvelles.recv().await.expect("l'échec du dépôt");
            assert!(matches!(n, Nouvelle::NonRemis { .. }));
            app.apprendre(n);
        }
        app.session = Some("s".into());
        app.mettre_en_file("deux");
        app.reprendre_la_file();
        loop {
            match nouvelles.recv().await.expect("la file rendue") {
                Nouvelle::Retires(textes) => return textes,
                Nouvelle::Avis { texte, .. } => panic!("{texte}"),
                _ => {}
            }
        }
    }

    #[tokio::test]
    async fn un_message_jamais_remis_au_service_part_quand_meme() {
        assert_eq!(reprises(None).await, ["un", "deux"]);
        assert_eq!(reprises(Some("s")).await, ["un", "deux"]);
    }
}
