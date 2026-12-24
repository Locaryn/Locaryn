//! Ce qui parle au service, toujours dans une tâche à part : l'écran ne doit
//! jamais attendre le réseau. Chaque tâche rend compte par une [`Nouvelle`].

use super::menu::{Entree, Sujet};
use super::objectif::Verdict;
use super::texte::poids;
use super::EnFile;
use crate::service_local;
use futures::StreamExt;
use locaryn_events::StreamEvent;
use locaryn_sdk::conversation::{CommandeOuverte, Contexte, FluxReponse, Question, SousAgent};
use locaryn_sdk::{LocarynClient, SdkError};
use locaryn_shared_types::{Message, ProviderEngine, Session, TrustLevel};
use tokio::sync::mpsc::UnboundedSender;

const SANS_MODELE: &str = "Aucun modèle de conversation installé. /modele qwen3:8b en télécharge \
                           un ; l'adresse d'un fichier .gguf marche aussi.";

/// Où en est le moteur du modèle.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Moteur {
    #[default]
    Inconnu,
    /// Le programme tourne, le modèle n'est pas encore prêt.
    Charge,
    Pret,
}

/// Ce qu'une tâche rapporte à l'écran.
pub enum Nouvelle {
    /// Un événement de la réponse numéro `tour`.
    Flux {
        tour: u64,
        evenement: StreamEvent,
    },
    Fin {
        tour: u64,
        erreur: Option<String>,
    },
    /// La conversation existe : elle a été créée au premier message.
    Session(String),
    Questions(Vec<Question>),
    Moteur(Moteur),
    Modele(Option<String>),
    Contexte(Contexte),
    Permission(TrustLevel),
    Menu(Sujet, Vec<Entree>),
    Fichiers(Vec<String>),
    Reprise(Box<Reprise>),
    /// Un message en attente que le service n'a pas reçu.
    NonRemis {
        id: String,
        raison: String,
    },
    /// Des messages repris avant que le modèle les lise.
    Retires(Vec<String>),
    Anciens(Vec<String>),
    Avis {
        texte: String,
        grave: bool,
    },
    Telechargement(Option<Avancement>),
    Compresse(Result<u64, String>),
    Verdict {
        tour: u64,
        verdict: Verdict,
    },
    Commande {
        session: String,
        etat: Option<CommandeOuverte>,
    },
    /// Les conversations où une réponse s'écrit en ce moment.
    EnDirect(Vec<(String, String)>),
    Equipe(Vec<SousAgent>),
    /// Un événement de la conversation suivie dans une vue.
    Suivi {
        session: String,
        evenement: Option<StreamEvent>,
    },
}

pub struct Reprise {
    pub session: Session,
    pub messages: Vec<Message>,
    pub permission: Option<TrustLevel>,
    /// La réponse qui s'y écrit déjà, demandée depuis un autre écran.
    pub flux: Option<FluxReponse>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Avancement {
    pub nom: String,
    pub recu: u64,
    pub total: Option<u64>,
    pub etape: Option<String>,
}

pub type Fil = UnboundedSender<Nouvelle>;

/// Le service, et s'il peut être relancé d'ici.
#[derive(Clone)]
pub struct Poste {
    pub client: LocarynClient,
    pub local: bool,
}

/// Remettre une nouvelle. L'écran fermé n'en attend plus : c'est attendu.
fn dire(fil: &Fil, n: Nouvelle) {
    if fil.send(n).is_err() {
        tracing::debug!("l'écran est fermé, nouvelle ignorée");
    }
}

fn avis(fil: &Fil, texte: impl Into<String>, grave: bool) {
    dire(
        fil,
        Nouvelle::Avis {
            texte: texte.into(),
            grave,
        },
    );
}

/// Une panne, dite pour la personne.
pub fn expliquer(e: &SdkError) -> String {
    match e {
        SdkError::Http(h) if h.is_connect() => "Le service Locaryn ne répond pas.".into(),
        SdkError::Http(h) if h.is_timeout() => {
            "Le service Locaryn met trop de temps à répondre.".into()
        }
        SdkError::Http(_) => "L'échange avec le service Locaryn a échoué.".into(),
        SdkError::Sse(_) | SdkError::StreamEnded => {
            "La réponse a été coupée : le service s'est arrêté, ou la connexion est tombée.".into()
        }
        SdkError::Api {
            status: 401 | 403, ..
        } => "Le service refuse l'accès : votre session a expiré, ou ce compte n'a pas ce droit."
            .into(),
        SdkError::Api { message, .. } => message.clone(),
        autre => autre.to_string(),
    }
}

impl Poste {
    /// Relancer le service de ce poste s'il ne répond plus. Vrai : il répond.
    async fn relancer(&self) -> bool {
        if self.client.health().await.is_ok() {
            return true;
        }
        if !self.local {
            return false;
        }
        match service_local::demarrer(&self.client, self.client.base_url()).await {
            Ok(_) => true,
            Err(e) => {
                tracing::warn!(error = %e, "service non relancé");
                false
            }
        }
    }

