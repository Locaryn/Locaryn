//! Les sous-agents : une tâche confiée par la conversation principale, qui
//! tourne en arrière-plan pendant que la conversation continue.
//!
//! La conversation choisit le modèle de chaque sous-agent (`lister_modeles`) :
//! celui chargé sur cette machine, ou un modèle d'un catalogue branché
//! (ceux qu'apportent les morphs). Le sous-agent travaille avec les mêmes outils et
//! les mêmes permissions que la conversation, sans pouvoir lancer à son tour
//! d'autres sous-agents. Son fil part vers l'interface (onglet « Tâches ») et,
//! à la fin, son compte rendu revient dans la conversation qui l'a lancé :
//! remis au modèle s'il travaille encore, sinon envoyé comme message pour qu'il
//! reprenne avec.

use crate::Core;
use futures::StreamExt;
use locaryn_agent_runtime::{Agent, AgentInput, OpenAiCompatAgent};
use locaryn_cloud_providers as cloud;
use locaryn_events::StreamEvent;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

/// Le nom réservé au modèle chargé sur cette machine.
pub const LOCAL: &str = "local";

/// Le temps laissé à un sous-agent quand la conversation n'en dit rien.
pub const MINUTES_DEFAUT: u64 = 20;
/// Le plus long qu'on accepte : au-delà, un sous-agent bloqué tournait des heures.
pub const MINUTES_MAX: u64 = 120;

/// Le temps accordé, borné : `None` ou 0 → la valeur par défaut.
fn duree_accordee(minutes: Option<u64>) -> std::time::Duration {
    let m = minutes
        .filter(|m| *m > 0)
        .unwrap_or(MINUTES_DEFAUT)
        .min(MINUTES_MAX);
    std::time::Duration::from_secs(m * 60)
}

/// Ce que l'interface reçoit d'un sous-agent, au fil de son travail.
#[derive(Debug, Clone, Serialize)]
pub struct EvenementSousAgent {
    pub id: String,
    /// La conversation qui l'a lancé.
    pub parent: String,
    pub nom: String,
    pub modele: String,
    /// `debut`, `jeton`, `outil`, `accord`, `fin`, `echec`.
    pub phase: &'static str,
    pub texte: String,
    /// Phase `accord` : la demande d'autorisation, telle que le fil l'émet.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub accord: Option<serde_json::Value>,
    /// Phase `outil` : ce que vise l'appel (un chemin, une commande…).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    /// L'étape du travail à laquelle il appartient, quand la conversation l'a
    /// nommée en le lançant.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub etape: Option<String>,
    /// Le temps accordé, en secondes : la tuile montre ce qu'il reste.
    pub limite_s: u64,
}

/// Le plus long qu'on montre de la cible d'un outil, en caractères.
const CIBLE_MAX: usize = 160;

/// Ce que vise un appel d'outil, pour le lire sans dérouler ses arguments :
/// le chemin, la commande, l'adresse ou la recherche — jamais un contenu.
fn cible_de_l_outil(args: &serde_json::Value) -> Option<String> {
    const CLES: &[&str] = &[
        "path",
        "file_path",
        "file",
        "command",
        "cmd",
        "url",
        "query",
        "pattern",
        "name",
    ];
    CLES.iter()
        .filter_map(|cle| args.get(*cle)?.as_str())
        .filter_map(|texte| texte.lines().next())
        .map(str::trim)
        .find(|ligne| !ligne.is_empty())
        .map(|ligne| ligne.chars().take(CIBLE_MAX).collect())
}

/// Où envoyer les requêtes d'un modèle choisi.
struct Cible {
    endpoint: String,
    modele: Option<String>,
    cle: Option<String>,
    libelle: String,
    /// Le client d'un autre PC Locaryn, qui croit son autorité.
    http: Option<reqwest::Client>,
}

fn hote(core: &Core) -> cloud::Host<'_> {
    cloud::Host {
        storage: &core.storage,
        data_dir: &core.data_dir,
        http: &core.http,
        keychain: core.keychain.as_ref(),
    }
}

