//! Les sous-agents d'une réponse servie ici.
//!
//! Le modèle confie plusieurs tâches d'un coup ; elles avancent en même temps,
//! chacune dans son fil, et l'appel rend tous les comptes rendus. L'appel dure
//! donc le temps du travail : le modèle les lit au même tour, et arrêter la
//! réponse arrête l'équipe. Chaque fil se suit comme n'importe quelle réponse
//! en cours, par `GET /v1/sessions/:agent/live`.
//!
//!   GET /v1/sessions/:id/agents — l'équipe au travail de cette conversation

use crate::live;
use axum::extract::Path;
use axum::Json;
use futures::StreamExt;
use locaryn_agent_runtime::compaction::sans_marqueurs;
use locaryn_agent_runtime::host_tools::{HostTools, HostToolsHandle};
use locaryn_agent_runtime::tools::{Risk, ToolResult, ToolSpec};
use locaryn_agent_runtime::{commande, Agent, AgentInput, OpenAiCompatAgent};
use locaryn_events::{LogLevel, StreamEvent};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{Arc, LazyLock, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tokio::sync::Notify;
use uuid::Uuid;

const OUTIL: &str = "lancer_sous_agents";
/// Au-delà, un sous-agent bloqué retiendrait la conversation.
const LIMITE: Duration = Duration::from_secs(20 * 60);
/// Une équipe plus grande se gêne plus qu'elle n'avance.
const EQUIPE_MAX: usize = 6;
/// Longueur montrée d'un argument d'outil : jamais un fichier entier.
const ARGUMENT_MAX: usize = 160;

#[derive(Debug, Clone, Deserialize)]
struct Tache {
    tache: String,
    #[serde(default)]
    nom: String,
    #[serde(default)]
    etape: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Etat {
    EnCours,
    AttendUnAccord,
    Fini,
    Echec,
}

/// Où en est un sous-agent, tel que les clients le lisent.
#[derive(Debug, Clone, Serialize)]
pub struct Fiche {
    /// L'identifiant de son fil, à suivre par `/live`.
    id: Uuid,
    nom: String,
    etape: Option<String>,
    etat: Etat,
    /// Combien d'outils il a utilisés, et le dernier.
    actions: usize,
    outil: Option<Value>,
    /// La demande d'accord qui l'arrête, telle que son fil l'a émise.
    accord: Option<StreamEvent>,
    secondes: u64,
    #[serde(skip)]
    debut: Instant,
}

/// Une équipe au travail, et de quoi l'arrêter.
struct Equipe {
    fiches: Vec<Fiche>,
    arret: Arc<Notify>,
}

static EQUIPES: LazyLock<Mutex<HashMap<Uuid, Equipe>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

fn verrou() -> MutexGuard<'static, HashMap<Uuid, Equipe>> {
    // Rien que de l'affichage : un verrou empoisonné se reprend.
    EQUIPES.lock().unwrap_or_else(|e| e.into_inner())
}

fn noter(parent: Uuid, agent: Uuid, changer: impl FnOnce(&mut Fiche)) {
    let mut equipes = verrou();
    let fiche = equipes
        .get_mut(&parent)
        .and_then(|e| e.fiches.iter_mut().find(|f| f.id == agent));
    if let Some(f) = fiche {
        changer(f);
    }
}

pub async fn lister(Path(parent): Path<Uuid>) -> Json<Vec<Fiche>> {
    let equipes = verrou();
    let mut fiches = equipes
        .get(&parent)
        .map_or(Vec::new(), |e| e.fiches.clone());
    for f in &mut fiches {
        if matches!(f.etat, Etat::EnCours | Etat::AttendUnAccord) {
            f.secondes = f.debut.elapsed().as_secs();
        }
    }
    Json(fiches)
}

/// La personne arrête la réponse : son équipe s'arrête avec elle.
pub fn arreter(parent: Uuid) {
    if let Some(e) = verrou().get(&parent) {
        e.arret.notify_one();
    }
}

/// L'outil à prêter à cette réponse. Seulement dans un dossier : une simple
/// conversation n'a pas de travail à répartir.
pub fn pour(parent: &AgentInput, endpoint: &str) -> Option<HostToolsHandle> {
    parent.project_path.as_ref()?;
    // Un sous-agent n'en lance pas d'autres, et ne pose pas de question : la
    // personne ne l'a pas lancé elle-même.
    let modele = AgentInput {
        host_tools: None,
        question: None,
        mailbox: None,
        history: Vec::new(),
        images: Vec::new(),
        ..parent.clone()
    };
    Some(HostToolsHandle::new(Chef {
        parent: parent.session_id,
        modele,
        endpoint: endpoint.to_string(),
    }))
}

struct Chef {
    parent: Uuid,
    modele: AgentInput,
    endpoint: String,
}

fn description() -> ToolSpec {
    ToolSpec {
        name: OUTIL.into(),
        description: "Confie plusieurs tâches indépendantes à des sous-agents qui travaillent en \
                      même temps, chacun avec tes outils, puis rend leurs comptes rendus. Utile \
                      pour un travail qui se découpe ; inutile pour une seule action simple."
            .into(),
        input_schema: json!({
            "type": "object",
            "required": ["taches"],
            "properties": {
                "taches": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": EQUIPE_MAX,
                    "items": {
                        "type": "object",
                        "required": ["tache"],
                        "properties": {
                            "tache": { "type": "string", "description": "Ce qu'il doit faire, complet : il ne voit pas la conversation." },
                            "nom": { "type": "string", "description": "Un nom court pour le reconnaître." },
                            "etape": { "type": "string", "description": "L'étape du travail, d'un mot : Explorer, Écrire, Vérifier." }
                        }
                    }
                }
            }
        }),
        risk: Risk::Low,
        required_permissions: Vec::new(),
    }
}

