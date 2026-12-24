//! Les touches de la personne, et à qui elles s'adressent : une vue, une
//! question, une liste, ou la saisie.

use super::commandes;
use super::dialogue::{Accord, Decision, Objet};
use super::fichiers::mention;
use super::menu::{Menu, Sujet};
use super::outils::Outil;
use super::service::{self, Envoi};
use super::touches::{lire, Geste, Verdict};
use super::vues::{Cle, Demande, Vue};
use super::{App, Toile};
use crossterm::event::KeyEvent;
use locaryn_shared_types::TrustLevel;
use std::time::Instant;

/// L'ordre de Maj+Tab. Les deux extrêmes se choisissent dans la liste.
const TOUR_DES_PERMISSIONS: [TrustLevel; 3] = [
    TrustLevel::Untrusted,
    TrustLevel::Trusted,
    TrustLevel::Autonomous,
];

impl App {
    pub(super) fn toucher(&mut self, touche: KeyEvent, toile: &mut Toile) -> std::io::Result<()> {
        let Some(geste) = lire(touche) else {
            return Ok(());
        };
        if geste == Geste::Redessiner {
            return toile.redessiner();
        }
        let arrivee = self.rafale.touche(Instant::now());
        if arrivee.nouvelle {
            self.debut_de_rafale = self.saisie.position();
        }
        if arrivee.ligne_collee {
            self.saisie.inserer("\n");
        }
        if geste == Geste::Valider && self.saisie_directe() {
            self.rafale.entree();
            return Ok(());
        }
        self.geste(geste);
        Ok(())
    }

    /// Les touches vont-elles droit à la saisie ?
    fn saisie_directe(&self) -> bool {
        self.vue.is_none() && self.dialogues.is_empty() && self.menu.is_none()
    }

    pub(super) fn trancher_la_rafale(&mut self, maintenant: Instant) {
        match self.rafale.trancher(maintenant) {
            Some(Verdict::Envoyer) => self.geste(Geste::Valider),
            Some(Verdict::DerniereLigne) => {
                self.saisie.inserer("\n");
                self.saisie.replier_depuis(self.debut_de_rafale);
            }
            Some(Verdict::FinDeCollage) => self.saisie.replier_depuis(self.debut_de_rafale),
            None => {}
        }
    }

    pub(super) fn coller(&mut self, texte: &str) {
        match (&mut self.vue, self.dialogues.front_mut()) {
            (Some(Vue::Commande { saisie, .. }), _) => saisie.coller(texte),
            (Some(_), _) => {}
            (None, Some(d)) => d.coller(texte),
            (None, None) => {
                self.saisie.coller(texte);
                self.suivre_la_saisie();
            }
        }
    }

    pub(super) fn geste(&mut self, g: Geste) {
        if self.vue.is_some() {
            return self.geste_de_vue(g);
        }
        match g {
            Geste::Interrompre => return self.interrompre(),
            Geste::EnCours => return self.ouvrir_en_cours(),
            _ => self.quitter = None,
        }
        if !self.dialogues.is_empty() {
            return self.geste_de_dialogue(g);
        }
        if self.menu.is_some() && self.geste_de_menu(g) {
            return;
        }
        match g {
            Geste::Valider => self.valider(),
            Geste::Echap => self.echapper(),
            Geste::Details => self.vue = Some(Vue::details()),
            Geste::Permission => self.permission_suivante(),
            Geste::FinDeSaisie if self.saisie.vide() => self.fini = true,
            Geste::Lettre('?') if self.saisie.vide() => self.vue = Some(Vue::Aide { haut: 0 }),
            Geste::FinDeSaisie => self.editer(Geste::EffacerApres),
            autre => self.editer(autre),
        }
    }

    fn editer(&mut self, g: Geste) {
        let place = self.place().saturating_sub(2);
        if !self.saisie.geste(g, place) {
            return;
        }
        match g {
            // Une commande rappelée de l'historique n'ouvre pas la liste : les
            // flèches continuent d'y remonter.
            Geste::Haut | Geste::Bas => self.menu = None,
            _ => self.suivre_la_saisie(),
        }
    }

    /// Ouvrir, filtrer ou fermer la liste selon ce qui est tapé.
    pub(super) fn suivre_la_saisie(&mut self) {
        let texte = self.saisie.texte();
        if let Some(m) = self.menu.as_mut().filter(|m| choisit_ailleurs(m.sujet)) {
            m.filtrer(texte);
            return;
        }
        let commande = texte
            .strip_prefix('/')
            .filter(|t| !t.contains([' ', '\n', '/']));
        let fichier = mention(texte, self.saisie.position()).map(|(_, f)| f);
        let voulue = match (commande, fichier) {
            (Some(f), _) => Some((Sujet::Commandes, f.to_string())),
            (None, Some(f)) if self.agentic => Some((Sujet::Fichiers, f.to_string())),
            _ => None,
        };
        let Some((sujet, filtre)) = voulue else {
            self.menu = None;
            self.menu_ecarte = None;
            return;
        };
        if self.menu_ecarte.as_deref() == Some(filtre.as_str()) {
            return;
        }
        self.menu_ecarte = None;
        self.montrer_la_liste(sujet, &filtre);
    }

