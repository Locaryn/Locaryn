//! Une commande lancée, suivie du début à la fin.

use super::ecran::{Ecran, Repere};
use super::etapes::Etapes;
use super::invite::{reconnaitre, Attente, Vue};
use super::processus::{lancer, Lance, Lancement, Processus, COLONNES, RANGS};
use crate::tools::Lieu;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tokio::sync::Notify;

/// Temps laissé à la sortie pour arriver, une fois le programme terminé.
const FIN_DE_SORTIE: Duration = Duration::from_millis(400);
/// Entre deux touches : un menu qui se redessine en perdrait.
const ENTRE_TOUCHES: Duration = Duration::from_millis(25);

/// Après un envoi, tant que l'écran n'a pas bougé, sa question n'est crue
/// encore posée qu'au bout de ce temps : un programme met parfois une seconde
/// à mourir d'un ctrl+c.
const REACTION: Duration = Duration::from_secs(4);

/// Où en est la commande.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Etat {
    EnCours,
    Attend(Attente),
    /// Le programme est terminé. `reste` : ce qu'il a lancé tourne encore.
    Finie {
        code: Option<i32>,
        reste: bool,
    },
}

pub(super) struct Interieur {
    pub ecran: Ecran,
    pub etapes: Etapes,
    /// Ce que le modèle a déjà lu.
    pub lu: Repere,
    /// La question déjà rendue au modèle : la même ne lui rend pas la main
    /// deux fois.
    pub rendue: Option<Attente>,
    /// La personne a répondu elle-même depuis la dernière lecture du modèle.
    pub repondu: bool,
    /// Un appel d'outil attend cette commande en ce moment.
    pub suivie: bool,
    /// Où se trouve le shell, si c'en est un, d'après ce qu'on lui a tapé.
    pub lieu: Lieu,
    vu: Instant,
    /// Le dernier envoi, tant que rien n'est venu depuis.
    sans_reaction: Option<Instant>,
    code: Option<Option<i32>>,
    /// Plus rien n'arrivera de la commande elle-même.
    close: bool,
    /// Elle est finie, mais un programme qu'elle a lancé tourne encore.
    reste: bool,
    lectures: usize,
}

pub struct Session {
    pub id: String,
    pub conversation: uuid::Uuid,
    pub commande: String,
    pub debut: Instant,
    projet: PathBuf,
    interieur: Mutex<Interieur>,
    ecriture: Mutex<Box<dyn Write + Send>>,
    processus: Box<dyn Processus>,
    pub(super) terminal: bool,
    pub(super) reveil: Notify,
}

impl Session {
    pub(super) fn ouvrir(
        id: String,
        conversation: uuid::Uuid,
        commande: &str,
        projet: &Path,
        lancement: &Lancement,
    ) -> Result<Arc<Self>, String> {
        let Lance {
            lectures,
            ecriture,
            processus,
            terminal,
        } = lancer(lancement)?;
        let session = Arc::new(Self {
            id,
            conversation,
            commande: commande.to_string(),
            debut: Instant::now(),
            projet: projet.to_path_buf(),
            interieur: Mutex::new(Interieur {
                ecran: Ecran::nouveau(COLONNES.into(), RANGS.into(), !terminal),
                etapes: Etapes::default(),
                lu: Repere::default(),
                rendue: None,
                repondu: false,
                suivie: false,
                lieu: Lieu::au_projet(projet),
                vu: Instant::now(),
                sans_reaction: None,
                code: None,
                close: false,
                reste: false,
                lectures: lectures.len(),
            }),
            ecriture: Mutex::new(ecriture),
            processus,
            terminal,
            reveil: Notify::new(),
        });
        session.suivre_le_shell(commande);
        for lecture in lectures {
            let s = session.clone();
            std::thread::spawn(move || s.lire(lecture));
        }
        let s = session.clone();
        std::thread::spawn(move || s.guetter_la_fin());
        Ok(session)
    }

    /// Un `cd` tapé dans un shell ouvert déplace ce qui s'y tapera ensuite.
    pub(super) fn suivre_le_shell(&self, tape: &str) {
        crate::tools::suivre_le_shell(tape, &self.projet, &mut self.interieur().lieu);
    }

