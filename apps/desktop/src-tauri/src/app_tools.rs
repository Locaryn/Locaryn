//! Les outils par lesquels le modèle agit sur Locaryn lui-même.
//!
//! « J'ai activé le serveur MCP de DaVinci, connecte-toi », « installe le skill
//! qui cherche des skills » : le modèle ajoute le connecteur ou installe
//! l'extension comme le ferait l'écran des réglages — par les mêmes commandes,
//! donc avec les mêmes contrôles. Chaque appel passe par la porte
//! d'approbation : au niveau « Autonome », installer demande toujours.
//!
//! Les descriptions ne disent que la mécanique des outils (voir la règle
//! « aucun caractère injecté ») : quand s'en servir reste l'affaire du modèle.

use crate::{browser, extensions, mcp_servers, Core};
use locaryn_agent_runtime::host_tools::{HostTools, PageOuverte};
use locaryn_agent_runtime::tools::{Risk, ToolResult, ToolSpec};
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

/// Combien d'extensions du catalogue une recherche rend au modèle : assez pour
/// choisir, trop peu pour noyer sa fenêtre de contexte.
const RESULTATS_CATALOGUE: usize = 10;

pub struct AppTools {
    app: AppHandle,
    /// La conversation qui appelle : un sous-agent lui rend son compte rendu.
    session: uuid::Uuid,
}

impl AppTools {
    pub fn new(app: AppHandle, session: uuid::Uuid) -> Self {
        Self { app, session }
    }
}

fn spec(name: &str, description: &str, input_schema: Value, risk: Risk) -> ToolSpec {
    ToolSpec {
        name: name.into(),
        description: description.into(),
        input_schema,
        risk,
        required_permissions: Vec::new(),
    }
}

fn ok(output: String) -> ToolResult {
    ToolResult {
        ok: true,
        output,
        artifact: None,
    }
}

fn resultat(r: Result<String, String>) -> ToolResult {
    match r {
        Ok(texte) => ok(texte),
        Err(e) => erreur(e),
    }
}

/// Le numéro d'élément, qu'un modèle envoie parfois en texte (« 12 »).
fn reference(args: &Value) -> Option<u64> {
    let v = args.get("ref")?;
    v.as_u64()
        .or_else(|| v.as_str().and_then(|s| s.trim().parse().ok()))
}

fn erreur(output: impl Into<String>) -> ToolResult {
    ToolResult {
        ok: false,
        output: output.into(),
        artifact: None,
    }
}

