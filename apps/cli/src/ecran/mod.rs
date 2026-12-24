//! L'interface de conversation du terminal.
//!
//! Ce qui est fini s'écrit dans l'historique ordinaire du terminal ; le bas de
//! l'écran — réponse en cours, activité, saisie — se redessine sur place. Tout
//! ce qui attend (réseau, disque) vit dans des tâches qui rendent compte par
//! un canal : une touche s'affiche aussitôt, quoi que fasse le modèle.
//!
//! - `zone` écrit à l'écran, `texte`, `style`, `markdown` mettent en forme ;
//! - `saisie`, `touches`, `menu`, `dialogue` reçoivent la personne ;
//! - `fil`, `outils`, `direct`, `journal` suivent la réponse ;
//! - `service` parle au service ; `vues` occupe tout l'écran à la demande ;
//! - `gestes`, `nouvelles`, `actions`, `composition` relient le tout.

mod actions;
mod commandes;
pub mod composition;
pub mod dialogue;
mod direct;
pub mod equipe;
#[cfg(test)]
mod essai;
mod fichiers;
mod fil;
mod gestes;
mod journal;
mod markdown;
mod menu;
mod nouvelles;
mod objectif;
pub mod outils;
mod reprise;
mod saisie;
pub mod service;
mod style;
pub mod texte;
mod touches;
mod vues;
mod zone;

use crossterm::event::{self, Event, EventStream};
use crossterm::{cursor, execute, terminal};
use dialogue::Dialogue;
use fil::{Fil, Trace};
use futures::StreamExt;
use journal::Journal;
use locaryn_sdk::conversation::{Contexte, SousAgent};
use locaryn_shared_types::TrustLevel;
use menu::Menu;
use objectif::Objectif;
use saisie::Saisie;
use service::{Avancement, Moteur, Nouvelle, Poste, Reprise};
use std::collections::VecDeque;
use std::io::Write;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tokio::sync::mpsc::{self, UnboundedReceiver};
use tokio::task::AbortHandle;
use touches::Rafale;
use vues::Vue;
use zone::{Taille, Zone};

/// Trente images par seconde au plus : au-delà, l'œil ne voit rien de plus.
const IMAGE: Duration = Duration::from_millis(33);
/// Le battement du signe de vie.
const BATTEMENT: Duration = Duration::from_millis(250);
/// Entre deux regards aux questions du modèle, tant qu'un outil tourne.
const REGARD: Duration = Duration::from_millis(400);
/// Un message de bas d'écran s'efface de lui-même.
const MESSAGE: Duration = Duration::from_secs(4);
/// La fenêtre ne bouge plus depuis ce temps : son vide se remplit.
const CALME: Duration = Duration::from_millis(250);
/// Une ancienne console Windows change de hauteur sans le dire.
const MESURE: Duration = Duration::from_millis(500);
/// Ctrl+C deux fois dans ce délai quitte.
const DOUBLE: Duration = Duration::from_secs(2);

/// Où la conversation commence.
pub struct Depart {
    pub projet: String,
    pub dossier: String,
    pub agentic: bool,
    /// La permission qu'auront les nouvelles conversations.
    pub permission: Option<TrustLevel>,
    /// Celle que la ligne de commande impose, s'il y en a une.
    pub permission_demandee: Option<TrustLevel>,
    pub reprise: Option<Reprise>,
    /// Accepter les outils sans demander, sauf hors du projet.
    pub accepte: bool,
    /// Un premier message, donné sur la ligne de commande.
    pub message: Option<String>,
}

/// Un message tapé pendant une réponse.
struct EnFile {
    id: String,
    texte: String,
    /// Remis au service : lui seul sait si le modèle l'a lu.
    remis: bool,
}

/// Une commande que le modèle a laissée ouverte.
struct CommandeSuivie {
    session: String,
    commande: String,
    depuis: Instant,
    attend: bool,
}