/// Les modèles qu'un sous-agent peut utiliser, en texte pour le modèle.
pub async fn lister(core: &Core) -> String {
    let mut lignes = Vec::new();
    match core.storage.providers.active().await.ok().flatten() {
        Some(p) => {
            let nom = p
                .model
                .as_deref()
                .map(|m| m.rsplit(['/', '\\']).next().unwrap_or(m).to_string())
                .unwrap_or_else(|| "modèle actif".into());
            lignes.push(format!(
                "- `{LOCAL}` : {nom}, le modèle de cette machine (partagé avec la conversation)."
            ));
        }
        None => lignes.push(format!(
            "- `{LOCAL}` : aucun modèle actif sur cette machine."
        )),
    }
    let h = hote(core);
    for p in cloud::declared(&h).await {
        let local = p.manifest.local.is_some();
        if cloud::stored_key(&h, &p.id).is_none() && !local {
            continue;
        }
        // Une passerelle locale qui gère un compte le dit par `/auth/status` :
        // compte déconnecté, ses modèles échouent tous (« OAuth session
        // expired »). La conversation choisissait l'un d'eux pour un
        // sous-agent, qui rendait un échec au lieu d'un travail.
        if local && compte_deconnecte(&h, &p.id).await {
            lignes.push(format!(
                "- {} : compte non connecté, ses modèles ne répondront pas — ne pas le choisir.",
                p.label()
            ));
            continue;
        }
        let modeles = match cloud::models(&h, &p, false).await {
            Ok(m) => m,
            Err(e) => {
                lignes.push(format!("- {} : indisponible ({e}).", p.label()));
                continue;
            }
        };
        // Les plus utiles d'abord : ceux qui savent appeler des outils, puis
        // les gratuits. Trente suffisent pour choisir sans noyer la fenêtre.
        // Un modèle que la passerelle publie sans pouvoir le servir (son
        // fournisseur n'est pas connecté) échouerait : il n'est pas proposé.
        let mut tries: Vec<_> = modeles.iter().filter(|m| m.pour_le_chat()).collect();
        tries.sort_by_key(|m| {
            (
                !m.supports_tools,
                m.prompt_price_per_m.map(|x| x > 0.0).unwrap_or(true),
            )
        });
        lignes.push(format!("- {} (`{}:<modèle>`) :", p.label(), p.id));
        for m in tries.iter().take(30) {
            let mut traits = Vec::new();
            if m.supports_tools {
                traits.push("outils");
            }
            if m.prompt_price_per_m == Some(0.0) {
                traits.push("gratuit");
            }
            lignes.push(format!(
                "  - `{}:{}`{}",
                p.id,
                m.id,
                if traits.is_empty() {
                    String::new()
                } else {
                    format!(" ({})", traits.join(", "))
                }
            ));
        }
    }
    lignes.join("\n")
}

/// Vrai seulement si la passerelle répond qu'elle n'est pas connectée. Une
/// passerelle sans compte (pas de `/auth/status`) ou injoignable n'est pas
/// jugée ici : sa liste de modèles dira si elle répond.
async fn compte_deconnecte(h: &cloud::Host<'_>, fournisseur: &str) -> bool {
    match cloud::account(h, fournisseur, "status", None).await {
        Ok(etat) => etat.get("logged_in").and_then(serde_json::Value::as_bool) == Some(false),
        Err(_) => false,
    }
}

/// Ce qu'un fil a laissé en route.
#[derive(Default)]
struct Lecture {
    texte: String,
    erreur: Option<String>,
    /// Le temps accordé est écoulé avant la fin du fil.
    expire: bool,
}

