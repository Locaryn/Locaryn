//! Les commandes de l'agent : lancées dans un vrai terminal, montrées en
//! direct, et reprises tant qu'elles vivent.
//!
//! `run_command` attendait la fin d'un programme muet, une minute au plus :
//! une barre de progression ne se voyait pas, une question n'atteignait
//! personne, et une compilation de quatre-vingt-dix secondes était perdue.
//! Désormais la commande vit dans une [`Session`]. L'outil rend la main
//! quand elle finit, quand elle attend une réponse, ou après un délai ; dans
//! ces deux derniers cas, `command_session` la continue.

mod direct;
pub mod ecran;
mod etapes;
mod invite;
mod lancement;
mod processus;
mod rapport;
mod registre;
mod session;
#[cfg(test)]
mod tests;
mod touches;

pub use direct::{recoller, Direct};
pub(crate) use registre::lieu_courant;
pub use registre::{
    a_l_ecran, arreter, decrire_envoi, fermer_conversation, fermer_tout, interrompre, repondre,
    EtatVu,
};

use direct::CADENCE;

use self::ecran::Ecran;
use crate::question::{QuestionHandle, QuestionOutcome, QuestionRequest, Urgency};
use crate::tools::{ToolContext, ToolResult, ToolSpec};
use locaryn_shared_types::{Permission, Risk};
use rapport::{raconter, refuser, Lecture};
use session::{Etat, Session};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

pub const LANCER: &str = "run_command";
pub const SUIVRE: &str = "command_session";

/// Le modèle retrouve la main au plus tard après ce temps ; la commande
/// continue.
const ATTENTE: Duration = Duration::from_secs(60);
/// L'écran où se dessine la sortie d'une extension : assez large pour qu'aucune
/// ligne n'y soit repliée.
const COLONNES_RELAIS: usize = 400;
const RANGS_RELAIS: usize = 60;
const ATTENTE_MAX_S: u64 = 300;
/// Temps laissé à un programme arrêté pour rendre ses dernières lignes.
const ATTENTE_ARRET: Duration = Duration::from_secs(3);

/// Cet outil est-il l'un des deux d'ici ?
pub fn sert(outil: &str) -> bool {
    matches!(outil, LANCER | SUIVRE)
}

/// `command_session`. Sa description est courte exprès : elle est relue par
/// des modèles dont toute la fenêtre tient en huit mille jetons.
pub fn outil_suivre() -> ToolSpec {
    ToolSpec {
        name: SUIVRE.into(),
        description: "Continue a command that run_command left open. With only `session`: wait and read what follows.".into(),
        input_schema: serde_json::json!({
            "type": "object",
            "properties": {
                "session": { "type": "string" },
                "text": { "type": "string", "description": "Answer to type, Enter included." },
                "keys": {
                    "type": "array",
                    "items": { "type": "string" },
                    "description": "Keys instead of text: up, down, left, right, enter, tab, space, esc, ctrl+c."
                },
                "stop": { "type": "boolean", "description": "End the command." },
                "wait": { "type": "integer", "description": "Seconds to wait (default 60)." }
            },
            "required": ["session"]
        }),
        risk: Risk::High,
        required_permissions: vec![Permission::Shell],
    }
}

/// Cet appel ne fait-il que lire ou arrêter une commande déjà accordée ? Rien
/// n'est alors tapé, donc rien n'est à arbitrer. Un texte vide est un envoi :
/// la touche Entrée, qui accepte la réponse par défaut.
pub fn sans_envoi(outil: &str, args: &serde_json::Value) -> bool {
    let texte = args.get("text").is_some_and(serde_json::Value::is_string);
    outil == SUIVRE && !texte && noms_des_touches(args).is_empty()
}

/// Un secret du coffre (`{{secret:nom}}`) peut-il aller dans cet appel ? Dans
/// ce que l'on tape seulement, et seul.
pub fn secret_permis(outil: &str, args: &serde_json::Value) -> bool {
    outil == SUIVRE
        && args.get("text").is_some_and(crate::coffre::reference_dans)
        && !args
            .get("session")
            .is_some_and(crate::coffre::reference_dans)
}