    pub(super) fn montrer_la_liste(&mut self, sujet: Sujet, filtre: &str) {
        if let Some(m) = self.menu.as_mut().filter(|m| m.sujet == sujet) {
            m.filtrer(filtre);
        } else if sujet == Sujet::Commandes {
            self.menu = Some(Menu::nouveau(sujet, commandes::entrees(), filtre));
        } else {
            let entrees = super::fichiers::entrees(&self.fichiers);
            self.menu = Some(Menu::nouveau(sujet, entrees, filtre));
            // Le dossier a pu changer : le modèle y écrit.
            let racine = std::path::PathBuf::from(&self.dossier);
            self.lancer(|_, fil| service::lister_les_fichiers(racine, fil));
        }
        // Une adresse ou un mot sans correspondance ne garde pas de liste vide.
        let vide = self.menu.as_ref().is_some_and(Menu::vide);
        if vide && sujet == Sujet::Fichiers && !filtre.is_empty() && !self.fichiers.is_empty() {
            self.menu = None;
        }
    }

    /// Vrai quand la liste a pris la touche.
    fn geste_de_menu(&mut self, g: Geste) -> bool {
        let Some(menu) = &mut self.menu else {
            return false;
        };
        match g {
            Geste::Haut => menu.deplacer(-1),
            Geste::Bas => menu.deplacer(1),
            Geste::Echap => {
                if choisit_ailleurs(menu.sujet) {
                    self.saisie.prendre();
                }
                self.menu_ecarte = Some(self.filtre_en_cours());
                self.menu = None;
            }
            Geste::Valider | Geste::Completer => {
                let sujet = menu.sujet;
                match menu.choisie().map(|e| e.cle.clone()) {
                    Some(cle) => self.choisir(sujet, &cle, g == Geste::Valider),
                    None if sujet == Sujet::Commandes && g == Geste::Valider => {
                        self.menu = None;
                        self.valider();
                    }
                    None => {}
                }
            }
            _ => return false,
        }
        true
    }

    fn filtre_en_cours(&self) -> String {
        let texte = self.saisie.texte();
        match texte.strip_prefix('/') {
            Some(f) => f.to_string(),
            None => mention(texte, self.saisie.position())
                .map_or("", |(_, f)| f)
                .to_string(),
        }
    }

    fn choisir(&mut self, sujet: Sujet, cle: &str, valide: bool) {
        self.menu = None;
        match sujet {
            Sujet::Commandes if valide && !attend_une_suite(cle) => {
                self.saisie.prendre();
                self.executer(cle);
            }
            Sujet::Commandes => {
                self.saisie.remplacer(&format!("{cle} "));
            }
            Sujet::Fichiers => {
                if let Some((debut, _)) = mention(self.saisie.texte(), self.saisie.position()) {
                    self.saisie.completer(debut, &format!("{cle} "));
                }
            }
            Sujet::Conversations => {
                self.saisie.prendre();
                self.reprendre(cle);
            }
            Sujet::Modeles => {
                self.saisie.prendre();
                self.changer_de_modele(cle);
            }
            Sujet::Permissions => {
                self.saisie.prendre();
                self.choisir_la_permission(cle);
            }
        }
    }

    /// Entrée dans la saisie : envoyer, exécuter, ou passer à la ligne.
    fn valider(&mut self) {
        // La barre oblique inverse passe à la ligne dans tous les terminaux.
        if self.saisie.texte().ends_with('\\') {
            self.saisie.geste(Geste::EffacerAvant, 80);
            self.saisie.inserer("\n");
            return;
        }
        let texte = self.saisie.prendre();
        let texte = texte.trim();
        if texte.is_empty() {
            return;
        }
        self.saisie.retenir(texte);
        match commandes::lire(texte) {
            Some(_) => self.executer(texte),
            None if self.reponse.is_some() => self.mettre_en_file(texte),
            None => self.envoyer(texte),
        }
    }

    fn echapper(&mut self) {
        if self.reponse.is_some() || self.juge.is_some() {
            self.arreter();
        } else if self.saisie.vide() {
            self.signaler("Rien à arrêter. Ctrl+C deux fois pour quitter.");
        }
    }

    /// Ctrl+C : le plus urgent d'abord.
    fn interrompre(&mut self) {
        if self.menu.take().is_some() {
            self.saisie.prendre();
        } else if self.reponse.is_some() || self.juge.is_some() {
            self.arreter();
        } else if !self.saisie.vide() {
            let texte = self.saisie.prendre();
            self.saisie.retenir(texte.trim());
        } else if self.quitter.is_some() {
            self.fini = true;
        } else {
            self.quitter = Some(Instant::now());
            self.signaler("Ctrl+C encore une fois pour quitter.");
        }
    }