struct App {
    poste: Poste,
    fil_de_nouvelles: service::Fil,
    projet: String,
    dossier: String,
    agentic: bool,
    accepte: bool,
    session: Option<String>,
    modele: Option<String>,
    permission: Option<TrustLevel>,
    /// Choisie avant que la conversation n'existe.
    permission_choisie: Option<TrustLevel>,
    contexte: Option<Contexte>,
    vitesse: Option<f32>,
    moteur: Moteur,

    saisie: Saisie,
    rafale: Rafale,
    /// Où a commencé ce qui se colle touche par touche.
    debut_de_rafale: usize,
    menu: Option<Menu>,
    /// La liste refermée par Échap ne se rouvre pas sur le même mot.
    menu_ecarte: Option<String>,
    fichiers: Vec<String>,
    dialogues: VecDeque<Dialogue>,
    vue: Option<Vue>,

    journal: Journal,
    reponse: Option<Fil>,
    /// Le numéro de la réponse : ce qui vient d'une réponse arrêtée s'ignore.
    tour: u64,
    tache: Option<AbortHandle>,
    observation: Option<AbortHandle>,
    file: Vec<EnFile>,
    /// Le numéro du prochain message mis en file.
    file_vue: usize,
    /// La personne vient d'arrêter : ses messages en attente lui reviennent.
    arretee: bool,
    traces: Vec<Trace>,
    objectif: Option<Objectif>,
    juge: Option<Instant>,
    commandes: Vec<CommandeSuivie>,
    directs: Vec<(String, String)>,
    equipe: Vec<SousAgent>,
    /// Les demandes déjà tranchées : le service les montre encore un instant.
    tranches: Vec<String>,
    avancement: Option<(Avancement, Instant)>,
    compression: Option<Instant>,
    montrer_reflexion: bool,

    message: Option<(String, Instant)>,
    quitter: Option<Instant>,
    regard: Instant,
    mesure: Instant,
    /// L'absence de modèle a été dite.
    conseille: bool,
    /// L'écran est à vider avant la prochaine image.
    effacement: bool,
    /// La fenêtre vient de changer de taille.
    retaille: Option<Instant>,
    /// Elle ne bouge plus : tout réécrire et remplir son vide.
    remplissage: bool,
    colonnes: usize,
    rangs: usize,
    fini: bool,
}

impl App {
    fn nouvelle_app(poste: Poste, depart: &Depart, fil: service::Fil) -> Self {
        let (colonnes, rangs) = terminal::size().unwrap_or((80, 24));
        Self {
            poste,
            fil_de_nouvelles: fil,
            projet: depart.projet.clone(),
            dossier: depart.dossier.clone(),
            agentic: depart.agentic,
            accepte: depart.accepte,
            session: None,
            modele: None,
            permission: None,
            permission_choisie: depart.permission_demandee,
            contexte: None,
            vitesse: None,
            moteur: Moteur::default(),
            saisie: Saisie::default(),
            rafale: Rafale::default(),
            debut_de_rafale: 0,
            menu: None,
            menu_ecarte: None,
            fichiers: Vec::new(),
            dialogues: VecDeque::new(),
            vue: None,
            journal: Journal::default(),
            reponse: None,
            tour: 0,
            tache: None,
            observation: None,
            file: Vec::new(),
            file_vue: 0,
            arretee: false,
            traces: Vec::new(),
            objectif: None,
            juge: None,
            commandes: Vec::new(),
            directs: Vec::new(),
            equipe: Vec::new(),
            tranches: Vec::new(),
            avancement: None,
            compression: None,
            montrer_reflexion: false,
            message: None,
            quitter: None,
            regard: Instant::now(),
            mesure: Instant::now(),
            conseille: false,
            effacement: false,
            retaille: None,
            remplissage: false,
            colonnes: usize::from(colonnes),
            rangs: usize::from(rangs),
            fini: false,
        }
    }

    /// La largeur utile : la dernière colonne reste vide.
    fn place(&self) -> usize {
        self.colonnes.saturating_sub(1).max(20)
    }