/// Lire le fil d'un sous-agent jusqu'au bout ou jusqu'à la limite de temps,
/// et dire comment il a fini.
async fn suivre<F>(
    flux: locaryn_agent_runtime::EventStream,
    limite: std::time::Duration,
    emettre: &F,
) where
    F: Fn(&'static str, String, Option<serde_json::Value>),
{
    let lu = lire_fil(flux, tokio::time::Instant::now() + limite, emettre).await;
    let compte_rendu = locaryn_agent_runtime::compaction::sans_marqueurs(&lu.texte);
    let minutes = limite.as_secs() / 60;
    match (compte_rendu.trim().is_empty(), lu.expire) {
        (true, true) => emettre(
            "echec",
            format!("temps écoulé ({minutes} min) avant le moindre compte rendu"),
            None,
        ),
        (true, false) => emettre("echec", raison_du_vide(lu.erreur, &lu.texte), None),
        (false, true) => emettre(
            "fin",
            format!(
                "Temps écoulé ({minutes} min) : compte rendu partiel.

{compte_rendu}"
            ),
            None,
        ),
        (false, false) => emettre("fin", compte_rendu, None),
    }
}

/// Lire les événements jusqu'à la fin du fil ou l'échéance.
async fn lire_fil<F>(
    mut flux: locaryn_agent_runtime::EventStream,
    echeance: tokio::time::Instant,
    emettre: &F,
) -> Lecture
where
    F: Fn(&'static str, String, Option<serde_json::Value>),
{
    let mut lu = Lecture::default();
    loop {
        let ev = match tokio::time::timeout_at(echeance, flux.next()).await {
            Ok(Some(ev)) => ev,
            Ok(None) => break,
            Err(_) => {
                lu.expire = true;
                break;
            }
        };
        let (texte, erreur) = (&mut lu.texte, &mut lu.erreur);
        match ev {
            StreamEvent::Token { text } => {
                texte.push_str(&text);
                emettre("jeton", text, None);
            }
            StreamEvent::ToolCall { tool, args, .. } => emettre("outil", tool, Some(args)),
            StreamEvent::ToolApproval { .. } => {
                emettre("accord", String::new(), serde_json::to_value(&ev).ok())
            }
            StreamEvent::Log {
                level: locaryn_events::LogLevel::Error,
                msg,
                ..
            } => *erreur = Some(msg),
            _ => {}
        }
    }
    lu
}

/// Pourquoi un sous-agent n'a rien rendu. « N'a rien rendu », seul, ne
/// disait pas qu'un modèle de raisonnement avait épuisé son budget à penser.
fn raison_du_vide(erreur: Option<String>, texte_brut: &str) -> String {
    if let Some(e) = erreur {
        return e;
    }
    if texte_brut.trim().is_empty() {
        "le sous-agent n'a rien rendu : le modèle n'a écrit aucun texte".into()
    } else {
        "le sous-agent n'a rendu que son raisonnement, sans réponse : le modèle a sans doute          épuisé son budget de jetons à réfléchir — confiez la tâche à un autre modèle"
            .into()
    }
}

/// Un sous-agent qui travaille, et de quoi l'arrêter.
struct EnCours {
    id: String,
    nom: String,
    modele: String,
    arret: tokio::task::AbortHandle,
}

type Registre = std::sync::Mutex<std::collections::HashMap<uuid::Uuid, Vec<EnCours>>>;

/// Les sous-agents en cours, par conversation qui les a lancés.
fn registre() -> &'static Registre {
    static REGISTRE: std::sync::OnceLock<Registre> = std::sync::OnceLock::new();
    REGISTRE.get_or_init(Default::default)
}

fn verrou() -> std::sync::MutexGuard<'static, std::collections::HashMap<uuid::Uuid, Vec<EnCours>>> {
    match registre().lock() {
        Ok(g) => g,
        Err(empoisonne) => empoisonne.into_inner(),
    }
}

fn inscrire(parent: uuid::Uuid, agent: EnCours) {
    let mut carte = verrou();
    let liste = carte.entry(parent).or_default();
    liste.retain(|a| !a.arret.is_finished());
    liste.push(agent);
}

fn retirer(parent: uuid::Uuid, id: &str) {
    let mut carte = verrou();
    if let Some(liste) = carte.get_mut(&parent) {
        liste.retain(|a| a.id != id);
        if liste.is_empty() {
            carte.remove(&parent);
        }
    }
}

/// Couper un sous-agent et le dire à l'interface. `false` s'il avait déjà fini.
fn couper(app: &AppHandle, parent: uuid::Uuid, agent: EnCours, raison: &str) -> bool {
    if agent.arret.is_finished() {
        return false;
    }
    agent.arret.abort();
    let ev = EvenementSousAgent {
        id: agent.id,
        parent: parent.to_string(),
        nom: agent.nom,
        modele: agent.modele,
        phase: "echec",
        texte: raison.into(),
        accord: None,
        detail: None,
        etape: None,
        limite_s: 0,
    };
    if let Err(e) = app.emit("sous-agent", ev) {
        tracing::warn!(error = %e, "arrêt de sous-agent non transmis");
    }
    true
}