    async fn ouvrir(&self, session: &str, texte: &str) -> Result<FluxReponse, SdkError> {
        match self.client.converser(session, texte, true).await {
            // Rien n'est parti : relancer le service et renvoyer est sans risque.
            Err(SdkError::Http(e)) if e.is_connect() && self.relancer().await => {
                self.client.converser(session, texte, true).await
            }
            autre => autre,
        }
    }
}

/// Où parler : une conversation, ou le projet où en créer une.
#[derive(Clone)]
pub struct Lieu {
    pub session: Option<String>,
    pub projet: String,
    pub permission: Option<TrustLevel>,
}

/// Envoyer un message et relayer la réponse jusqu'à sa fin.
pub async fn repondre(poste: Poste, lieu: Lieu, texte: String, tour: u64, fil: Fil) {
    let erreur = match converser(&poste, lieu, &texte, tour, &fil).await {
        Ok(()) => None,
        Err(e) => {
            let mut dit = expliquer(&e);
            if matches!(e, SdkError::Sse(_)) && poste.client.health().await.is_err() {
                dit = match poste.local && poste.relancer().await {
                    true => "Le service s'est arrêté pendant la réponse. Il est relancé : la flèche haut rappelle votre message.".into(),
                    false => "Le service s'est arrêté pendant la réponse et ne redémarre pas. `locaryn daemon logs` dit pourquoi.".into(),
                };
            }
            Some(dit)
        }
    };
    dire(&fil, Nouvelle::Fin { tour, erreur });
}

async fn converser(
    poste: &Poste,
    lieu: Lieu,
    texte: &str,
    tour: u64,
    fil: &Fil,
) -> Result<(), SdkError> {
    let session = match lieu.session {
        Some(s) => s,
        None => {
            let s = creer(poste, &lieu.projet, lieu.permission).await?;
            dire(fil, Nouvelle::Session(s.clone()));
            s
        }
    };
    let flux = poste.ouvrir(&session, texte).await?;
    relayer(flux, tour, fil).await
}

/// Une conversation n'existe qu'à son premier message : ouvrir le programme
/// puis le quitter ne doit pas remplir la liste de conversations vides.
async fn creer(
    poste: &Poste,
    projet: &str,
    permission: Option<TrustLevel>,
) -> Result<String, SdkError> {
    let session = match poste.client.create_session(projet).await {
        Err(SdkError::Http(e)) if e.is_connect() && poste.relancer().await => {
            poste.client.create_session(projet).await?
        }
        autre => autre?,
    };
    let id = session.id.to_string();
    if permission.is_some() {
        poste.client.set_session_trust(&id, permission).await?;
    }
    Ok(id)
}

async fn relayer(mut flux: FluxReponse, tour: u64, fil: &Fil) -> Result<(), SdkError> {
    while let Some(evenement) = flux.next().await {
        let evenement = evenement?;
        dire(fil, Nouvelle::Flux { tour, evenement });
    }
    Ok(())
}

/// Suivre une réponse déjà commencée ailleurs.
pub async fn suivre(flux: FluxReponse, tour: u64, fil: Fil) {
    let erreur = relayer(flux, tour, &fil).await.err().map(|e| expliquer(&e));
    dire(&fil, Nouvelle::Fin { tour, erreur });
}

/// Remettre un message au modèle qui travaille.
pub async fn deposer(poste: Poste, session: String, id: String, texte: String, fil: Fil) {
    if let Err(e) = poste.client.deposer(&session, &id, &texte).await {
        let raison = expliquer(&e);
        dire(&fil, Nouvelle::NonRemis { id, raison });
    }
}

/// Reprendre les messages que le modèle n'a pas lus.
pub(super) async fn retirer(poste: Poste, session: String, file: Vec<EnFile>, fil: Fil) {
    let mut repris = Vec::new();
    for EnFile { id, texte, remis } in file {
        if !remis {
            repris.push(texte);
            continue;
        }
        match poste.client.reprendre(&session, &id).await {
            Ok(true) => repris.push(texte),
            Ok(false) => {}
            Err(e) => avis(
                &fil,
                format!("Message en attente perdu : {}", expliquer(&e)),
                true,
            ),
        }
    }
    dire(&fil, Nouvelle::Retires(repris));
}

pub async fn arreter(poste: Poste, session: String, fil: Fil) {
    if let Err(e) = poste.client.cancel_session(&session).await {
        avis(
            &fil,
            format!("Arrêt non transmis : {}", expliquer(&e)),
            true,
        );
    }
}

/// Répondre à une demande d'accord. Une réponse tardive se dit sans gravité.
pub async fn accorder(
    poste: Poste,
    call_id: String,
    tool: String,
    portee: Option<&'static str>,
    fil: Fil,
) {
    let portee_dite = portee.unwrap_or("once");
    let reponse = poste
        .client
        .answer_approval(&call_id, &tool, portee.is_some(), portee_dite)
        .await;
    if let Err(e) = reponse {
        avis(&fil, expliquer(&e), false);
    }
}

pub async fn repondre_question(
    poste: Poste,
    id: String,
    choix: Option<String>,
    texte: Option<String>,
    fil: Fil,
) {
    let reponse = match (&choix, &texte) {
        (None, None) => poste.client.passer_question(&id).await,
        _ => {
            poste
                .client
                .repondre_question(&id, choix.as_deref(), texte.as_deref())
                .await
        }
    };
    if let Err(e) = reponse {
        avis(&fil, expliquer(&e), false);
    }
}

/// Les questions en attente. Un raté se rattrape au passage suivant.
pub async fn questions(poste: Poste, fil: Fil) {
    match poste.client.questions().await {
        Ok(q) => dire(&fil, Nouvelle::Questions(q)),
        Err(e) => tracing::debug!(error = %e, "questions non lues"),
    }
}

pub async fn lire_l_equipe(poste: Poste, session: String, fil: Fil) {
    match poste.client.sous_agents(&session).await {
        Ok(e) => dire(&fil, Nouvelle::Equipe(e)),
        Err(e) => tracing::debug!(error = %e, "sous-agents non lus"),
    }
}

/// Le modèle est-il en train de se charger ?
pub async fn sonder_le_moteur(poste: Poste, fil: Fil) {
    let Ok(rangs) = poste.client.supervisor_status().await else {
        return;
    };
    let vide = Vec::new();
    let moteurs = rangs.as_array().unwrap_or(&vide);
    let vit = |r: &&serde_json::Value| r["child_alive"] == true;
    let etat = match moteurs.iter().find(vit) {
        Some(r) if r["healthy"] == true => Moteur::Pret,
        Some(_) => Moteur::Charge,
        None => Moteur::Inconnu,
    };
    dire(&fil, Nouvelle::Moteur(etat));
}

/// Relire le modèle actif, la permission et l'occupation de la fenêtre.
pub async fn situer(poste: Poste, session: Option<String>, fil: Fil) {
    if let Ok(s) = poste.client.health().await {
        dire(
            &fil,
            Nouvelle::Modele(s.active_provider.and_then(|p| p.model)),
        );
    }
    let Some(session) = session else { return };
    if let Ok(p) = poste.client.permission(&session).await {
        dire(&fil, Nouvelle::Permission(p));
    }
    if let Ok(c) = poste.client.contexte(&session).await {
        dire(&fil, Nouvelle::Contexte(c));
    }
}

pub async fn changer_de_permission(poste: Poste, session: String, p: TrustLevel, fil: Fil) {
    match poste.client.set_session_trust(&session, Some(p)).await {
        Ok(_) => dire(&fil, Nouvelle::Permission(p)),
        Err(e) => avis(
            &fil,
            format!("Permission inchangée : {}", expliquer(&e)),
            true,
        ),
    }
}

/// Les conversations du projet qui ont servi, la plus récente d'abord.
pub async fn conversations(poste: &Poste, projet: &str) -> Result<Vec<Session>, SdkError> {
    let mut sessions = poste.client.list_sessions(projet).await?;
    sessions.retain(|s| s.last_message_at.is_some());
    sessions.sort_by_key(|s| std::cmp::Reverse(s.last_message_at));
    Ok(sessions)
}

pub async fn lister_les_conversations(poste: Poste, projet: String, fil: Fil) {
    match conversations(&poste, &projet).await {
        Ok(l) if l.is_empty() => avis(
            &fil,
            "Aucune conversation dans ce projet pour l'instant.",
            false,
        ),
        Ok(l) => {
            let entrees = l.iter().map(entree_de_conversation).collect();
            dire(&fil, Nouvelle::Menu(Sujet::Conversations, entrees));
        }
        Err(e) => avis(&fil, expliquer(&e), true),
    }
}

fn entree_de_conversation(s: &Session) -> Entree {
    let titre = s.title.as_deref().filter(|t| !t.trim().is_empty());
    let quand = s.last_message_at.map(quand).unwrap_or_default();
    Entree::nouvelle(&s.id.to_string(), titre.unwrap_or("Sans titre"), &quand)
}

/// « il y a 5 min », « hier à 14:02 », « le 12/11 à 09:30 », à l'heure d'ici.
pub fn quand(d: chrono::DateTime<chrono::Utc>) -> String {
    let ici = d.with_timezone(&chrono::Local);
    let maintenant = chrono::Local::now();
    let ecart = maintenant.signed_duration_since(ici);
    let jours = (maintenant.date_naive() - ici.date_naive()).num_days();
    match (ecart.num_minutes(), jours) {
        (0, _) => "à l'instant".into(),
        (m @ 1..=59, _) => format!("il y a {m} min"),
        (_, 0) => format!("aujourd'hui à {}", ici.format("%H:%M")),
        (_, 1) => format!("hier à {}", ici.format("%H:%M")),
        _ => format!("le {}", ici.format("%d/%m/%Y à %H:%M")),
    }
}

pub async fn reprendre(poste: Poste, id: String, fil: Fil) {
    match charger(&poste, &id).await {
        Ok(r) => dire(&fil, Nouvelle::Reprise(Box::new(r))),
        Err(e) => avis(
            &fil,
            format!("Conversation illisible : {}", expliquer(&e)),
            true,
        ),
    }
}

pub async fn charger(poste: &Poste, id: &str) -> Result<Reprise, SdkError> {
    let session = poste.client.get_session(id).await?;
    let messages = poste.client.list_messages(id).await?;
    let permission = poste.client.permission(id).await.ok();
    let flux = poste.client.suivre(id).await?;
    Ok(Reprise {
        session,
        messages,
        permission,
        flux,
    })
}

/// Les derniers messages tapés dans ce projet, pour la flèche haut.
pub async fn anciens(poste: Poste, projet: String, fil: Fil) {
    const CONVERSATIONS: usize = 3;
    let Ok(sessions) = conversations(&poste, &projet).await else {
        return;
    };
    let mut textes = Vec::new();
    for s in sessions.iter().take(CONVERSATIONS).rev() {
        if let Ok(messages) = poste.client.list_messages(&s.id.to_string()).await {
            textes.extend(super::reprise::demandes(&messages));
        }
    }
    dire(&fil, Nouvelle::Anciens(textes));
}

/// Les modèles de conversation installés sur le poste du service.
async fn modeles_installes(poste: &Poste) -> Result<Vec<String>, SdkError> {
    let lus = poste.client.list_media_models(Some("chat")).await?;
    let noms = lus["models"].as_array().cloned().unwrap_or_default();
    let nom = |n: &serde_json::Value| n.as_str().map(str::to_string);
    Ok(noms.iter().filter_map(nom).collect())
}

/// Aucun modèle n'est choisi : dire comment en avoir un.
pub async fn conseiller_un_modele(poste: Poste, fil: Fil) {
    match modeles_installes(&poste).await {
        Ok(l) if l.is_empty() => avis(&fil, SANS_MODELE, false),
        Ok(_) => avis(
            &fil,
            "Aucun modèle choisi. /modele montre les vôtres.",
            false,
        ),
        Err(e) => tracing::debug!(error = %e, "modèles non lus"),
    }
}

pub async fn lister_les_modeles(poste: Poste, actif: Option<String>, fil: Fil) {
    let noms = match modeles_installes(&poste).await {
        Ok(v) => v,
        Err(e) => return avis(&fil, expliquer(&e), true),
    };
    let entrees: Vec<Entree> = noms
        .iter()
        .map(|n| {
            let detail = if actif.as_deref() == Some(n) {
                "utilisé"
            } else {
                ""
            };
            let libelle = nom_de_modele(n);
            Entree::nouvelle(n, &libelle, detail)
        })
        .collect();
    if entrees.is_empty() {
        return avis(&fil, SANS_MODELE, false);
    }
    dire(&fil, Nouvelle::Menu(Sujet::Modeles, entrees));
}

/// Le nom d'un modèle sans son dossier ni son extension.
pub fn nom_de_modele(chemin: &str) -> String {
    let fichier = chemin.rsplit(['/', '\\']).next().unwrap_or(chemin);
    fichier.strip_suffix(".gguf").unwrap_or(fichier).to_string()
}

/// Passer à un modèle installé, et le charger tout de suite.
pub async fn charger_le_modele(poste: Poste, nom: String, fil: Fil) {
    let court = nom_de_modele(&nom);
    match poste
        .client
        .start_local(ProviderEngine::LlamaCpp, Some(&nom))
        .await
    {
        Ok(_) => {
            avis(&fil, format!("{court} est prêt."), false);
            dire(&fil, Nouvelle::Modele(Some(nom)));
        }
        Err(e) => avis(
            &fil,
            format!("{court} ne démarre pas : {}", expliquer(&e)),
            true,
        ),
    }
    dire(&fil, Nouvelle::Telechargement(None));
}

/// Télécharger un modèle en montrant l'avancement, puis le charger.
pub async fn installer_le_modele(poste: Poste, nom: String, fil: Fil) {
    match telecharger(&poste, &nom, &fil).await {
        Ok(fichier) => {
            dire(&fil, Nouvelle::Telechargement(Some(chargement(&fichier))));
            charger_le_modele(poste, fichier, fil).await;
        }
        Err(e) => {
            dire(&fil, Nouvelle::Telechargement(None));
            avis(&fil, format!("{nom} n'a pas été installé : {e}"), true);
        }
    }
}

/// L'avancement d'un chargement : on n'en connaît pas la durée.
pub fn chargement(modele: &str) -> Avancement {
    Avancement {
        nom: nom_de_modele(modele),
        recu: 0,
        total: None,
        etape: Some("Charge le modèle".into()),
    }
}

async fn telecharger(poste: &Poste, nom: &str, fil: &Fil) -> Result<String, String> {
    let flux = poste
        .client
        .pull_model("", nom, None, None, None, None)
        .await
        .map_err(|e| expliquer(&e))?;
    let mut flux = Box::pin(flux);
    let mut tampon = Vec::new();
    while let Some(octets) = flux.next().await {
        tampon.extend_from_slice(&octets.map_err(|e| expliquer(&e))?);
        while let Some(fin) = tampon.iter().position(|o| *o == b'\n') {
            let ligne: Vec<u8> = tampon.drain(..=fin).collect();
            let Some(point) = point_d_avancement(&ligne) else {
                continue;
            };
            if let Some(e) = point["error"].as_str() {
                return Err(e.to_string());
            }
            if point["done"] == true {
                return Ok(point["name"].as_str().unwrap_or(nom).to_string());
            }
            let avancement = Avancement {
                nom: nom_de_modele(nom),
                recu: point["downloaded"].as_u64().unwrap_or(0),
                total: point["total"].as_u64(),
                etape: point["message"].as_str().map(str::to_string),
            };
            dire(fil, Nouvelle::Telechargement(Some(avancement)));
        }
    }
    Err("le téléchargement s'est arrêté avant la fin".into())
}

fn point_d_avancement(ligne: &[u8]) -> Option<serde_json::Value> {
    let texte = std::str::from_utf8(ligne).ok()?;
    serde_json::from_str(texte.strip_prefix("data:")?.trim()).ok()
}

impl Avancement {
    /// « 1,2 Go sur 4,5 Go », quand il y a de quoi compter.
    pub fn compte(&self) -> Option<String> {
        match (self.recu, self.total) {
            (0, None) => None,
            (r, Some(t)) => Some(format!("{} sur {}", poids(r), poids(t))),
            (r, None) => Some(poids(r)),
        }
    }
}

pub async fn compresser(poste: Poste, session: String, fil: Fil) {
    let fait = poste.client.compresser(&session).await;
    dire(&fil, Nouvelle::Compresse(fait.map_err(|e| expliquer(&e))));
}

pub async fn lire_la_commande(poste: Poste, conversation: String, session: String, fil: Fil) {
    match poste.client.commande(&conversation, &session).await {
        Ok(etat) => dire(&fil, Nouvelle::Commande { session, etat }),
        Err(e) => tracing::debug!(error = %e, "commande non lue"),
    }
}

/// Ce que la personne fait d'une commande ouverte.
pub enum Envoi {
    Texte(String),
    Touche(&'static str),
    Arret,
}

pub async fn agir_sur_la_commande(
    poste: Poste,
    conversation: String,
    session: String,
    envoi: Envoi,
    fil: Fil,
) {
    let c = &poste.client;
    let ici = conversation.as_str();
    let fait = match &envoi {
        Envoi::Texte(t) => c.repondre_commande(ici, &session, Some(t), &[]).await,
        Envoi::Touche(t) => c.repondre_commande(ici, &session, None, &[t]).await,
        Envoi::Arret => c.arreter_commande(ici, &session).await,
    };
    if let Err(e) = fait {
        avis(&fil, expliquer(&e), true);
    }
    lire_la_commande(poste, conversation, session, fil).await;
}

/// Chercher où d'autres réponses s'écrivent, dans les conversations récentes.
pub async fn chercher_les_directs(poste: Poste, projet: String, ici: Option<String>, fil: Fil) {
    const RECENTES: usize = 12;
    let Ok(sessions) = conversations(&poste, &projet).await else {
        return;
    };
    let mut directs = Vec::new();
    for s in sessions.into_iter().take(RECENTES) {
        let id = s.id.to_string();
        if ici.as_deref() == Some(id.as_str()) {
            continue;
        }
        if let Ok(Some(_)) = poste.client.suivre(&id).await {
            directs.push((id, s.title.unwrap_or_else(|| "Sans titre".into())));
        }
    }
    dire(&fil, Nouvelle::EnDirect(directs));
}

/// Suivre une autre conversation, sans quitter la sienne.
pub async fn observer(poste: Poste, session: String, fil: Fil) {
    if let Ok(Some(mut flux)) = poste.client.suivre(&session).await {
        while let Some(Ok(evenement)) = flux.next().await {
            let session = session.clone();
            dire(
                &fil,
                Nouvelle::Suivi {
                    session,
                    evenement: Some(evenement),
                },
            );
        }
    }
    dire(
        &fil,
        Nouvelle::Suivi {
            session,
            evenement: None,
        },
    );
}

pub async fn lister_les_fichiers(racine: std::path::PathBuf, fil: Fil) {
    let lus = tokio::task::spawn_blocking(move || super::fichiers::lister(&racine)).await;
    match lus {
        Ok(f) => dire(&fil, Nouvelle::Fichiers(f)),
        Err(e) => avis(&fil, format!("Dossier illisible : {e}"), false),
    }
}

/// Juger la réponse contre l'objectif.
pub async fn juger(poste: Poste, objectif: String, reponse: String, tour: u64, fil: Fil) {
    let verdict = super::objectif::juger(&poste, &objectif, &reponse).await;
    dire(&fil, Nouvelle::Verdict { tour, verdict });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn un_modele_se_nomme_sans_son_chemin() {
        assert_eq!(
            nom_de_modele("unsloth__Qwen/Qwen3.5-4B-Q4.gguf"),
            "Qwen3.5-4B-Q4"
        );
        assert_eq!(nom_de_modele("gpt-oss-20b"), "gpt-oss-20b");
    }

    #[test]
    fn une_panne_se_dit_sans_jargon() {
        let e = SdkError::Api {
            code: "x".into(),
            message: "Rien à compresser.".into(),
            status: 422,
        };
        assert_eq!(expliquer(&e), "Rien à compresser.");
        assert!(!expliquer(&SdkError::StreamEnded).contains("SSE"));
    }

    #[test]
    fn une_date_se_dit_par_rapport_a_maintenant() {
        let il_y_a = |m| quand(chrono::Utc::now() - chrono::Duration::minutes(m));
        assert_eq!(il_y_a(0), "à l'instant");
        assert_eq!(il_y_a(5), "il y a 5 min");
        assert!(il_y_a(60 * 24 * 40).starts_with("le "));
    }

    #[test]
    fn un_point_de_telechargement_se_lit() {
        let p = point_d_avancement(b"data: {\"downloaded\":5,\"total\":null}\n").expect("lu");
        assert_eq!(p["downloaded"], 5);
        assert!(point_d_avancement(b": keep-alive\n").is_none());
    }
}