    fn geste_de_dialogue(&mut self, g: Geste) {
        let place = self.place();
        let Some(decision) = self.dialogues.front_mut().and_then(|d| d.geste(g, place)) else {
            return;
        };
        if decision == Decision::Detailler {
            return self.detailler_l_accord();
        }
        let Some(d) = self.dialogues.pop_front() else {
            return;
        };
        match (d.objet, decision) {
            (Objet::Accord(a), Decision::Accorder { portee }) => self.accorder(a, Some(portee)),
            (Objet::Accord(a), _) => self.accorder(a, None),
            (Objet::Question(q), decision) => {
                let (choix, texte) = match decision {
                    Decision::Choisir { choix, texte } => (choix, texte),
                    _ => (None, None),
                };
                self.lancer(|p, fil| service::repondre_question(p, q.id, choix, texte, fil));
            }
        }
    }

    fn accorder(&mut self, a: Accord, portee: Option<&'static str>) {
        self.tranches.push(a.call_id.clone());
        if let (Some(fil), Some(_)) = (&mut self.reponse, portee) {
            fil.autoriser(&a.call_id);
        }
        self.lancer(|p, fil| service::accorder(p, a.call_id, a.tool, portee, fil));
    }

    /// Montrer l'appel en attente dans la vue détaillée.
    fn detailler_l_accord(&mut self) {
        let Some(Objet::Accord(a)) = self.dialogues.front().map(|d| &d.objet) else {
            return;
        };
        let connu = self
            .reponse
            .as_ref()
            .is_some_and(|f| f.outils().iter().any(|o| o.id == a.call_id));
        if !connu {
            let outil = Outil::nouveau(a.call_id.clone(), a.tool.clone(), a.args.clone());
            self.traces.push(super::fil::Trace::Outil(Box::new(outil)));
        }
        self.vue = Some(Vue::details());
    }

    fn permission_suivante(&mut self) {
        if !self.agentic {
            return self.signaler("Cette conversation n'a pas accès à vos fichiers.");
        }
        let ici = self.permission.unwrap_or_default();
        let rang = TOUR_DES_PERMISSIONS.iter().position(|p| *p == ici);
        let suivante = rang.map_or(0, |r| (r + 1) % TOUR_DES_PERMISSIONS.len());
        self.changer_la_permission(TOUR_DES_PERMISSIONS[suivante]);
    }

    pub(super) fn ouvrir_en_cours(&mut self) {
        self.vue = Some(Vue::EnCours { choix: 0 });
        self.chercher_les_directs();
    }

    fn geste_de_vue(&mut self, g: Geste) {
        let activites = self.activites();
        let Some(mut vue) = self.vue.take() else {
            return;
        };
        let demande = vue.geste(g, &self.contenu(&activites), self.rangs);
        let commande = match &vue {
            Vue::Commande { session, .. } => session.clone(),
            _ => String::new(),
        };
        match demande {
            Demande::Rien => self.vue = Some(vue),
            Demande::Fermer => self.fermer_la_vue(&vue),
            Demande::Ouvrir(rang) => {
                self.vue = Some(vue);
                if let Some(a) = activites.into_iter().nth(rang) {
                    self.ouvrir(a.cle, a.titre);
                }
            }
            Demande::EnvoyerTexte(t) => self.agir(vue, commande, Envoi::Texte(t)),
            Demande::EnvoyerTouche(t) => self.agir(vue, commande, Envoi::Touche(t)),
            Demande::ArreterLaCommande => self.agir(vue, commande, Envoi::Arret),
        }
    }

    fn agir(&mut self, vue: Vue, session: String, envoi: Envoi) {
        self.vue = Some(vue);
        if let Some(ici) = self.session.clone() {
            self.lancer(|p, fil| service::agir_sur_la_commande(p, ici, session, envoi, fil));
        }
    }

    /// Une vue ouverte depuis « En cours » y revient.
    fn fermer_la_vue(&mut self, vue: &Vue) {
        if let Some(suivi) = self.observation.take() {
            suivi.abort();
        }
        if matches!(vue, Vue::Commande { .. } | Vue::Conversation(_)) {
            self.ouvrir_en_cours();
        }
    }

    fn ouvrir(&mut self, cle: Cle, titre: String) {
        match cle {
            Cle::Outil(id) => {
                let outils = self.reponse.as_ref().map_or(&[][..], |f| f.outils());
                let rang = outils.iter().rev().position(|o| o.id == id).unwrap_or(0);
                self.vue = Some(Vue::Details { rang, haut: 0 });
            }
            Cle::Commande(session) => {
                self.vue = Some(Vue::commande(&session, titre));
                self.lire_la_commande(session);
            }
            Cle::Conversation(session) => self.observer(session, titre),
            Cle::Simple => {}
        }
    }
}

/// Une liste dont le filtre est toute la saisie.
fn choisit_ailleurs(sujet: Sujet) -> bool {
    matches!(
        sujet,
        Sujet::Conversations | Sujet::Modeles | Sujet::Permissions
    )
}

/// `/objectif` seul ne veut rien dire : on complète au lieu d'exécuter.
fn attend_une_suite(commande: &str) -> bool {
    commande == "/objectif"
}