    /// Lancer une tâche qui rendra compte par une nouvelle.
    fn lancer<F>(&self, tache: impl FnOnce(Poste, service::Fil) -> F) -> AbortHandle
    where
        F: std::future::Future<Output = ()> + Send + 'static,
    {
        tokio::spawn(tache(self.poste.clone(), self.fil_de_nouvelles.clone())).abort_handle()
    }

    /// Dire quelque chose en bas de l'écran, sans l'écrire dans l'historique.
    fn signaler(&mut self, texte: impl Into<String>) {
        self.message = Some((texte.into(), Instant::now()));
    }

    /// Quelque chose bouge-t-il à l'écran sans que rien n'arrive ?
    fn anime(&self) -> bool {
        self.reponse.is_some()
            || self.juge.is_some()
            || self.avancement.is_some()
            || self.compression.is_some()
            || !self.commandes.is_empty()
            || matches!(self.vue, Some(Vue::Commande { .. } | Vue::Conversation(_)))
    }

    /// Le prochain moment où redessiner sans attendre d'événement.
    fn reveil(&self, derniere_image: Instant, a_dessiner: bool) -> Option<Instant> {
        [
            cfg!(windows).then(|| self.mesure + MESURE),
            self.retaille.map(|t| t + CALME),
            self.rafale.echeance(),
            a_dessiner.then(|| derniere_image + IMAGE),
            self.anime().then(|| derniere_image + BATTEMENT),
            self.message.as_ref().map(|(_, t)| *t + MESSAGE),
            self.quitter.map(|t| t + DOUBLE),
        ]
        .into_iter()
        .flatten()
        .min()
    }

    fn taille(&self) -> Taille {
        Taille {
            colonnes: self.colonnes,
            rangs: self.rangs,
        }
    }

    /// Relire la taille de la fenêtre.
    fn mesurer(&mut self) {
        self.mesure = Instant::now();
        // Illisible un instant : la dernière taille connue reste la bonne.
        let Ok((colonnes, rangs)) = terminal::size() else {
            return;
        };
        let (colonnes, rangs) = (usize::from(colonnes).max(2), usize::from(rangs).max(4));
        if (colonnes, rangs) != (self.colonnes, self.rangs) {
            (self.colonnes, self.rangs) = (colonnes, rangs);
            self.retaille = Some(self.mesure);
        }
    }

    /// Le temps a passé : trancher ce qui l'attendait.
    fn battre(&mut self) {
        let maintenant = Instant::now();
        if maintenant >= self.mesure + MESURE {
            self.mesurer();
        }
        if self.retaille.is_some_and(|t| maintenant >= t + CALME) {
            self.retaille = None;
            self.remplissage = true;
        }
        self.trancher_la_rafale(maintenant);
        if self
            .message
            .as_ref()
            .is_some_and(|(_, t)| maintenant >= *t + MESSAGE)
        {
            self.message = None;
        }
        if self.quitter.is_some_and(|t| maintenant >= t + DOUBLE) {
            self.quitter = None;
        }
        if maintenant >= self.regard + REGARD && self.anime() {
            self.regard = maintenant;
            self.regarder();
        }
    }
}

/// Remettre le terminal dans son état, même après une panique.
struct Terminal;

impl Terminal {
    fn prendre() -> std::io::Result<Self> {
        terminal::enable_raw_mode()?;
        // Sans effet sous Windows, où la console ne marque pas les collages.
        execute!(std::io::stdout(), crossterm::event::EnableBracketedPaste).or_else(|e| match e
            .kind()
        {
            std::io::ErrorKind::Unsupported => Ok(()),
            _ => Err(e),
        })?;
        dire_les_paniques_au_propre();
        Ok(Self)
    }
}

impl Drop for Terminal {
    fn drop(&mut self) {
        remettre_le_terminal();
    }
}

fn remettre_le_terminal() {
    let mut sortie = std::io::stdout();
    // Le programme s'arrête : rien d'utile à faire d'un terminal disparu.
    let _ = quitter_la_vue(&mut sortie);
    let _ = sortie.write_all(b"\x1b[?2004l\x1b[?25h");
    let _ = sortie.flush();
    let _ = terminal::disable_raw_mode();
}