/// Arrêter les sous-agents d'une conversation — ce que « Stop » doit faire :
/// ils continuaient après l'arrêt de la conversation qui les avait lancés.
pub fn arreter(app: &AppHandle, parent: uuid::Uuid) -> usize {
    let agents = verrou().remove(&parent).unwrap_or_default();
    agents
        .into_iter()
        .filter_map(|a| couper(app, parent, a, "arrêté avec la conversation").then_some(()))
        .count()
}

/// Arrêter un seul sous-agent : la conversation et les autres continuent.
/// Rend `false` s'il est inconnu ou s'il avait déjà fini.
pub fn arreter_un(app: &AppHandle, parent: uuid::Uuid, id: &str) -> bool {
    let agent = {
        let mut carte = verrou();
        let Some(liste) = carte.get_mut(&parent) else {
            return false;
        };
        let Some(rang) = liste.iter().position(|a| a.id == id) else {
            return false;
        };
        let agent = liste.remove(rang);
        if liste.is_empty() {
            carte.remove(&parent);
        }
        agent
    };
    couper(app, parent, agent, "arrêté par la personne")
}

/// `/equipe` : la consigne qui fait travailler la demande par plusieurs
/// sous-agents en même temps, chacun sur le modèle qui convient.
///
/// La liste des modèles est jointe : la conversation choisit d'emblée, sans
/// un tour de `lister_modeles`, et une consigne de la personne (« le cœur avec
/// tel modèle ») se respecte contre ce qui existe vraiment.
pub async fn consigne_equipe(core: &Core, demande: &str) -> String {
    let modeles = lister(core).await;
    format!(
        "[Équipe] {demande}\n\n\
         La personne a demandé que ce travail soit réparti entre plusieurs sous-agents qui \
         tournent en même temps. Ne fais pas tout toi-même :\n\
         1. Découpe la demande en 2 à 6 sous-tâches indépendantes : chacune doit pouvoir être \
         faite sans le résultat des autres.\n\
         2. Lance un sous-agent par sous-tâche avec `lancer_sous_agent`, tous dans ce même tour, \
         pour qu'ils travaillent en parallèle. Chaque tâche est complète : le sous-agent ne voit \
         pas cette conversation — donne-lui le dossier, les fichiers, les contraintes et ce qu'il \
         doit rendre.\n\
         3. Choisis le modèle de chacun dans la liste ci-dessous : les plus capables pour le cœur \
         et les décisions difficiles, les plus rapides pour le reste. Plusieurs sous-agents sur \
         `{LOCAL}` se partagent la même carte graphique : au-delà de deux, préfère un autre \
         modèle de la liste s'il y en a. Si la demande impose un modèle pour une partie, \
         respecte-le à la lettre ; s'il n'est pas dans la liste, dis-le au lieu d'en prendre un \
         autre en silence.\n\
         4. Si le travail avance par étapes (explorer, écrire, vérifier…), donne à chaque \
         sous-agent le nom de la sienne dans `etape`, le même mot pour tous ceux d'une étape, et \
         ne lance la suivante qu'une fois les comptes rendus de la précédente reçus.\n\
         5. Garde pour toi l'assemblage : à l'arrivée des comptes rendus, relis-les, vérifie le \
         travail (fichiers, tests), corrige ce qui ne va pas, puis rends un bilan.\n\n\
         Modèles disponibles :\n{modeles}"
    )
}