/// Les outils de l'application, tels que le modèle les reçoit.
pub(crate) fn specs_app() -> Vec<ToolSpec> {
    vec![
        spec(
            "app_list_connectors",
            "Liste les connecteurs MCP configurés dans Locaryn : nom, transport, commande ou adresse, démarré ou non.",
            json!({ "type": "object", "properties": {} }),
            Risk::Low,
        ),
        spec(
            "app_add_connector",
            "Ajoute un connecteur MCP à Locaryn et le démarre. `config` est la configuration JSON telle que la documentation d'un logiciel la donne : un bloc {\"mcpServers\": {...}}, ou un seul serveur {\"command\", \"args\", \"env\"} ou {\"url\"}. Rend les outils que le connecteur expose.",
            json!({
                "type": "object",
                "required": ["config"],
                "properties": {
                    "config": { "description": "Configuration JSON du serveur MCP (texte ou objet)." },
                    "name": { "type": "string", "description": "Nom du connecteur quand `config` décrit un seul serveur sans nom." }
                }
            }),
            Risk::Medium,
        ),
        spec(
            "app_list_extensions",
            "Liste les extensions installées dans Locaryn (morphs, skills, connecteurs fournis) : nom, version, active ou non, ce qu'elles apportent.",
            json!({ "type": "object", "properties": {} }),
            Risk::Low,
        ),
        spec(
            "app_search_extensions",
            "Cherche des extensions (morphs, skills, plugins) dans les catalogues de Locaryn. Rend nom, description et `install_source` à passer à app_install_extension.",
            json!({
                "type": "object",
                "required": ["query"],
                "properties": { "query": { "type": "string", "description": "Mots recherchés." } }
            }),
            Risk::Low,
        ),
        spec(
            "app_install_extension",
            "Installe et active une extension (morph, skill ou plugin) dans Locaryn, avec les permissions qu'elle demande. `source` : un `install_source` rendu par app_search_extensions, un dépôt « propriétaire/dépôt », un lien GitHub (y compris vers un sous-dossier : https://github.com/propriétaire/dépôt/tree/main/skills/nom), une adresse git, ou le chemin complet d'un dossier ou d'une archive .zip sur le disque (un .zip joint à la conversation s'installe tel quel, sans le décompresser). Le type (skill, morph, plugin) est reconnu à l'installation : inutile de le préciser. Une configuration JSON de serveur MCP passe par app_add_connector. Ses skills et ses outils sont disponibles au message suivant.",
            json!({
                "type": "object",
                "required": ["source"],
                "properties": { "source": { "type": "string" } }
            }),
            Risk::High,
        ),
        spec(
            "browser_open",
            "Ouvre une adresse, une recherche ou un fichier local (.html d'un site écrit sur le disque, chemin complet) dans le navigateur intégré de Locaryn, visible par la personne dans l'espace de travail, attend la page et la rend : titre, adresse, texte visible, et les éléments sur lesquels agir, numérotés. Premier choix pour voir, tester ou parcourir une page ou un site : avant le navigateur de la personne et avant le contrôle du bureau qu'apportent les extensions. Mais quand la personne veut agir dans SON navigateur (« dans mon navigateur », « ouvre Opera », Chrome, Comet…) ou sur ses onglets, utilisez les outils de l'extension qui pilote son navigateur, pas celui-ci.",
            json!({
                "type": "object",
                "required": ["url"],
                "properties": {
                    "url": { "type": "string", "description": "Adresse (https://…, exemple.fr), chemin complet d'un fichier .html (C:\\…\\index.html), ou texte à chercher." }
                }
            }),
            Risk::Medium,
        ),
        spec(
            "browser_read",
            "Relit la page ouverte dans le navigateur intégré : titre, adresse, texte visible, éléments numérotés. Les numéros changent à chaque lecture.",
            json!({ "type": "object", "properties": {} }),
            Risk::Low,
        ),
        spec(
            "browser_click",
            "Clique sur l'élément numéro `ref` de la dernière lecture de la page, attend ce qu'il déclenche et rend la page.",
            json!({
                "type": "object",
                "required": ["ref"],
                "properties": { "ref": { "type": "integer", "description": "Numéro de l'élément dans la dernière lecture." } }
            }),
            Risk::Medium,
        ),
        spec(
            "browser_type",
            "Remplit le champ numéro `ref` de la dernière lecture avec `text` ; `submit` envoie ensuite le formulaire (comme Entrée). Rend la page.",
            json!({
                "type": "object",
                "required": ["ref", "text"],
                "properties": {
                    "ref": { "type": "integer" },
                    "text": { "type": "string" },
                    "submit": { "type": "boolean", "description": "Envoyer après la saisie (défaut : non)." }
                }
            }),
            Risk::Medium,
        ),
        spec(
            "browser_scroll",
            "Fait défiler la page du navigateur intégré d'un écran (`down`, `up`) ou jusqu'au début ou à la fin (`top`, `bottom`), et rend la position et le texte maintenant visible.",
            json!({
                "type": "object",
                "required": ["direction"],
                "properties": {
                    "direction": { "type": "string", "enum": ["down", "up", "top", "bottom"] }
                }
            }),
            Risk::Low,
        ),
        spec(
            "lister_modeles",
            "Liste les modèles qu'un sous-agent peut utiliser : `local` (celui de cette machine) et ceux des catalogues qu'apportent les morphs, avec ceux qui savent appeler des outils et ceux qui sont gratuits.",
            json!({ "type": "object", "properties": {} }),
            Risk::Low,
        ),
        spec(
            "lancer_sous_agent",
            "Confie une tâche à un sous-agent qui travaille en arrière-plan avec ses propres outils, pendant que la conversation continue. Rend aussitôt la main ; son compte rendu arrive dans la conversation quand il a fini. Plusieurs sous-agents peuvent tourner en même temps.",
            json!({
                "type": "object",
                "required": ["tache"],
                "properties": {
                    "tache": { "type": "string", "description": "Ce que le sous-agent doit faire, complet : il ne voit pas la conversation." },
                    "modele": { "type": "string", "description": "`local` (défaut) ou `<catalogue>:<modèle>` rendu par lister_modeles." },
                    "nom": { "type": "string", "description": "Un nom court pour le reconnaître." },
                    "etape": { "type": "string", "description": "L'étape du travail, d'un mot (Explorer, Écrire, Vérifier) : le même pour tous les sous-agents d'une étape." },
                    "minutes": { "type": "integer", "description": "Temps accordé en minutes (défaut 20, 120 au plus). À l'échéance, il rend ce qu'il a." }
                }
            }),
            Risk::Low,
        ),
        spec(
            "browser_back",
            "Revient à la page précédente du navigateur intégré et la rend.",
            json!({ "type": "object", "properties": {} }),
            Risk::Low,
        ),
    ]
}