#[async_trait::async_trait]
impl HostTools for Chef {
    fn specs(&self) -> Vec<ToolSpec> {
        vec![description()]
    }

    async fn call(&self, outil: &str, args: &Value) -> ToolResult {
        let rendu = |ok, output| ToolResult {
            ok,
            output,
            artifact: None,
        };
        if outil != OUTIL {
            return rendu(false, format!("outil inconnu : {outil}"));
        }
        match lire_les_taches(args) {
            Ok(taches) => rendu(true, self.mener(taches).await),
            Err(e) => rendu(false, e),
        }
    }
}

fn lire_les_taches(args: &Value) -> Result<Vec<Tache>, String> {
    // Un petit modèle rend parfois le tableau écrit dans une chaîne.
    let lues: Result<Vec<Tache>, _> = match &args["taches"] {
        Value::String(s) => serde_json::from_str(s),
        autre => serde_json::from_value(autre.clone()),
    };
    let mut taches =
        lues.map_err(|e| format!("`taches` attendu : un tableau de {{tache, nom, etape}} ({e})"))?;
    taches.retain(|t| !t.tache.trim().is_empty());
    match taches.len() {
        0 => Err("`taches` est vide : dis ce que chaque sous-agent doit faire.".into()),
        n if n > EQUIPE_MAX => Err(format!("{EQUIPE_MAX} sous-agents au plus à la fois.")),
        _ => Ok(taches),
    }
}

/// Rend tout ce qu'une équipe tenait, même si son appel est abandonné.
struct Retraite {
    parent: Uuid,
    agents: Vec<Uuid>,
}

impl Drop for Retraite {
    fn drop(&mut self) {
        verrou().remove(&self.parent);
        for a in &self.agents {
            live::fermer(*a);
            commande::fermer_conversation(*a);
        }
    }
}

impl Chef {
    async fn mener(&self, taches: Vec<Tache>) -> String {
        let equipe: Vec<(Uuid, Tache)> = taches.into_iter().map(|t| (Uuid::new_v4(), t)).collect();
        let arret = Arc::new(Notify::new());
        let _retraite = self.inscrire(&equipe, arret.clone());
        let travail = futures::future::join_all(equipe.iter().map(|(id, t)| self.confier(*id, t)));
        tokio::select! {
            rendus = travail => rendus.join("\n\n"),
            () = arret.notified() => "Arrêtés par la personne avant la fin.".into(),
        }
    }

    fn inscrire(&self, equipe: &[(Uuid, Tache)], arret: Arc<Notify>) -> Retraite {
        let fiches = equipe.iter().map(|(id, t)| Fiche {
            id: *id,
            nom: nommer(t),
            etape: t.etape.clone().filter(|e| !e.trim().is_empty()),
            etat: Etat::EnCours,
            actions: 0,
            outil: None,
            accord: None,
            secondes: 0,
            debut: Instant::now(),
        });
        let equipe_au_travail = Equipe {
            fiches: fiches.collect(),
            arret,
        };
        verrou().insert(self.parent, equipe_au_travail);
        let agents: Vec<Uuid> = equipe.iter().map(|(id, _)| *id).collect();
        agents.iter().for_each(|a| live::ouvrir(*a));
        Retraite {
            parent: self.parent,
            agents,
        }
    }