/// La cible d'un nom de modèle : `local`, ou `<catalogue>:<modèle>`.
async fn cible(core: &Core, modele: &str) -> Result<Cible, String> {
    let modele = modele.trim();
    if modele.is_empty() || modele == LOCAL {
        let p = core
            .storage
            .providers
            .active()
            .await
            .ok()
            .flatten()
            .ok_or("aucun modèle actif sur cette machine")?;
        if crate::moteur_supervise(&p.engine) {
            if let Err(e) = crate::model_residency::demarrer_si_permis(core, &p.engine).await {
                return Err(format!("le moteur local n'a pas démarré : {e}"));
            }
        }
        let cle = crate::cloud_providers::key_for_active_provider(core, &p);
        let http = crate::cloud_providers::http_for_active_provider(core, &p).await;
        return Ok(Cible {
            http,
            endpoint: p.endpoint.clone(),
            libelle: p
                .model
                .as_deref()
                .map(|m| m.rsplit(['/', '\\']).next().unwrap_or(m).to_string())
                .unwrap_or_else(|| LOCAL.into()),
            modele: p.model,
            cle,
        });
    }
    let (fournisseur, id) = modele.split_once(':').ok_or_else(|| {
        format!("« {modele} » : écrivez `local` ou `<catalogue>:<modèle>` (voir lister_modeles).")
    })?;
    let h = hote(core);
    let p = cloud::find(&h, fournisseur).await?;
    Ok(Cible {
        endpoint: p.manifest.api_url.clone(),
        modele: Some(id.to_string()),
        cle: cloud::stored_key(&h, &p.id),
        libelle: format!("{} · {id}", p.label()),
        // Un autre PC Locaryn : le client qui croit son autorité.
        http: p.autorite.is_some().then(|| cloud::http_for(&h, &p)),
    })
}

/// Lancer un sous-agent. Rend tout de suite le texte que lit le modèle.
pub async fn lancer(
    app: &AppHandle,
    parent: uuid::Uuid,
    tache: String,
    modele: String,
    nom: String,
    minutes: Option<u64>,
    etape: Option<String>,
) -> Result<String, String> {
    let limite = duree_accordee(minutes);
    let core = app.state::<Core>();
    let cible = cible(&core, &modele).await?;
    let id = uuid::Uuid::new_v4().to_string();
    let nom = if nom.trim().is_empty() {
        tache.chars().take(40).collect()
    } else {
        nom.trim().to_string()
    };

    // Le dossier et les permissions de la conversation qui délègue.
    let (project_id, project_path, trust) = contexte_du_parent(&core, parent).await;
    let input = AgentInput {
        system_override: None,
        session_id: uuid::Uuid::new_v4(),
        message: format!(
            "Tâche confiée par la conversation principale :\n{tache}\n\nTravaille seul jusqu'au \
             bout avec tes outils, puis termine par un compte rendu : ce que tu as fait, ce que \
             tu as trouvé, ce qui reste."
        ),
        mode: core.mode,
        model: cible.modele.clone(),
        agent: None,
        project_id,
        project_path,
        trust,
        images: Vec::new(),
        params: None,
        history: Vec::new(),
        mcp_state: Some(core.mcp.clone()),
        extra_system: None,
        project_context: None,
        capabilities: crate::extensions::active_capabilities(&core).await,
        tools: None,
        // Les demandes d'accord passent par la même porte que la conversation :
        // l'interface les montre là où la personne regarde.
        approval: Some(locaryn_agent_runtime::approval::ApprovalHandle(
            std::sync::Arc::new(core.approval_gate.clone()),
        )),
        // Aucune question à la personne : elle n'a pas lancé ce travail, et un
        // sous-agent resté sur `ask_user` attendait une réponse sans fin.
        question: None,
        // Pas d'outils de l'application : un sous-agent ne relance pas
        // d'autres sous-agents, ni n'installe d'extension.
        host_tools: None,
        trim_tools: false,
        forced_tools: Vec::new(),
        require_tool_call: false,
        trust_source: Some(locaryn_agent_runtime::trust_source::TrustSourceHandle::new(
            crate::trust_source::SessionTrustSource::new(app.clone(), parent),
        )),
        mailbox: None,
        gpu: Some(crate::gpu_arbiter::handle(app)),
        bearer_token: cible.cle.clone(),
        context_window: None,
        native_chat_api: false,
    };
    let mut agent =
        OpenAiCompatAgent::with_defaults(Some(&cible.endpoint), cible.modele.as_deref());
    if let Some(http) = cible.http.clone() {
        agent = agent.with_client(http);
    }
    let emettre = {
        let app = app.clone();
        let (id, parent, nom, modele) = (
            id.clone(),
            parent.to_string(),
            nom.clone(),
            cible.libelle.clone(),
        );
        move |phase: &'static str, texte: String, charge: Option<serde_json::Value>| {
            // La charge d'un appel d'outil est ses arguments : seule sa cible
            // part à l'écran, pas le fichier entier qu'il écrit.
            let (accord, detail) = if phase == "outil" {
                (None, charge.as_ref().and_then(cible_de_l_outil))
            } else {
                (charge, None)
            };
            let ev = EvenementSousAgent {
                id: id.clone(),
                parent: parent.clone(),
                nom: nom.clone(),
                modele: modele.clone(),
                phase,
                texte,
                accord,
                detail,
                etape: etape.clone(),
                limite_s: limite.as_secs(),
            };
            if let Err(e) = app.emit("sous-agent", ev) {
                tracing::warn!(error = %e, "événement de sous-agent non transmis");
            }
        }
    };
    emettre("debut", tache.clone(), None);
    let libelle = cible.libelle.clone();
    let (id_fin, parent_fin) = (id.clone(), parent);
    let tache_de_fond = tokio::spawn(async move {
        // La première réponse du modèle s'attend ici : un moteur local occupé
        // ne la donne qu'à son tour, et la conversation restait bloquée sur
        // chaque lancement.
        match agent.run(input).await {
            Ok(flux) => suivre(flux, limite, &emettre).await,
            Err(e) => emettre("echec", e.to_string(), None),
        }
        retirer(parent_fin, &id_fin);
    });
    inscrire(
        parent,
        EnCours {
            id: id.clone(),
            nom: nom.clone(),
            modele: libelle.clone(),
            arret: tache_de_fond.abort_handle(),
        },
    );

    let minutes = limite.as_secs() / 60;
    Ok(format!(
        "Sous-agent « {nom} » lancé (id {id}) avec {libelle}, {minutes} min au plus. Il travaille en arrière-plan ; son \
         compte rendu arrivera dans cette conversation. Continue en attendant."
    ))
}