#[async_trait::async_trait]
impl HostTools for AppTools {
    fn specs(&self) -> Vec<ToolSpec> {
        specs_app()
    }

    fn page_ouverte(&self) -> Option<PageOuverte> {
        browser::page_affichee(&self.app, &self.session.to_string())
            .map(|(titre, url)| PageOuverte { titre, url })
    }

    async fn call(&self, tool: &str, args: &Value) -> ToolResult {
        let core = self.app.state::<Core>();
        // Le navigateur de cette conversation : chacune a le sien.
        let navigateur = self.session.to_string();
        match tool {
            "app_list_connectors" => list_connectors(core).await,
            "app_add_connector" => add_connector(core, args).await,
            "app_list_extensions" => list_extensions(core).await,
            "app_search_extensions" => search_extensions(core, args).await,
            "app_install_extension" => install_extension(core, args).await,
            "browser_open" => match args.get("url").and_then(Value::as_str) {
                Some(url) => resultat(browser::ouvrir(&self.app, &navigateur, url).await),
                None => erreur("`url` manquant."),
            },
            "browser_read" => resultat(browser::lire(&self.app, &navigateur, 6_000).await),
            "browser_click" => match reference(args) {
                Some(r) => resultat(browser::cliquer(&self.app, &navigateur, r).await),
                None => erreur("`ref` manquant : le numéro d'un élément de la dernière lecture."),
            },
            "browser_type" => match (reference(args), args.get("text").and_then(Value::as_str)) {
                (Some(r), Some(texte)) => {
                    let valider = args.get("submit").and_then(Value::as_bool).unwrap_or(false);
                    resultat(browser::saisir(&self.app, &navigateur, r, texte, valider).await)
                }
                _ => erreur("`ref` et `text` sont requis."),
            },
            "browser_scroll" => match args.get("direction").and_then(Value::as_str) {
                Some(d) => resultat(browser::defiler(&self.app, &navigateur, d).await),
                None => erreur("`direction` manquante : down, up, top ou bottom."),
            },
            "browser_back" => resultat(browser::revenir(&self.app, &navigateur).await),
            "lister_modeles" => ok(crate::sous_agents::lister(&core).await),
            "lancer_sous_agent" => match args.get("tache").and_then(Value::as_str) {
                Some(tache) if !tache.trim().is_empty() => resultat(
                    crate::sous_agents::lancer(
                        &self.app,
                        self.session,
                        tache.to_string(),
                        args.get("modele")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string(),
                        args.get("nom")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string(),
                        args.get("minutes").and_then(Value::as_u64),
                        args.get("etape")
                            .and_then(Value::as_str)
                            .map(str::trim)
                            .filter(|e| !e.is_empty())
                            .map(str::to_string),
                    )
                    .await,
                ),
                _ => erreur("`tache` manquante : ce que le sous-agent doit faire."),
            },
            autre => erreur(format!("outil de l'application inconnu : {autre}")),
        }
    }
}

async fn list_connectors(core: tauri::State<'_, Core>) -> ToolResult {
    match mcp_servers::list_mcp_servers(core).await {
        // Les valeurs des variables d'environnement (des clés d'API, souvent)
        // ne partent jamais vers le modèle : seulement leurs noms.
        Ok(servers) => ok(json!(servers
            .iter()
            .map(|s| json!({
                "name": s.name,
                "transport": s.transport,
                "target": s.target,
                "running": s.running,
                "env": s.env.keys().collect::<Vec<_>>(),
            }))
            .collect::<Vec<_>>())
        .to_string()),
        Err(e) => erreur(e),
    }
}