    pub(super) fn interieur(&self) -> MutexGuard<'_, Interieur> {
        // Un verrou empoisonné ne garde qu'un affichage : on le reprend.
        self.interieur.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn lire(&self, mut lecture: Box<dyn Read + Send>) {
        let mut bloc = vec![0u8; 64 * 1024];
        let mut attente = Vec::new();
        loop {
            match lecture.read(&mut bloc) {
                Ok(0) => break,
                Ok(n) => {
                    attente.extend_from_slice(&bloc[..n]);
                    self.recevoir(&crate::sortie::au_fil(&mut attente));
                }
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => {}
                // Un terminal fermé se lit comme une erreur (EIO, tube rompu).
                Err(e) => {
                    tracing::debug!(session = %self.id, erreur = %e, "sortie de la commande fermée");
                    break;
                }
            }
        }
        self.recevoir(&crate::sortie::texte(&attente));
        self.interieur().lectures -= 1;
    }

    fn recevoir(&self, texte: &str) {
        if texte.is_empty() {
            return;
        }
        let reponses = {
            let mut i = self.interieur();
            i.ecran.ecrire(texte);
            i.vu = Instant::now();
            i.sans_reaction = None;
            i.ecran.prendre_reponses()
        };
        if self.terminal && !reponses.is_empty() {
            if let Err(e) = self.ecrire(&reponses) {
                tracing::debug!(session = %self.id, erreur = %e, "réponse du terminal non remise");
            }
        }
    }

    /// Attendre la fin du programme, puis celle de ce qu'il a laissé derrière.
    fn guetter_la_fin(&self) {
        let code = self.processus.attendre();
        self.interieur().code = Some(code);
        let limite = Instant::now() + FIN_DE_SORTIE;
        while Instant::now() < limite && self.processus.descendance() {
            std::thread::sleep(Duration::from_millis(40));
        }
        if self.processus.descendance() {
            self.clore(true);
            while self.processus.descendance() {
                std::thread::sleep(Duration::from_secs(1));
            }
        }
        // Le terminal rend ce qu'il retenait encore, puis se ferme.
        self.processus.fermer();
        let limite = Instant::now() + FIN_DE_SORTIE;
        while Instant::now() < limite && self.interieur().lectures > 0 {
            std::thread::sleep(Duration::from_millis(10));
        }
        self.clore(false);
    }

    fn clore(&self, reste: bool) {
        {
            let mut i = self.interieur();
            i.close = true;
            i.reste = reste;
        }
        self.reveil.notify_one();
    }

    /// Regarder l'écran, et noter au passage l'avancement des barres.
    pub(super) fn etat(&self) -> Etat {
        let mut garde = self.interieur();
        let i = &mut *garde;
        for ligne in i.ecran.lignes_reecrites() {
            i.etapes.voir(&ligne, self.debut.elapsed());
        }
        if let (Some(code), true) = (i.code, i.close) {
            return Etat::Finie {
                code,
                reste: i.reste,
            };
        }
        if i.sans_reaction.is_some_and(|d| d.elapsed() < REACTION) {
            return Etat::EnCours;
        }
        let silence = i.vu.elapsed();
        let lignes = i.ecran.contenu();
        let vue = Vue {
            ligne_du_curseur: &i.ecran.ligne_du_curseur(),
            lignes: &lignes,
            plein_ecran: i.ecran.plein_ecran(),
            silence,
        };
        match reconnaitre(&vue) {
            Some(attente) if i.code.is_none() => Etat::Attend(attente),
            _ => Etat::EnCours,
        }
    }

    pub fn en_vie(&self) -> bool {
        self.interieur().code.is_none()
    }

    pub(super) fn ecrire(&self, octets: &[u8]) -> Result<(), String> {
        let mut e = self.ecriture.lock().unwrap_or_else(|e| e.into_inner());
        e.write_all(octets)
            .and_then(|()| e.flush())
            .map_err(|e| format!("le programme ne lit plus son entrée ({e})"))
    }

    /// Taper une suite de touches, une par une.
    pub(super) fn taper(&self, touches: &[Vec<u8>]) -> Result<(), String> {
        self.interieur().sans_reaction = Some(Instant::now());
        for (rang, touche) in touches.iter().enumerate() {
            if rang > 0 {
                std::thread::sleep(ENTRE_TOUCHES);
            }
            self.ecrire(touche)?;
        }
        // Le silence se compte à partir d'ici : la question d'avant n'est plus
        // en attente.
        self.interieur().vu = Instant::now();
        Ok(())
    }

    pub(super) fn tuer(&self) {
        self.processus.tuer();
    }

    /// Arrêter sans que la personne l'ait demandé pour cette commande.
    pub(super) fn quitter(&self) {
        self.processus.quitter();
    }
}