/// Le dossier, le projet et les permissions de la conversation qui délègue.
async fn contexte_du_parent(
    core: &Core,
    parent: uuid::Uuid,
) -> (
    Option<uuid::Uuid>,
    Option<std::path::PathBuf>,
    Option<locaryn_shared_types::TrustLevel>,
) {
    let Ok(session) = core.storage.sessions.get(parent).await else {
        return (None, None, None);
    };
    let Ok(projet) = core.storage.projects.get(session.project_id).await else {
        return (None, None, None);
    };
    let dossier = if projet.path == crate::FREE_CHAT_PROJECT_PATH {
        locaryn_agent_runtime::free_chat_dir::resolve(
            &locaryn_config::free_chats_dir(),
            session.id,
            session.created_at,
        )
    } else {
        std::path::PathBuf::from(&projet.path)
    };
    (
        Some(session.project_id),
        Some(dossier),
        Some(session.trust_override.unwrap_or(projet.trust_level)),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Une erreur dit pourquoi ; sans elle, un texte fait de raisonnement seul
    /// ne se confond pas avec un silence.
    #[test]
    fn la_raison_d_un_compte_rendu_vide_est_dite() {
        assert_eq!(raison_du_vide(Some("HTTP 504".into()), "x"), "HTTP 504");
        assert!(raison_du_vide(None, "").contains("aucun texte"));
        assert!(raison_du_vide(None, "<think>je réfléchis</think>").contains("raisonnement"));
    }

    /// La cible d'un outil se lit d'une ligne, et un contenu n'en est pas une.
    #[test]
    fn la_cible_d_un_outil_est_courte() {
        let cible = |v: serde_json::Value| cible_de_l_outil(&v);
        assert_eq!(
            cible(serde_json::json!({ "content": "secret", "path": "src/a.ts" })),
            Some("src/a.ts".into())
        );
        assert_eq!(
            cible(serde_json::json!({ "command": "pnpm test\necho fini" })),
            Some("pnpm test".into())
        );
        assert_eq!(cible(serde_json::json!({ "content": "secret" })), None);
        let longue = cible(serde_json::json!({ "query": "é".repeat(400) })).unwrap_or_default();
        assert_eq!(longue.chars().count(), CIBLE_MAX);
    }

    /// Rien ou 0 : le défaut ; trop : le plafond.
    #[test]
    fn le_temps_accorde_est_borne() {
        let min = |m: Option<u64>| duree_accordee(m).as_secs() / 60;
        assert_eq!(min(None), MINUTES_DEFAUT);
        assert_eq!(min(Some(0)), MINUTES_DEFAUT);
        assert_eq!(min(Some(5)), 5);
        assert_eq!(min(Some(10_000)), MINUTES_MAX);
    }
}
