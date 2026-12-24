//! Les commandes ouvertes, et ce que l'écran peut leur faire.

use super::invite::Attente;
use super::processus::Lancement;
use super::session::{Etat, Session};
use crate::tools::Lieu;
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, LazyLock, Mutex, MutexGuard};
use std::time::Duration;
use uuid::Uuid;

/// Commandes ouvertes à la fois dans une conversation.
const OUVERTES_MAX: usize = 8;
/// Une question restée sans réponse aussi longtemps n'en aura plus.
const OUBLIEE: Duration = Duration::from_secs(4 * 3600);
/// Lignes montrées à l'écran pour une commande qui tourne en arrière-plan.
const LIGNES_VUES: usize = 200;

static REGISTRE: LazyLock<Mutex<HashMap<String, Arc<Session>>>> = LazyLock::new(Mutex::default);
static RANG: AtomicU64 = AtomicU64::new(1);

fn registre() -> MutexGuard<'static, HashMap<String, Arc<Session>>> {
    REGISTRE.lock().unwrap_or_else(|e| e.into_inner())
}

pub(super) fn ouvrir(
    conversation: Uuid,
    commande: &str,
    projet: &Path,
    lancement: &Lancement,
) -> Result<Arc<Session>, String> {
    faire_de_la_place(conversation)?;
    // Un nom court : un petit modèle le recopie sans se tromper.
    let id = format!("c{}", RANG.fetch_add(1, Ordering::Relaxed));
    let session = Session::ouvrir(id.clone(), conversation, commande, projet, lancement)
        .map_err(|e| format!("run_command error: {e}"))?;
    registre().insert(id, session.clone());
    Ok(session)
}

/// Oublier les commandes finies ou abandonnées ; refuser quand trop tournent.
fn faire_de_la_place(conversation: Uuid) -> Result<(), String> {
    let toutes: Vec<Arc<Session>> = registre().values().cloned().collect();
    let mut vivantes = Vec::new();
    for s in toutes.iter().filter(|s| s.conversation == conversation) {
        match s.etat() {
            Etat::Finie { reste: false, .. } => {
                retirer(&s.id);
            }
            Etat::Attend(_) if s.debut.elapsed() > OUBLIEE => fermer(s),
            Etat::Finie { .. } => {}
            _ => vivantes.push(format!("{} ({})", s.id, s.commande)),
        }
    }
    if vivantes.len() < OUVERTES_MAX {
        return Ok(());
    }
    Err(format!(
        "nothing was executed: {OUVERTES_MAX} commands are still running. Stop one with command_session: {}",
        vivantes.join(", ")
    ))
}

pub(super) fn retirer(id: &str) -> Option<Arc<Session>> {
    registre().remove(id)
}

/// Où se trouve la commande ouverte à laquelle cet appel s'adresse.
pub(crate) fn lieu_courant(outil: &str, args: &serde_json::Value) -> Option<Lieu> {
    let id = args.get("session").and_then(serde_json::Value::as_str);
    let id = id.filter(|_| outil == super::SUIVRE)?;
    let session = registre().get(id.trim()).cloned()?;
    let lieu = session.interieur().lieu.clone();
    Some(lieu)
}

/// Une commande de cette conversation.
pub(super) fn trouver(id: &str, conversation: Uuid) -> Result<Arc<Session>, String> {
    registre()
        .get(id)
        .filter(|s| s.conversation == conversation)
        .cloned()
        .ok_or_else(|| {
            format!("session {id} is over or unknown. Start the command again with run_command.")
        })
}

/// Oublier la commande : elle s'arrête, avec ce qu'elle a lancé, sauf les
/// applications à fenêtre.
pub(super) fn fermer(session: &Session) {
    session.quitter();
    retirer(&session.id);
}

/// La conversation se ferme : ses commandes aussi.
pub fn fermer_conversation(conversation: Uuid) {
    fermer_celles_qui(|s| s.conversation == conversation);
}

/// La réponse en cours de cette conversation est arrêtée : la commande qu'elle
/// attendait s'arrête, celles laissées en arrière-plan continuent.
pub fn interrompre(conversation: Uuid) {
    fermer_celles_qui(|s| s.conversation == conversation && s.interieur().suivie);
}

/// L'application se ferme.
pub fn fermer_tout() {
    fermer_celles_qui(|_| true);
}

fn fermer_celles_qui(concerne: impl Fn(&Session) -> bool) {
    let visees: Vec<Arc<Session>> = registre()
        .values()
        .filter(|s| concerne(s))
        .cloned()
        .collect();
    for session in visees {
        fermer(&session);
    }
}