    /// Mener une tâche à son terme, et rendre son compte rendu titré.
    async fn confier(&self, id: Uuid, t: &Tache) -> String {
        let fait = match tokio::time::timeout(LIMITE, self.travailler(id, &t.tache)).await {
            Ok(f) => f,
            Err(_) => Err("temps écoulé avant la fin".into()),
        };
        let etat = if fait.is_ok() {
            Etat::Fini
        } else {
            Etat::Echec
        };
        noter(self.parent, id, |f| {
            f.etat = etat;
            f.accord = None;
            f.secondes = f.debut.elapsed().as_secs();
        });
        match fait {
            Ok(texte) => format!("## {}\n{texte}", nommer(t)),
            Err(raison) => format!("## {} — échec\n{raison}", nommer(t)),
        }
    }

    async fn travailler(&self, id: Uuid, tache: &str) -> Result<String, String> {
        let entree = AgentInput {
            session_id: id,
            message: format!(
                "Tâche confiée par la conversation principale :\n{tache}\n\nTravaille seul \
                 jusqu'au bout avec tes outils, puis termine par un compte rendu : ce que tu as \
                 fait, ce que tu as trouvé, ce qui reste."
            ),
            ..self.modele.clone()
        };
        let agent =
            OpenAiCompatAgent::with_defaults(Some(&self.endpoint), self.modele.model.as_deref());
        let mut flux = agent.run(entree).await.map_err(|e| e.to_string())?;
        let (mut texte, mut erreur) = (String::new(), None);
        while let Some(ev) = flux.next().await {
            live::publier(id, &ev);
            self.suivre(id, &ev);
            match ev {
                StreamEvent::Token { text } => texte.push_str(&text),
                // Ce qui précède un outil annonce le travail ; le compte rendu
                // est ce qui le suit.
                StreamEvent::ToolCall { .. } => texte.clear(),
                StreamEvent::Log {
                    level: LogLevel::Error,
                    msg,
                    ..
                } => erreur = Some(msg),
                _ => {}
            }
        }
        let rendu = sans_marqueurs(&texte);
        match rendu.trim() {
            "" => Err(erreur.unwrap_or_else(|| "le modèle n'a rendu aucun compte rendu".into())),
            r => Ok(r.to_string()),
        }
    }

    fn suivre(&self, id: Uuid, ev: &StreamEvent) {
        match ev {
            StreamEvent::ToolCall { tool, args, .. } => noter(self.parent, id, |f| {
                f.actions += 1;
                f.outil = Some(json!({ "tool": tool, "args": alleger(args) }));
            }),
            StreamEvent::ToolApproval { .. } => noter(self.parent, id, |f| {
                f.etat = Etat::AttendUnAccord;
                f.accord = Some(ev.clone());
            }),
            // La première sortie dit que l'accord est donné.
            StreamEvent::ToolOutput { .. } | StreamEvent::ToolResult { .. } => {
                noter(self.parent, id, |f| {
                    f.etat = Etat::EnCours;
                    f.accord = None;
                })
            }
            _ => {}
        }
    }
}

fn nommer(t: &Tache) -> String {
    match t.nom.trim() {
        "" => couper(t.tache.trim().lines().next().unwrap_or(""), 40),
        nom => couper(nom, 40),
    }
}

fn couper(t: &str, max: usize) -> String {
    match t.char_indices().nth(max) {
        Some((i, _)) => format!("{}…", &t[..i]),
        None => t.to_string(),
    }
}

/// Les arguments d'un appel, sans les contenus qu'ils transportent.
fn alleger(args: &Value) -> Value {
    let Some(champs) = args.as_object() else {
        return Value::Null;
    };
    champs
        .iter()
        .map(|(cle, v)| match v.as_str() {
            Some(s) => (cle.clone(), Value::String(couper(s, ARGUMENT_MAX))),
            None => (cle.clone(), v.clone()),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn les_taches_se_lisent_meme_ecrites_dans_une_chaine() {
        let t = json!([{ "tache": "lire", "nom": "Lecture" }, { "tache": " " }]);
        assert_eq!(lire_les_taches(&json!({ "taches": t })).unwrap().len(), 1);
        let chaine = json!({ "taches": t.to_string() });
        assert_eq!(nommer(&lire_les_taches(&chaine).unwrap()[0]), "Lecture");
        assert!(lire_les_taches(&json!({ "taches": [] })).is_err());
        assert!(lire_les_taches(&json!({})).is_err());
    }

    #[test]
    fn un_contenu_ne_part_pas_entier_vers_l_ecran() {
        let leger = alleger(&json!({ "path": "a.rs", "content": "é".repeat(5_000), "n": 3 }));
        assert_eq!(leger["path"], "a.rs");
        assert_eq!(leger["content"].as_str().unwrap().chars().count(), 161);
        assert_eq!(leger["n"], 3);
    }
}