/// Le message d'une panique s'écrit avant tout `Drop` : dans l'écran de
/// rechange, il disparaîtrait avec lui.
fn dire_les_paniques_au_propre() {
    let suite = std::panic::take_hook();
    let principal = std::thread::current().id();
    std::panic::set_hook(Box::new(move |panique| {
        // Une tâche qui panique n'arrête pas l'interface.
        if std::thread::current().id() == principal {
            remettre_le_terminal();
            // Sous la saisie, sur une fin d'écran propre.
            let mut sortie = std::io::stdout();
            let _ = sortie.write_all(b"\r\n\x1b[J");
            let _ = sortie.flush();
        }
        suite(panique);
    }));
}

/// L'écran de rechange est-il montré ? Hors de [`Toile`] : une panique doit
/// pouvoir le quitter.
static VUE_MONTREE: AtomicBool = AtomicBool::new(false);

fn entrer_dans_la_vue(sortie: &mut impl Write) -> std::io::Result<()> {
    VUE_MONTREE.store(true, Ordering::Relaxed);
    sortie.write_all(b"\x1b[?1049h")
}

/// Revenir à l'écran ordinaire, si on l'avait quitté.
fn quitter_la_vue(sortie: &mut impl Write) -> std::io::Result<()> {
    match VUE_MONTREE.swap(false, Ordering::Relaxed) {
        true => sortie.write_all(b"\x1b[?1049l"),
        false => Ok(()),
    }
}

/// Le dessin : l'écran ordinaire, et l'écran de rechange des vues.
struct Toile {
    bas: Zone,
    vue: Option<Zone>,
}

impl Toile {
    fn prendre(taille: Taille) -> std::io::Result<Self> {
        // Un terminal qui ne dit pas où est son curseur : le croire en bas.
        let occupes = cursor::position().map_or(taille.rangs - 1, |(_, rang)| rang.into());
        Ok(Self {
            bas: Zone::ouvrir(&mut std::io::stdout(), taille, occupes)?,
            vue: None,
        })
    }

    fn peindre(&mut self, app: &mut App) -> std::io::Result<()> {
        let mut sortie = std::io::stdout();
        let calme = std::mem::take(&mut app.remplissage);
        if calme {
            // Pendant le glissement, le terminal a pu replier ce qui s'écrivait.
            self.redessiner()?;
        }
        if app.vue.is_some() {
            if self.vue.is_none() {
                entrer_dans_la_vue(&mut sortie)?;
            }
            let zone = match self.vue.take().filter(|z| z.taille() == app.taille()) {
                Some(zone) => zone,
                None => Zone::ouvrir(&mut sortie, app.taille(), 0)?,
            };
            return self
                .vue
                .insert(zone)
                .peindre(&mut sortie, Vec::new(), app.composer_la_vue());
        }
        self.vue = None;
        quitter_la_vue(&mut sortie)?;
        if self.bas.taille() != app.taille() {
            self.bas
                .retailler(&mut sortie, app.taille(), rang_du_curseur())?;
        }
        if calme {
            self.bas.remplir();
        }
        if std::mem::take(&mut app.effacement) {
            self.bas.tourner_la_page(&mut sortie)?;
        }
        let histoire = app.journal.prendre();
        self.bas.peindre(&mut sortie, histoire, app.composer())
    }

    /// Tout réécrire, à la demande : un autre programme a pu salir l'écran.
    fn redessiner(&mut self) -> std::io::Result<()> {
        let zone = self.vue.as_mut().unwrap_or(&mut self.bas);
        zone.redessiner(&mut std::io::stdout())
    }

    /// Rendre le terminal tel qu'une commande ordinaire le laisserait.
    fn rendre(&mut self) -> std::io::Result<()> {
        let mut sortie = std::io::stdout();
        self.vue = None;
        quitter_la_vue(&mut sortie)?;
        self.bas.rendre(&mut sortie)
    }
}