/// Le texte (validé par Entrée) puis les touches, en octets pour le programme.
pub(super) fn touches(
    session: &Session,
    texte: Option<&str>,
    noms: &[String],
) -> Result<Vec<Vec<u8>>, String> {
    let mut suite = Vec::new();
    if let Some(texte) = texte.filter(|t| !t.is_empty() || noms.is_empty()) {
        let lignes = texte.replace("\r\n", "\r").replace('\n', "\r");
        suite.push(format!("{lignes}\r").into_bytes());
    }
    let application = session.interieur().ecran.fleches_application();
    for nom in noms {
        let octets = super::touches::octets(nom, application).ok_or_else(|| {
            format!("unknown key \"{nom}\": use up, down, left, right, enter, tab, space, esc, backspace, home, end, pageup, pagedown or ctrl+letter")
        })?;
        suite.push(octets);
    }
    // Un programme sans terminal lit des lignes, pas des touches.
    if !session.terminal {
        for octets in &mut suite {
            octets
                .iter_mut()
                .filter(|o| **o == b'\r')
                .for_each(|o| *o = b'\n');
        }
    }
    Ok(suite)
}

/// Taper, hors du fil asynchrone : le programme peut tarder à lire.
pub(super) async fn taper(session: &Arc<Session>, touches: Vec<Vec<u8>>) -> Result<(), String> {
    let s = session.clone();
    if !s.terminal && touches.iter().any(|t| t == b"\x03") {
        s.tuer();
        return Ok(());
    }
    s.interieur().rendue = None;
    tokio::task::spawn_blocking(move || s.taper(&touches))
        .await
        .map_err(|e| e.to_string())?
}

/// Ce que l'écran montre d'une commande ouverte.
#[derive(Debug, Clone, Serialize)]
pub struct EtatVu {
    pub session: String,
    /// `running`, `waiting` ou `exited`.
    pub state: &'static str,
    pub code: Option<i32>,
    pub seconds: u64,
    /// La question posée, quand il y en a une.
    pub question: Option<String>,
    /// La réponse attendue est un mot de passe.
    pub secret: bool,
    /// Un menu : des flèches plutôt qu'un texte.
    pub menu: bool,
    /// Les dernières lignes affichées.
    pub output: String,
}

/// L'état d'une commande ouverte de cette conversation ; `None` : elle est
/// finie et oubliée.
pub fn a_l_ecran(id: &str, conversation: Uuid) -> Option<EtatVu> {
    trouver(id, conversation).ok().map(|s| decrire(&s))
}

fn decrire(session: &Session) -> EtatVu {
    let etat = session.etat();
    let mut repere = super::ecran::Repere::default();
    let lignes = session
        .interieur()
        .ecran
        .suite(&mut repere, &crate::coffre::masquer)
        .lignes;
    let (state, code) = match &etat {
        Etat::EnCours => ("running", None),
        Etat::Attend(_) => ("waiting", None),
        Etat::Finie { code, .. } => ("exited", *code),
    };
    let attente = match &etat {
        Etat::Attend(a) => Some(a),
        _ => None,
    };
    EtatVu {
        session: session.id.clone(),
        state,
        code,
        seconds: session.debut.elapsed().as_secs(),
        question: attente.map(|a| crate::coffre::masquer(a.texte())),
        secret: attente.is_some_and(Attente::secrete),
        menu: matches!(attente, Some(Attente::Menu { .. })),
        output: lignes[lignes.len().saturating_sub(LIGNES_VUES)..].join("\n"),
    }
}

/// La personne répond elle-même, depuis l'écran.
pub async fn repondre(
    id: &str,
    conversation: Uuid,
    texte: Option<&str>,
    noms: &[String],
) -> Result<(), String> {
    let session = trouver(id, conversation).map_err(|_| "Cette commande est terminée.")?;
    // Un mot de passe tapé ici ne doit pas revenir au modèle par l'écho.
    if let (Some(t), Etat::Attend(a)) = (texte, session.etat()) {
        if a.secrete() {
            crate::coffre::taire(t);
        }
    }
    let suite = touches(&session, texte, noms)?;
    taper(&session, suite).await?;
    session.suivre_le_shell(texte.unwrap_or_default());
    session.interieur().repondu = true;
    Ok(())
}

/// La personne arrête la commande depuis l'écran.
pub fn arreter(id: &str, conversation: Uuid) -> Result<(), String> {
    let session = trouver(id, conversation).map_err(|_| "Cette commande est terminée.")?;
    session.tuer();
    Ok(())
}

/// Ce que la fenêtre d'accord montre avant un envoi : à quoi l'on répond, et
/// par quoi.
pub fn decrire_envoi(args: &serde_json::Value) -> String {
    let lire = |cle: &str| args.get(cle).and_then(serde_json::Value::as_str);
    let session = lire("session").unwrap_or("?");
    let ouverte = registre().get(session).cloned();
    let vu = ouverte.as_deref().map(decrire);
    let commande = ouverte.map_or_else(|| session.to_string(), |s| s.commande.clone());
    let envoi =
        lire("text").map_or_else(|| super::noms_des_touches(args).join(" "), str::to_string);
    match vu.and_then(|v| v.question) {
        Some(question) => format!("SEND to $ {commande}\n{question}\n> {envoi}"),
        None => format!("SEND to $ {commande}\n> {envoi}"),
    }
}