async fn add_connector(core: tauri::State<'_, Core>, args: &Value) -> ToolResult {
    let texte = match &args["config"] {
        Value::String(s) => s.clone(),
        Value::Null => return erreur("`config` manque : la configuration JSON du serveur MCP."),
        objet => objet.to_string(),
    };
    let nom = args["name"].as_str().map(str::to_string);
    let resultat = match mcp_servers::import_mcp_json(core.clone(), texte, nom, true).await {
        Ok(r) => r,
        Err(e) => return erreur(e),
    };
    let ajoutes: Vec<_> = resultat
        .servers
        .iter()
        .filter(|s| resultat.imported.contains(&s.name))
        .collect();
    let mut lignes: Vec<String> = Vec::new();
    for s in &ajoutes {
        let outils = match mcp_servers::list_mcp_tools(core.clone(), s.name.clone()).await {
            Ok(t) => t.into_iter().map(|t| t.name).collect::<Vec<_>>().join(", "),
            Err(_) => String::new(),
        };
        lignes.push(if s.running {
            format!("« {} » ajouté et démarré. Outils : {}", s.name, outils)
        } else {
            format!("« {} » ajouté, mais pas démarré.", s.name)
        });
    }
    lignes.extend(resultat.errors.iter().map(|e| format!("Erreur : {e}")));
    let tout_va_bien = resultat.errors.is_empty() && ajoutes.iter().all(|s| s.running);
    ToolResult {
        ok: tout_va_bien && !ajoutes.is_empty(),
        output: lignes.join("\n"),
        artifact: None,
    }
}

async fn list_extensions(core: tauri::State<'_, Core>) -> ToolResult {
    match extensions::liste_installees(core).await {
        Ok(list) => ok(json!(list
            .iter()
            .map(|e| json!({
                "name": e.name,
                "display_name": e.display_name,
                "version": e.version,
                "enabled": e.enabled,
                "skills": e.components.skills,
                "mcp_servers": e.components.mcp_servers,
                "source": e.source,
            }))
            .collect::<Vec<_>>())
        .to_string()),
        Err(e) => erreur(e),
    }
}

async fn search_extensions(core: tauri::State<'_, Core>, args: &Value) -> ToolResult {
    let Some(query) = args["query"].as_str() else {
        return erreur("`query` manque : les mots recherchés.");
    };
    // Le catalogue n'est en cache qu'après une première visite de l'écran ;
    // le modèle ne doit pas trouver une liste vide pour cette seule raison.
    let mut trouve = extensions::browse_extension_catalog(
        core.clone(),
        Some(query.into()),
        None,
        Some(RESULTATS_CATALOGUE as u32),
    )
    .await;
    if matches!(&trouve, Ok(s) if s.entries.is_empty() && s.fetched_at.is_none()) {
        if let Err(e) = extensions::refresh_extension_catalog(core.clone()).await {
            return erreur(e);
        }
        trouve = extensions::browse_extension_catalog(
            core,
            Some(query.into()),
            None,
            Some(RESULTATS_CATALOGUE as u32),
        )
        .await;
    }
    match trouve {
        Ok(s) => ok(json!(s
            .entries
            .iter()
            .take(RESULTATS_CATALOGUE)
            .map(|e| json!({
                "name": e.name,
                "description": e.description,
                "install_source": e.install_source,
                "installed": e.installed,
                "beta": e.is_beta,
                "catalog": e.catalog_label,
            }))
            .collect::<Vec<_>>())
        .to_string()),
        Err(e) => erreur(e),
    }
}

async fn install_extension(core: tauri::State<'_, Core>, args: &Value) -> ToolResult {
    let Some(source) = args["source"].as_str().filter(|s| !s.trim().is_empty()) else {
        return erreur("`source` manque : ce qu'il faut installer.");
    };
    let installee =
        match extensions::install_extension(core.clone(), source.into(), None, None).await {
            Ok(e) => e,
            Err(e) => return erreur(e),
        };
    let id = installee.id.to_string();
    // L'accord donné à cet appel vaut pour les permissions que l'extension
    // demande : sans elles, ses serveurs MCP ne démarreraient pas.
    let demandees: Vec<_> = installee
        .permissions
        .iter()
        .map(|p| p.permission.clone())
        .collect();
    if let Err(e) = extensions::set_extension_permissions(core.clone(), id.clone(), demandees).await
    {
        return erreur(format!("installée, mais permissions non accordées : {e}"));
    }
    if let Err(e) = extensions::set_extension_enabled(core, id, true).await {
        return erreur(format!("installée, mais non activée : {e}"));
    }
    let c = &installee.components;
    ok(format!(
        "« {} » {} installée et activée : {} skill(s), {} serveur(s) MCP, {} commande(s). Disponible au message suivant.",
        installee.display_name, installee.version, c.skills, c.mcp_servers, c.commands
    ))
}