/// Le rang du curseur, quand le demander ne passe pas par le clavier : sous
/// Unix, la réponse du terminal se mêlerait aux touches.
fn rang_du_curseur() -> Option<usize> {
    if !cfg!(windows) {
        return None;
    }
    cursor::position().ok().map(|(_, rang)| rang.into())
}

/// Converser jusqu'à ce que la personne quitte. Rend l'identifiant de la
/// conversation, s'il y en a une.
pub async fn converser(poste: Poste, depart: Depart) -> anyhow::Result<Option<String>> {
    let (fil, nouvelles) = mpsc::unbounded_channel();
    let mut app = App::nouvelle_app(poste, &depart, fil);
    let terminal = Terminal::prendre()?;
    let mut toile = Toile::prendre(app.taille())?;
    app.commencer(depart);
    let fait = boucle(&mut app, &mut toile, nouvelles).await;
    toile.rendre()?;
    drop(terminal);
    fait?;
    Ok(app.session)
}

async fn boucle(
    app: &mut App,
    toile: &mut Toile,
    mut nouvelles: UnboundedReceiver<Nouvelle>,
) -> anyhow::Result<()> {
    let mut clavier = EventStream::new();
    let mut derniere_image = Instant::now();
    let mut a_dessiner = true;
    let mut presse = true;
    while !app.fini {
        if a_dessiner && (presse || derniere_image.elapsed() >= IMAGE) {
            toile.peindre(app)?;
            derniere_image = Instant::now();
            a_dessiner = false;
            presse = false;
        }
        tokio::select! {
            evenement = clavier.next() => {
                let Some(evenement) = evenement else { break };
                presse = lire_le_clavier(app, toile, evenement?)?;
            }
            Some(n) = nouvelles.recv() => {
                app.apprendre(n);
                while let Ok(n) = nouvelles.try_recv() {
                    app.apprendre(n);
                }
            }
            () = dormir(app.reveil(derniere_image, a_dessiner)) => app.battre(),
        }
        a_dessiner = true;
    }
    Ok(())
}

async fn dormir(jusqu_a: Option<Instant>) {
    match jusqu_a {
        Some(t) => tokio::time::sleep_until(t.into()).await,
        None => std::future::pending().await,
    }
}

/// Lire tout ce qui est déjà arrivé, pour ne dessiner qu'une fois un collage
/// de mille touches. Vrai : à montrer sans attendre.
///
/// Par `poll` et `read`, pas par le flux : interrogé hors de `select!`, il
/// retiendrait un réveil qui ne réveille personne, et le clavier se tairait.
fn lire_le_clavier(app: &mut App, toile: &mut Toile, premier: Event) -> anyhow::Result<bool> {
    let mut touches = 0;
    let mut suivant = Some(premier);
    while let Some(evenement) = suivant {
        touches += 1;
        match evenement {
            Event::Key(t) => app.toucher(t, Instant::now(), toile)?,
            Event::Paste(texte) => app.coller(&texte),
            Event::Resize(..) => {
                app.mesurer();
                app.retaille = Some(Instant::now());
            }
            _ => {}
        }
        suivant = match event::poll(Duration::ZERO)? {
            true => Some(event::read()?),
            false => None,
        };
    }
    // Une image par touche ralentirait un collage que la console livre au
    // compte-gouttes.
    Ok(touches <= 3 && !app.rafale.en_cours)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn l_ecran_de_rechange_se_quitte_une_seule_fois() {
        let mut sortie = Vec::new();
        quitter_la_vue(&mut sortie).expect("écriture en mémoire");
        assert!(sortie.is_empty());
        entrer_dans_la_vue(&mut sortie).expect("écriture en mémoire");
        quitter_la_vue(&mut sortie).expect("écriture en mémoire");
        quitter_la_vue(&mut sortie).expect("écriture en mémoire");
        assert_eq!(sortie, b"\x1b[?1049h\x1b[?1049l");
    }
}