/// Suivre un outil d'extension : ce qu'il annonce en tournant passe par le
/// même écran que nos commandes, donc une barre s'y redessine de même.
pub async fn relayer<F: std::future::Future>(direct: Direct, appel: F) -> F::Output {
    let ecran = Arc::new(Mutex::new(Ecran::nouveau(
        COLONNES_RELAIS,
        RANGS_RELAIS,
        true,
    )));
    let recu = ecran.clone();
    let recepteur: locaryn_mcp::progression::Recepteur = Arc::new(move |texte: String| {
        recu.lock()
            .unwrap_or_else(|e| e.into_inner())
            .ecrire(&texte);
    });
    let suivi = locaryn_mcp::progression::suivre(recepteur, appel);
    tokio::pin!(suivi);
    let mut battement = tokio::time::interval(CADENCE);
    loop {
        tokio::select! {
            fini = &mut suivi => return fini,
            _ = battement.tick() => {
                direct.montrer(&ecran.lock().unwrap_or_else(|e| e.into_inner()));
            }
        }
    }
}

/// Ce dont les deux outils ont besoin de la boucle.
pub struct Appel<'a> {
    pub ctx: &'a ToolContext,
    pub direct: Direct,
    /// À qui demander un mot de passe que le programme réclame.
    pub question: Option<&'a QuestionHandle>,
}

pub async fn executer(outil: &str, args: &serde_json::Value, appel: &Appel<'_>) -> ToolResult {
    let fait = if outil == LANCER {
        lancer(args, appel).await
    } else {
        continuer(args, appel).await
    };
    fait.unwrap_or_else(|motif| refuser(&motif))
}

async fn lancer(args: &serde_json::Value, appel: &Appel<'_>) -> Result<ToolResult, String> {
    let commande = args
        .get("command")
        .and_then(|v| v.as_str())
        .filter(|c| !c.trim().is_empty())
        .ok_or("missing required argument: command")?;
    let signee = crate::git_suivi::avec_co_auteur(commande);
    let dossier = Some(appel.ctx.project_path.clone())
        .filter(|d| !d.as_os_str().is_empty())
        .map_or_else(std::env::current_dir, Ok)
        .map_err(|e| format!("run_command error: {e}"))?;
    let lancement = lancement::preparer(&signee, &dossier)?;
    let session = registre::ouvrir(appel.ctx.session_id, commande, &dossier, &lancement)?;
    let (etat, note) = suivre(&session, appel, ATTENTE).await;
    Ok(raconter(&session, &etat, Lecture::Entiere, note.as_deref()))
}

async fn continuer(args: &serde_json::Value, appel: &Appel<'_>) -> Result<ToolResult, String> {
    let id = match args.get("session") {
        Some(serde_json::Value::String(s)) => s.trim().to_string(),
        _ => return Err("missing required argument: session".into()),
    };
    let session = registre::trouver(&id, appel.ctx.session_id)?;
    // L'écran de cet appel commence où le précédent s'est arrêté.
    appel.direct.a_partir_de(session.interieur().lu.clone());
    if args.get("stop").and_then(serde_json::Value::as_bool) == Some(true) {
        session.tuer();
        let (etat, _) = suivre(&session, appel, ATTENTE_ARRET).await;
        registre::retirer(&session.id);
        let note = "Stopped, with everything it had started.";
        return Ok(raconter(&session, &etat, Lecture::Suite, Some(note)));
    }
    let deja = envoyer(&session, args).await?;
    let secondes = args.get("wait").and_then(serde_json::Value::as_u64);
    let attente = secondes.map_or(ATTENTE, |s| Duration::from_secs(s.clamp(1, ATTENTE_MAX_S)));
    let (etat, note) = suivre(&session, appel, attente).await;
    Ok(raconter(
        &session,
        &etat,
        Lecture::Suite,
        note.or(deja).as_deref(),
    ))
}

/// Taper ce que le modèle envoie. Rend une note quand rien n'a été tapé parce
/// que la personne avait déjà répondu.
async fn envoyer(
    session: &Arc<Session>,
    args: &serde_json::Value,
) -> Result<Option<String>, String> {
    if sans_envoi(SUIVRE, args) {
        return Ok(None);
    }
    if std::mem::take(&mut session.interieur().repondu) {
        return Ok(Some(
            "Not sent: the user had already answered on screen. This is what followed.".into(),
        ));
    }
    if !session.en_vie() {
        return Ok(Some("Not sent: the command had already ended.".into()));
    }
    let texte = args.get("text").and_then(serde_json::Value::as_str);
    let noms = noms_des_touches(args);
    // Un petit modèle remplit tous les champs : un texte vide pendant que le
    // programme travaille n'est pas une réponse.
    if texte == Some("") && noms.is_empty() && !matches!(session.etat(), Etat::Attend(_)) {
        return Ok(None);
    }
    let touches = registre::touches(session, texte, &noms)?;
    registre::taper(session, touches).await?;
    session.suivre_le_shell(texte.unwrap_or_default());
    Ok(None)
}

/// `keys` : une liste, ou une chaîne « down enter » que bien des petits
/// modèles écrivent à la place.
fn noms_des_touches(args: &serde_json::Value) -> Vec<String> {
    match args.get("keys") {
        Some(serde_json::Value::Array(liste)) => liste
            .iter()
            .filter_map(|t| t.as_str())
            .map(str::to_string)
            .collect(),
        Some(serde_json::Value::String(suite)) => suite
            .split([',', ' '])
            .filter(|t| !t.is_empty())
            .map(str::to_string)
            .collect(),
        _ => Vec::new(),
    }
}

/// Une réponse arrêtée (« Stop ») abandonne l'appel en cours : la commande
/// suivie s'arrête avec lui. Vrai : l'appel est allé au bout.
struct Garde<'a>(&'a Arc<Session>, bool);

impl Drop for Garde<'_> {
    fn drop(&mut self) {
        self.0.interieur().suivie = false;
        if !self.1 {
            registre::fermer(self.0);
        }
    }
}

/// Suivre la commande jusqu'à ce qu'il y ait quelque chose à rendre, en
/// montrant sa sortie. Un mot de passe est demandé à la personne, directement.
async fn suivre(
    session: &Arc<Session>,
    appel: &Appel<'_>,
    attente: Duration,
) -> (Etat, Option<String>) {
    let mut garde = Garde(session, false);
    session.interieur().suivie = true;
    let mut limite = Instant::now() + attente;
    let mut note = None;
    let etat = loop {
        let etat = session.etat();
        appel.direct.montrer(&session.interieur().ecran);
        match &etat {
            Etat::Finie { .. } => break etat,
            Etat::Attend(a) if session.interieur().rendue.as_ref() != Some(a) => {
                let Some(porte) = appel.question.filter(|_| a.secrete()) else {
                    break etat;
                };
                match demander_le_secret(session, a.texte(), porte, appel.ctx).await {
                    Ok(()) => limite = Instant::now() + attente,
                    Err(refus) => {
                        note = Some(refus);
                        break etat;
                    }
                }
            }
            _ if appel.direct.abandonne() => {
                registre::fermer(session);
                break etat;
            }
            _ if Instant::now() >= limite => break etat,
            _ => {}
        }
        tokio::select! {
            () = session.reveil.notified() => {}
            () = tokio::time::sleep(CADENCE) => {}
        }
    };
    garde.1 = true;
    if let Etat::Attend(a) = &etat {
        session.interieur().rendue = Some(a.clone());
    }
    (etat, note)
}

/// Faire taper un mot de passe par la personne : il va du champ masqué au
/// programme, et le modèle ne le voit pas.
async fn demander_le_secret(
    session: &Arc<Session>,
    invite: &str,
    porte: &QuestionHandle,
    ctx: &ToolContext,
) -> Result<(), String> {
    let titre = invite.lines().last().unwrap_or(invite).trim().to_string();
    let requete = QuestionRequest {
        id: uuid::Uuid::new_v4().to_string(),
        project_id: Some(ctx.project_id.to_string()),
        session_id: Some(ctx.session_id.to_string()),
        urgency: Urgency::Question,
        title: titre,
        detail: Some(format!(
            "Demandé par « {} ». La réponse va directement au programme ; le modèle ne la verra pas.",
            session.commande
        )),
        choices: Vec::new(),
        free_text: Some("Mot de passe".into()),
        secret: true,
    };
    match porte.0.ask(requete).await {
        QuestionOutcome::Answered { text: Some(v), .. } if !v.is_empty() => {
            crate::coffre::taire(&v);
            let touches = registre::touches(session, Some(&v), &[])?;
            registre::taper(session, touches).await
        }
        _ => Err("The user did not give the password.".into()),
    }
}
