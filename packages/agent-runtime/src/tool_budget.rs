//! Faire tenir les outils offerts au modèle dans son contexte.
//!
//! Chaque outil est décrit au modèle : nom, description, schéma des arguments.
//! Quelques connecteurs MCP suffisent à remplir un contexte local — Roblox Studio
//! en annonce 28, aux descriptions longues, et chaque outil MCP est offert sous
//! deux noms. Mesuré le 04/10/2026 : 41 009 jetons de requête pour un contexte de
//! 8 192, donc une erreur immédiate (« exceeds the available context size ») et
//! un chat qui ne répondait plus du tout.
//!
//! Tant que tout tient, rien ne change. Sinon, par ordre croissant de perte :
//! 1. un seul nom par outil MCP (le court, que le modèle appelle) ;
//! 2. des descriptions raccourcies et des schémas sans leur prose ;
//! 3. seuls les outils qui ressemblent à la demande, les outils intégrés restant
//!    toujours.
//!
//! La personne peut choisir un ordre mieux adapté aux petits modèles : le
//! **catalogue** ([`catalogue_avec`], réglage « Alléger les outils »). Le
//! modèle reçoit les outils intégrés, ceux déjà chargés au tour précédent,
//! ceux que la personne désigne par `@`, et un connecteur par ligne — ce
//! qu'il fait, combien de commandes — au lieu de des centaines de définitions.
//! Il charge un connecteur entier (ou une commande nommée) par
//! [`CHARGER_OUTILS`] quand la demande le désigne.
//!
//! La réduction est annoncée (journal et `StreamEvent::Log`), jamais silencieuse :
//! un outil absent sans explication ressemble à un modèle qui refuse.

use crate::mcp_tools::MCP_PREFIX;
use crate::tools::ToolSpec;
use std::collections::{BTreeMap, HashMap, HashSet};

/// Part du contexte que les définitions d'outils ont le droit d'occuper. Le reste
/// sert à l'historique, à la demande et à la réponse.
const CONTEXT_SHARE: f64 = 0.45;

/// Octets de JSON par jeton, estimation prudente : du JSON et des identifiants
/// se découpent plus finement que de la prose.
const BYTES_PER_TOKEN: f64 = 3.0;

/// Longueur maximale d'une description raccourcie.
const SHORT_DESCRIPTION: usize = 160;

/// Ce qu'il est advenu des outils.
#[derive(Debug, Clone)]
pub struct Fit {
    pub specs: Vec<ToolSpec>,
    /// Outils qui ne tenaient pas, intégrés exceptés : différés, pas retirés.
    pub dropped: usize,
    /// Les outils différés, tels quels : le modèle les charge à la demande par
    /// [`CHARGER_OUTILS`]. Rien n'est écarté sans que le modèle le décide.
    pub deferred: Vec<ToolSpec>,
    /// Descriptions raccourcies.
    pub compacted: bool,
    /// Allégement imposé alors que la personne l'a désactivé : les outils
    /// seuls dépassaient ce que la fenêtre peut porter.
    pub forced: bool,
}

/// Jetons estimés d'un outil tel qu'il part dans la requête.
pub fn estimate_tokens(spec: &ToolSpec) -> usize {
    let json = serde_json::json!({
        "name": spec.name,
        "description": spec.description,
        "parameters": spec.input_schema,
    });
    let bytes = serde_json::to_string(&json).map(|s| s.len()).unwrap_or(0);
    (bytes as f64 / BYTES_PER_TOKEN).ceil() as usize
}

fn total_tokens(specs: &[ToolSpec]) -> usize {
    specs.iter().map(estimate_tokens).sum()
}

/// Le budget d'outils pour un contexte de `ctx` jetons.
/// Au-delà, les définitions d'outils sont triées par pertinence et le reste
/// est différé : environ 6 000 jetons, relus à chaque nouvelle conversation.
pub const PLAFOND_JETONS_OUTILS: usize = 6_000;

/// Le contexte à donner au tri des outils pour qu'ils ne dépassent pas
/// [`PLAFOND_JETONS_OUTILS`], même quand la fenêtre du modèle en accepterait
/// bien plus. Inchangé quand les outils tiennent déjà sous le plafond.
pub fn plafonner_pour_outils(ctx: usize, specs: &[ToolSpec]) -> usize {
    let (dedoublonnes, _) = one_name_per_tool(specs.to_vec());
    if total_tokens(&dedoublonnes) <= PLAFOND_JETONS_OUTILS {
        return ctx;
    }
    ctx.min((PLAFOND_JETONS_OUTILS as f64 / CONTEXT_SHARE) as usize)
}

pub fn budget_for(ctx: usize) -> usize {
    (ctx as f64 * CONTEXT_SHARE) as usize
}

fn is_mcp(spec: &ToolSpec) -> bool {
    spec.name.starts_with(MCP_PREFIX)
}

/// `mcp__serveur__outil` → (`serveur`, `outil`), en coupant au premier `__`.
/// Approximatif quand le nom du serveur contient lui-même `__`
/// (`plugin__serveur`) : voir `split_known`.
fn split_prefixed(name: &str) -> Option<(&str, &str)> {
    let rest = name.strip_prefix(MCP_PREFIX)?;
    rest.split_once("__")
}

/// Comme `split_prefixed`, mais en cherchant la coupure qui laisse un nom court
/// que l'on connaît : `mcp__morph-grappe__cluster__cluster_status` se lit
/// (`morph-grappe__cluster`, `cluster_status`) parce que `cluster_status` est
/// offert, et non (`morph-grappe`, `cluster__cluster_status`).
fn split_known<'a>(name: &'a str, clean: &HashSet<String>) -> Option<(&'a str, &'a str)> {
    let rest = name.strip_prefix(MCP_PREFIX)?;
    let mut from = 0;
    while let Some(i) = rest[from..].find("__") {
        let at = from + i;
        let tool = &rest[at + 2..];
        if clean.contains(tool) {
            return Some((&rest[..at], tool));
        }
        from = at + 2;
    }
    None
}

/// Le nom court d'un outil de connecteur (sans préfixe, mais apporté par un
/// serveur MCP), par opposition à un outil intégré.
fn is_mcp_alias(spec: &ToolSpec) -> bool {
    !is_mcp(spec)
        && spec
            .required_permissions
            .contains(&locaryn_shared_types::Permission::Mcp)
}

/// Un seul nom par outil MCP : le court quand il est offert, le préfixé sinon
/// (deux connecteurs qui annoncent le même nom, ou un nom pris par un outil
/// intégré). Rend aussi, pour chaque nom court, le serveur d'où il vient : il
/// aide à reconnaître ce que la demande désigne.
///
/// Un nom court déjà pris par un outil intégré part : le navigateur intégré
/// (`browser_click`, `browser_type`…) et une extension qui pilote Chrome
/// s'offraient sous les mêmes noms avec deux descriptions différentes. Le
/// modèle confondait les deux navigateurs, lisait « extension non
/// connectée » et finissait par prendre le contrôle du bureau. L'outil du
/// connecteur reste offert sous son nom préfixé.
pub fn one_name_per_tool(specs: Vec<ToolSpec>) -> (Vec<ToolSpec>, HashMap<String, String>) {
    let integres: HashSet<String> = specs
        .iter()
        .filter(|s| !is_mcp(s) && !is_mcp_alias(s))
        .map(|s| s.name.clone())
        .collect();
    // Les noms courts écartés : leur outil garde son nom préfixé.
    let mut ecartes: HashSet<String> = HashSet::new();
    let mut vus: HashSet<String> = HashSet::new();
    let mut specs_gardees = Vec::with_capacity(specs.len());
    for spec in specs {
        if !is_mcp(&spec) {
            let pris = if is_mcp_alias(&spec) {
                integres.contains(&spec.name) || vus.contains(&spec.name)
            } else {
                vus.contains(&spec.name)
            };
            if pris {
                ecartes.insert(spec.name.clone());
                continue;
            }
            vus.insert(spec.name.clone());
        }
        specs_gardees.push(spec);
    }
    let clean: HashSet<String> = specs_gardees
        .iter()
        .filter(|s| !is_mcp(s))
        .map(|s| s.name.clone())
        .collect();
    let mut server_of: HashMap<String, String> = HashMap::new();
    let mut kept = Vec::with_capacity(specs_gardees.len());
    for spec in specs_gardees {
        if !is_mcp(&spec) {
            kept.push(spec);
            continue;
        }
        // Le court existe et c'est bien le sien : il suffit, et on retient son
        // serveur. Sinon on garde le préfixé, seul moyen de distinguer deux
        // connecteurs au même outil, ou un connecteur d'un outil intégré.
        match split_known(&spec.name, &clean) {
            Some((server, tool)) if !ecartes.contains(tool) => {
                server_of.insert(tool.to_string(), server.to_string());
            }
            _ => kept.push(spec),
        }
    }
    (kept, server_of)
}

/// Longueur maximale de la description d'un argument obligatoire.
const REQUIRED_ARGUMENT_DESCRIPTION: usize = 220;

/// Raccourcir une description à sa première phrase.
fn short_description(text: &str) -> String {
    short_text(text, SHORT_DESCRIPTION)
}

/// Les `max` premiers caractères du premier paragraphe, coupés à la fin d'une
/// phrase quand il y en a une assez loin.
fn short_text(text: &str, max: usize) -> String {
    let first = text
        .split(['\n', '\r'])
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("");
    let sentence_end = first
        .match_indices(". ")
        .map(|(i, _)| i + 1)
        .find(|&i| i >= 20)
        .unwrap_or(first.len());
    let cut = first[..sentence_end].trim();
    if cut.chars().count() <= max {
        return cut.to_string();
    }
    let truncated: String = cut.chars().take(max - 1).collect();
    format!("{}…", truncated.trim_end())
}

/// Retirer d'un schéma la prose (`description`, `title`, `examples`) : le modèle
/// garde les noms, les types, les valeurs permises et ce qui est obligatoire.
///
/// Les arguments **obligatoires** gardent une description courte : c'est elle qui
/// dit comment les remplir (Roblox Studio : « datamodel_type … This is a required
/// argument »), et un modèle qui les remplit mal échoue à tous les appels.
///
/// `in_properties` : l'objet courant est la table `properties`, dont les clés sont
/// des noms d'arguments — un argument peut s'appeler « description » et ne doit
/// pas être retiré.
fn strip_schema_prose(value: &mut serde_json::Value, in_properties: bool) {
    match value {
        serde_json::Value::Object(map) => {
            let required: HashSet<String> = map
                .get("required")
                .and_then(|r| r.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default();
            if !in_properties {
                map.remove("description");
                map.remove("title");
                map.remove("examples");
                map.remove("$schema");
            }
            for (key, child) in map.iter_mut() {
                let is_properties = !in_properties && key == "properties";
                if is_properties {
                    strip_properties(child, &required);
                } else {
                    strip_schema_prose(child, false);
                }
            }
        }
        serde_json::Value::Array(items) => {
            for child in items {
                strip_schema_prose(child, false);
            }
        }
        _ => {}
    }
}

/// La table `properties` d'un schéma : chaque argument est allégé, et les
/// obligatoires gardent leur description raccourcie.
fn strip_properties(properties: &mut serde_json::Value, required: &HashSet<String>) {
    let Some(map) = properties.as_object_mut() else {
        return;
    };
    for (name, schema) in map.iter_mut() {
        let kept = if required.contains(name) {
            schema
                .get("description")
                .and_then(|d| d.as_str())
                .map(|d| short_text(d, REQUIRED_ARGUMENT_DESCRIPTION))
        } else {
            None
        };
        strip_schema_prose(schema, false);
        if let (Some(text), Some(obj)) = (kept, schema.as_object_mut()) {
            obj.insert("description".into(), serde_json::Value::String(text));
        }
    }
}

fn compact(spec: &ToolSpec) -> ToolSpec {
    let mut out = spec.clone();
    out.description = short_description(&spec.description);
    strip_schema_prose(&mut out.input_schema, false);
    out
}

fn words(text: &str) -> HashSet<String> {
    const STOP: [&str; 24] = [
        "le", "la", "les", "de", "des", "du", "un", "une", "et", "ou", "en", "pour", "avec",
        "dans", "sur", "the", "and", "for", "with", "use", "utilise", "outil", "peux", "tu",
    ];
    text.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| w.chars().count() >= 3 && !STOP.contains(w))
        .map(str::to_string)
        .collect()
}

/// Ressemblance entre la demande et un outil : le nom du serveur et de l'outil
/// pèsent plus que la description, parce que c'est ce que la personne nomme.
fn relevance(request: &HashSet<String>, spec: &ToolSpec, server: Option<&str>) -> usize {
    let mut score = 0;
    let name_words = words(&spec.name.replace('_', " "));
    score += 4 * request.intersection(&name_words).count();
    if let Some(server) = server {
        let server_words = words(&server.replace('_', " "));
        score += 6 * request.intersection(&server_words).count();
    }
    score + request.intersection(&words(&spec.description)).count()
}

/// Part de la fenêtre au-delà de laquelle les outils sont allégés même quand
/// la personne a désactivé l'allègement : au-dessus, il ne reste plus la place
/// d'une question et d'une réponse.
const FORCED_SHARE: f64 = 0.8;

/// Choisir les outils offerts au modèle selon le réglage de la personne.
///
/// `alleger` faux (le défaut) : tous les outils partent — un seul nom par
/// outil MCP, ce qui ne retire rien — tant qu'ils laissent la place de
/// converser ; au-delà de [`FORCED_SHARE`], l'allègement s'impose et le dit.
/// `alleger` vrai : l'allègement s'applique dès [`CONTEXT_SHARE`] (petits
/// modèles, petits contextes).
pub fn fit_selon(
    specs: Vec<ToolSpec>,
    ctx: usize,
    request: &str,
    alleger: bool,
    imposes: &[String],
) -> Fit {
    fit_selon_avec(specs, ctx, request, alleger, imposes, &HashSet::new())
}

/// `fit_selon` avec les outils offerts au tour précédent (voir `fit_avec`).
pub fn fit_selon_avec(
    specs: Vec<ToolSpec>,
    ctx: usize,
    request: &str,
    alleger: bool,
    imposes: &[String],
    deja: &HashSet<String>,
) -> Fit {
    if alleger {
        return catalogue_avec(specs, imposes, deja);
    }
    // `fit` reçoit la liste d'origine : c'est en voyant les doublons préfixés
    // (`mcp__serveur__outil`) qu'il sait quels noms courts viennent d'un
    // connecteur. Dédoublonnée d'avance, chaque outil de connecteur passait
    // pour un outil intégré, et rien ne pouvait être allégé.
    let (dedoublonnes, _) = one_name_per_tool(specs.clone());
    if total_tokens(&dedoublonnes) <= (ctx as f64 * FORCED_SHARE) as usize {
        return Fit {
            specs: dedoublonnes,
            dropped: 0,
            compacted: false,
            forced: false,
            deferred: Vec::new(),
        };
    }
    Fit {
        forced: true,
        ..fit_avec(specs, ctx, request, imposes, deja)
    }
}

/// Un outil imposé par la personne (`@connecteur`), sous son nom préfixé
/// (`mcp__serveur__outil`) ou sous le nom court qui le remplace une fois les
/// doublons retirés.
fn est_impose(spec: &ToolSpec, server_of: &HashMap<String, String>, imposes: &[String]) -> bool {
    imposes.iter().any(|i| {
        i == &spec.name
            || server_of
                .get(&spec.name)
                .is_some_and(|srv| *i == format!("{MCP_PREFIX}{srv}__{}", spec.name))
    })
}

/// Faire tenir `specs` dans `ctx` jetons de contexte. `request` est la demande de
/// la personne : elle départage les outils quand il faut en retirer.
///
/// `imposes` : les outils que la personne a désignés. Comme les outils
/// intégrés, ils sont allégés au besoin mais jamais différés — sinon un petit
/// contexte les cachait derrière `charger_outils`, et un petit modèle ne
/// comprenait pas qu'il pouvait s'en servir.
pub fn fit(specs: Vec<ToolSpec>, ctx: usize, request: &str, imposes: &[String]) -> Fit {
    fit_avec(specs, ctx, request, imposes, &HashSet::new())
}

/// `fit`, où les outils `deja` offerts au tour précédent passent devant les
/// autres : la sélection reste la même d'un message à l'autre, et le moteur
/// n'a pas à relire tout le prompt (voir `outils_stables`).
pub fn fit_avec(
    specs: Vec<ToolSpec>,
    ctx: usize,
    request: &str,
    imposes: &[String],
    deja: &HashSet<String>,
) -> Fit {
    let budget = budget_for(ctx);
    if total_tokens(&specs) <= budget {
        return Fit {
            specs,
            dropped: 0,
            compacted: false,
            forced: false,
            deferred: Vec::new(),
        };
    }

    // 1. un seul nom par outil MCP
    let (specs, server_of) = one_name_per_tool(specs);
    if total_tokens(&specs) <= budget {
        return Fit {
            specs,
            dropped: 0,
            compacted: false,
            forced: false,
            deferred: Vec::new(),
        };
    }

    // 2. descriptions et schémas allégés (les outils intégrés gardent les leurs :
    // le modèle en dépend, et ils sont peu nombreux)
    let specs: Vec<ToolSpec> = specs
        .into_iter()
        .map(|s| {
            if is_builtin_like(&s, &server_of) {
                s
            } else {
                compact(&s)
            }
        })
        .collect();
    if total_tokens(&specs) <= budget {
        return Fit {
            specs,
            dropped: 0,
            compacted: true,
            forced: false,
            deferred: Vec::new(),
        };
    }

    // 3. seuls les outils qui ressemblent à la demande, intégrés toujours gardés
    let request_words = words(request);
    let (fixed, mut optional): (Vec<ToolSpec>, Vec<ToolSpec>) = specs
        .into_iter()
        .partition(|s| is_builtin_like(s, &server_of) || est_impose(s, &server_of, imposes));
    let fixed_len = fixed.len();
    let mut used = total_tokens(&fixed);
    optional.sort_by_key(|s| {
        let server = server_of
            .get(&s.name)
            .map(String::as_str)
            .or_else(|| split_prefixed(&s.name).map(|(srv, _)| srv));
        (
            !deja.contains(&s.name),
            std::cmp::Reverse(relevance(&request_words, s, server)),
        )
    });
    // L'index des outils différés (leurs noms, dans l'outil de chargement) prend
    // lui aussi de la place : on la réserve d'avance, au pire cas.
    let index: usize = optional.iter().map(cout_dans_l_index).sum::<usize>() + 60;
    let budget = budget.saturating_sub(index.min(budget / 4));
    let mut kept = fixed;
    let mut deferred = Vec::new();
    for spec in optional {
        let cost = estimate_tokens(&spec);
        if used + cost > budget {
            deferred.push(spec);
            continue;
        }
        used += cost;
        kept.push(spec);
    }
    debug_assert!(kept.len() >= fixed_len);
    if !deferred.is_empty() {
        kept.push(outil_de_chargement(&deferred));
    }
    Fit {
        specs: kept,
        dropped: deferred.len(),
        deferred,
        compacted: true,
        forced: false,
    }
}

/// Le mode catalogue : plutôt que d'alléger une pile de définitions, on ne la
/// montre pas. Le modèle reçoit les outils intégrés, ceux que la personne a
/// désignés par `@` et ceux déjà offerts au tour précédent, plus un catalogue —
/// un connecteur par ligne, ce qu'il fait, combien de commandes — d'où il
/// charge un connecteur entier à la demande. C'est la demande de la personne
/// (« liste les commandes du connecteur 2 ») qui déplie, pas la fenêtre.
pub fn catalogue_avec(specs: Vec<ToolSpec>, imposes: &[String], deja: &HashSet<String>) -> Fit {
    let (dedoublonnes, server_of) = one_name_per_tool(specs);
    let mut gardes = Vec::new();
    let mut deferred = Vec::new();
    for mut spec in dedoublonnes {
        if !is_mcp(&spec) && !is_mcp_alias(&spec) {
            gardes.push(spec);
            continue;
        }
        // La seule forme qui porte le nom du serveur est le nom préfixé : c'est
        // elle que l'on met au catalogue, et celle par laquelle on recharge un
        // outil déjà offert le tour précédent.
        let canonique = is_mcp_alias(&spec)
            .then(|| {
                server_of
                    .get(&spec.name)
                    .map(|srv| format!("{MCP_PREFIX}{srv}__{}", spec.name))
            })
            .flatten();
        let offert =
            deja.contains(&spec.name) || canonique.as_deref().is_some_and(|c| deja.contains(c));
        if offert || est_impose(&spec, &server_of, imposes) {
            gardes.push(spec);
            continue;
        }
        if let Some(c) = canonique {
            spec.name = c;
        }
        deferred.push(spec);
    }
    if deferred.is_empty() {
        return Fit {
            specs: gardes,
            dropped: 0,
            deferred: Vec::new(),
            compacted: false,
            forced: false,
        };
    }
    let catalogue = outil_de_chargement(&deferred);
    gardes.push(catalogue);
    Fit {
        specs: gardes,
        dropped: deferred.len(),
        deferred,
        compacted: false,
        forced: false,
    }
}

/// L'outil qui charge les outils différés. Il est traité par la boucle d'agent
/// elle-même, jamais envoyé à un connecteur.
pub const CHARGER_OUTILS: &str = "charger_outils";

/// La capacité d'une extension qui pilote le navigateur de la personne.
pub const CAP_NAVIGATEUR: &str = "browser-control";
/// La capacité d'une extension qui pilote le bureau (souris, clavier, écran).
pub const CAP_BUREAU: &str = "computer-use";

/// La capacité d'une extension précise, telle que l'hôte la transmet dans
/// `AgentInput::capabilities` : `browser-control@<extension>`. Le socle range
/// ainsi les outils d'un serveur d'après ce que son extension déclare, sans
/// connaître aucune extension par son nom.
pub fn capacite_de(capacite: &str, extension: &str) -> String {
    format!("{capacite}@{}", extension.to_ascii_lowercase())
}

/// Les outils qui pilotent l'écran, rangés par sorte : ceux du navigateur
/// (une extension `browser-control`, et le navigateur intégré `browser_*`) et
/// ceux du bureau (une extension `computer-use`), sous leurs noms préfixés et
/// courts.
///
/// Du plus simple au plus lourd, pour voir ou tester une page :
/// 1. le navigateur intégré (`browser_*` de l'application) : rien à
///    installer, la personne voit ce que fait le modèle ;
/// 2. le navigateur de la personne par une extension (Chrome, Opera…) :
///    seulement si elle le demande, et si l'extension est connectée ;
/// 3. le contrôle du bureau : seulement si elle le demande.
#[derive(Debug, Default)]
pub struct OutilsEcran {
    pub navigateur: HashSet<String>,
    /// Parmi `navigateur`, ceux d'une extension (le navigateur de la
    /// personne).
    pub navigateur_externe: HashSet<String>,
    /// Le navigateur intégré de l'application est offert.
    pub navigateur_integre: bool,
    pub bureau: HashSet<String>,
}

impl OutilsEcran {
    pub fn tous(&self) -> HashSet<String> {
        self.navigateur.union(&self.bureau).cloned().collect()
    }
    pub fn is_empty(&self) -> bool {
        self.navigateur.is_empty() && self.bureau.is_empty()
    }
}

pub fn outils_ecran(
    mcp_tools: &[ToolSpec],
    integres: &[ToolSpec],
    capacites: &[String],
) -> OutilsEcran {
    let mut o = OutilsEcran::default();
    let declare = |cap: &str, extension: &str| capacites.contains(&capacite_de(cap, extension));
    for t in mcp_tools {
        let Some(reste) = t.name.strip_prefix(crate::mcp_tools::MCP_PREFIX) else {
            continue;
        };
        let serveur = reste.rsplit_once("__").map(|(s, _)| s).unwrap_or(reste);
        // `<extension>__<serveur>` : l'extension qui l'apporte.
        let extension = serveur.split("__").next().unwrap_or(serveur);
        let externe = declare(CAP_NAVIGATEUR, extension);
        let cible = if externe {
            &mut o.navigateur
        } else if declare(CAP_BUREAU, extension) {
            &mut o.bureau
        } else {
            continue;
        };
        cible.insert(t.name.clone());
        let court = reste.rsplit_once("__").map(|(_, c)| c.to_string());
        if let Some(c) = &court {
            cible.insert(c.clone());
        }
        if externe {
            o.navigateur_externe.insert(t.name.clone());
            // Le nom court n'est à l'extension que si le navigateur intégré
            // ne le porte pas déjà (`browser_click` est aux deux).
            if let Some(c) = court {
                if !integres.iter().any(|i| {
                    i.name == c
                        && !i.name.starts_with(crate::mcp_tools::MCP_PREFIX)
                        && !is_mcp_alias(i)
                }) {
                    o.navigateur_externe.insert(c);
                }
            }
        }
    }
    let integre: Vec<String> = integres
        .iter()
        .filter(|t| t.name.starts_with("browser_") && !is_mcp_alias(t))
        .map(|t| t.name.clone())
        .collect();
    o.navigateur_integre = integre.iter().any(|n| n == "browser_open");
    for n in &integre {
        o.navigateur_externe.remove(n);
    }
    o.navigateur.extend(integre);
    o
}

/// Ce que la personne demande de l'écran dans un message.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct DemandeEcran {
    pub navigateur: bool,
    /// Son propre navigateur (Chrome, Opera…, par une extension), pas le
    /// navigateur intégré.
    pub navigateur_externe: bool,
    /// `Some(false)` : elle refuse explicitement le contrôle du bureau
    /// (« n'utilise pas desktop »).
    pub bureau: Option<bool>,
}

const MOTS_NAVIGATEUR: &[&str] = &[
    "navigateur",
    "browser",
    "onglet",
    "chrome",
    "firefox",
    "edge ",
    "opera",
    "site web",
    "page web",
];

/// Le navigateur de la personne, pas celui de l'application.
const MOTS_NAVIGATEUR_EXTERNE: &[&str] = &[
    "chrome",
    "firefox",
    "edge ",
    "opera",
    "brave",
    "safari",
    "vivaldi",
    // Comet (Perplexity) se présente comme Chrome : l'extension la nomme.
    "comet",
    "mon navigateur",
    "extension",
];

const MOTS_BUREAU: &[&str] = &[
    "écran",
    "ecran",
    "screen",
    "capture d'",
    "screenshot",
    "souris",
    "mouse",
    "clavier",
    "keyboard",
    "bureau windows",
    "le bureau",
    "desktop",
    "fenêtre",
    "window",
    "prends le contrôle",
    "prendre le contrôle",
    "contrôle de l'ordinateur",
    "contrôle mon",
    "contrôler mon",
    "take control",
];

/// Ce que demande ce message : le navigateur, le bureau, ou le refus du
/// bureau. Une page web se joue dans le navigateur : « joue aux échecs dans
/// le navigateur intégré » n'offre plus le contrôle du bureau, que le modèle
/// préférait alors.
pub fn demande_ecran(texte: &str) -> DemandeEcran {
    let t = texte.to_lowercase();
    let navigateur = MOTS_NAVIGATEUR.iter().any(|m| t.contains(m));
    let navigateur_externe = MOTS_NAVIGATEUR_EXTERNE.iter().any(|m| t.contains(m))
        && !t.contains("intégré")
        && !t.contains("integre")
        && !t.contains("integré");
    let refus = regex::Regex::new(
        r"(n'utilise pas|n.utilise pas|pas de|pas le|pas par|sans|jamais|don't use|do not use|not the|without)\s+(\S+\s+){0,2}(le |la |l')?(desktop|bureau|souris|clavier|contrôle|controle|screen|écran|ecran)",
    )
    .map(|r| r.is_match(&t))
    .unwrap_or(false);
    let bureau = if refus {
        Some(false)
    } else if MOTS_BUREAU.iter().any(|m| t.contains(m)) {
        Some(true)
    } else {
        None
    };
    DemandeEcran {
        navigateur,
        navigateur_externe,
        bureau,
    }
}

/// La personne demande-t-elle le navigateur ou le contrôle de l'ordinateur ?
pub fn demande_l_ecran(texte: &str) -> bool {
    let d = demande_ecran(texte);
    d.navigateur || d.bureau == Some(true)
}

fn cout_dans_l_index(spec: &ToolSpec) -> usize {
    (spec.name.len() as f64 / BYTES_PER_TOKEN).ceil() as usize + 1
}

/// L'outil de chargement. Ce qui vient d'un connecteur est groupé par
/// connecteur — un par ligne, ce qu'il fait, combien de commandes — et le
/// modèle charge un connecteur entier par son nom ; le reste (les outils
/// intégrés différés) est nommé à plat, comme les outils « différés » de
/// Claude.
pub fn outil_de_chargement(deferred: &[ToolSpec]) -> ToolSpec {
    let mcp: Vec<&ToolSpec> = deferred.iter().filter(|s| is_mcp(s)).collect();
    let autres: Vec<&str> = deferred
        .iter()
        .filter(|s| !is_mcp(s))
        .map(|s| s.name.as_str())
        .collect();
    let mut parties = Vec::new();
    if !mcp.is_empty() {
        parties.push(catalogue_des_serveurs(&mcp));
    }
    if !autres.is_empty() {
        parties.push(format!(
            "D'autres outils sont disponibles mais pas encore chargés (la fenêtre du modèle \
             ne les porte pas tous à la fois). Pour en utiliser un, appelle d'abord cet outil \
             avec son nom ; il devient appelable au tour suivant. Disponibles : {}.",
            autres.join(", ")
        ));
    }
    let description = parties.join("\n");
    ToolSpec {
        name: CHARGER_OUTILS.to_string(),
        description,
        input_schema: serde_json::json!({
            "type": "object",
            "properties": {
                "noms": {
                    "type": "array",
                    "items": { "type": "string" },
                    "description": "Les noms exacts des outils à charger, ou le nom d'un connecteur pour charger toutes ses commandes."
                }
            },
            "required": ["noms"]
        }),
        risk: crate::tools::Risk::Low,
        required_permissions: Vec::new(),
    }
}

/// Une ligne par connecteur : son nom, combien de commandes il porte, et ce
/// qu'il fait — la description la plus explicite de ses outils, à sa première
/// phrase. Le modèle voit ce que fait chaque connecteur sans recevoir des
/// dizaines de définitions ; il charge celui que la demande désigne.
fn catalogue_des_serveurs(deferred: &[&ToolSpec]) -> String {
    let mut par_serveur: BTreeMap<String, Vec<&ToolSpec>> = BTreeMap::new();
    for spec in deferred {
        let serveur = spec
            .name
            .strip_prefix(MCP_PREFIX)
            .and_then(|r| r.rsplit_once("__").map(|(s, _)| s))
            .unwrap_or("connecteur");
        par_serveur
            .entry(serveur.to_string())
            .or_default()
            .push(spec);
    }
    let mut lignes: Vec<(usize, String)> = par_serveur
        .into_iter()
        .map(|(serveur, outils)| {
            let resume = outils
                .iter()
                .filter_map(|s| s.description.lines().map(str::trim).find(|l| !l.is_empty()))
                .max_by_key(|d| d.len())
                .map(|d| short_text(d, 140))
                .unwrap_or_default();
            let n = outils.len();
            let ligne = if resume.is_empty() {
                format!("- {serveur} ({n} commandes)")
            } else {
                format!("- {serveur} ({n} commandes) : {resume}")
            };
            (n, ligne)
        })
        .collect();
    lignes.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    let corps: String = lignes
        .iter()
        .map(|(_, l)| l.as_str())
        .collect::<Vec<_>>()
        .join("\n");
    format!(
        "D'autres connecteurs sont disponibles mais pas encore chargés (la fenêtre du modèle \
         ne les porte pas tous à la fois). Ce qu'ils font :\n{corps}\nPour en utiliser un, \
         appelle cet outil avec son nom — ou les noms de commandes exactes — ; ses commandes \
         deviennent appelables au tour suivant."
    )
}

/// Ce que le modèle a demandé à charger : retiré de `deferred`, rendu pour
/// rejoindre les outils offerts. Un nom de connecteur charge toutes ses
/// commandes ; les noms inconnus sont rendus à part.
pub fn charger(
    deferred: &mut Vec<ToolSpec>,
    args: &serde_json::Value,
) -> (Vec<ToolSpec>, Vec<String>) {
    let demandes: Vec<String> = ["noms", "names", "outils", "tools"]
        .iter()
        .find_map(|cle| args.get(*cle).and_then(|v| v.as_array()))
        .map(|a| {
            a.iter()
                .filter_map(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .collect()
        })
        .unwrap_or_default();
    let mut charges = Vec::new();
    let mut inconnus = Vec::new();
    for nom in demandes {
        // Une commande exacte d'abord.
        if let Some(i) = deferred.iter().position(|s| s.name == nom) {
            charges.push(deferred.remove(i));
            continue;
        }
        // Puis un connecteur entier : `github` charge tout `mcp__github__…`.
        let prefixe = format!("{MCP_PREFIX}{nom}__");
        let mut i = 0;
        let mut trouves = 0;
        while i < deferred.len() {
            if deferred[i].name.starts_with(&prefixe) {
                charges.push(deferred.remove(i));
                trouves += 1;
            } else {
                i += 1;
            }
        }
        if trouves == 0 {
            inconnus.push(nom);
        }
    }
    (charges, inconnus)
}

/// Outil que l'on ne retire ni n'allège : tout ce qui ne vient pas d'un
/// connecteur MCP.
fn is_builtin_like(spec: &ToolSpec, server_of: &HashMap<String, String>) -> bool {
    !is_mcp(spec) && !server_of.contains_key(&spec.name)
}

/// Le contexte du serveur d'inférence, en jetons, quand il le dit.
///
/// llama.cpp l'annonce dans `/props`. La valeur de la configuration de la
/// personne n'est pas la bonne source : le serveur a pu être lancé avec un autre
/// `-c`, et c'est lui qui refuse la requête.
pub async fn server_context(client: &reqwest::Client, endpoint: &str) -> Option<usize> {
    let url = format!("{}/props", endpoint.trim_end_matches('/'));
    let sonde = url.clone();
    let absent =
        tokio::task::spawn_blocking(move || locaryn_config::reseau::rien_n_ecoute(&sonde)).await;
    if absent.unwrap_or(false) {
        return None;
    }
    let resp = client
        .get(url)
        .timeout(std::time::Duration::from_secs(2))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let v: serde_json::Value = resp.json().await.ok()?;
    v.pointer("/default_generation_settings/n_ctx")
        .or_else(|| v.get("n_ctx"))
        .and_then(|n| n.as_u64())
        .map(|n| n as usize)
        .filter(|n| *n > 0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tools::Risk;

    fn spec(name: &str, description: &str) -> ToolSpec {
        ToolSpec {
            name: name.to_string(),
            description: description.to_string(),
            input_schema: serde_json::json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "Le chemin du fichier, avec beaucoup de détails inutiles au modèle." },
                    "description": { "type": "string", "description": "Un argument qui s'appelle description." }
                },
                "required": ["path"],
                "description": "Prose du schéma."
            }),
            risk: Risk::Medium,
            required_permissions: Vec::new(),
        }
    }

    /// Un grand contexte ne laisse plus passer des milliers de jetons d'outils :
    /// au-delà du plafond, le tri reçoit un contexte réduit.
    #[test]
    fn les_outils_sont_plafonnes_meme_avec_un_grand_contexte() {
        let peu = vec![spec("read_file", "Lit un fichier.")];
        assert_eq!(plafonner_pour_outils(100_000, &peu), 100_000);
        let beaucoup: Vec<ToolSpec> = (0..200)
            .map(|i| {
                spec(
                    &format!("mcp__srv__outil{i}"),
                    &"Une longue description. ".repeat(20),
                )
            })
            .collect();
        let ctx = plafonner_pour_outils(100_000, &beaucoup);
        assert!(budget_for(ctx) <= PLAFOND_JETONS_OUTILS + 1, "{ctx}");
        let fit = fit_selon(beaucoup, ctx, "lis un fichier", false, &[]);
        assert!(total_tokens(&fit.specs) <= PLAFOND_JETONS_OUTILS + 200);
        assert!(!fit.deferred.is_empty());
    }

    /// Les 28 outils d'un connecteur « Roblox_Studio », sous leurs deux noms, plus
    /// ceux d'un autre connecteur et un outil intégré. Les noms courts portent
    /// la permission `Mcp`, comme les vrais alias de `mcp_tools.rs`.
    fn beaucoup_d_outils() -> Vec<ToolSpec> {
        let long = "Fait quelque chose de très utile dans le logiciel. ".repeat(12);
        let mut v = vec![spec("lire_fichier", "Lit un fichier.")];
        for i in 0..28 {
            let nom = format!("studio_outil_{i}");
            v.push(spec(&format!("mcp__Roblox_Studio__{nom}"), &long));
            let mut court = spec(&nom, &long);
            court.required_permissions = vec![locaryn_shared_types::Permission::Mcp];
            v.push(court);
        }
        for i in 0..30 {
            let nom = format!("cluster_outil_{i}");
            v.push(spec(&format!("mcp__morph-grappe__{nom}"), &long));
            let mut court = spec(&nom, &long);
            court.required_permissions = vec![locaryn_shared_types::Permission::Mcp];
            v.push(court);
        }
        v
    }

    #[test]
    fn tout_ce_qui_tient_reste_tel_quel() {
        let specs = vec![
            spec("a", "Court."),
            spec("mcp__s__b", "Court."),
            spec("b", "Court."),
        ];
        let r = fit(specs.clone(), 32_768, "peu importe", &[]);
        assert_eq!(r.specs.len(), 3);
        assert_eq!(r.dropped, 0);
        assert!(!r.compacted);
    }

    #[test]
    fn un_contexte_de_8k_recoit_des_outils_qui_tiennent() {
        let avant = total_tokens(&beaucoup_d_outils());
        assert!(avant > 8192, "le cas de départ doit déborder : {avant}");
        let r = fit(
            beaucoup_d_outils(),
            8192,
            "utilise studio_outil_3 de Roblox Studio",
            &[],
        );
        assert!(
            total_tokens(&r.specs) <= budget_for(8192),
            "{}",
            total_tokens(&r.specs)
        );
        assert!(r.compacted);
        assert!(r.dropped > 0);
        // L'outil intégré reste, et celui que la demande nomme aussi.
        assert!(r.specs.iter().any(|s| s.name == "lire_fichier"));
        assert!(r.specs.iter().any(|s| s.name == "studio_outil_3"));
    }

    #[test]
    fn la_demande_departage_les_connecteurs() {
        let r = fit(beaucoup_d_outils(), 8192, "montre l'état du cluster", &[]);
        let cluster = r
            .specs
            .iter()
            .filter(|s| s.name.contains("cluster"))
            .count();
        let studio = r.specs.iter().filter(|s| s.name.contains("studio")).count();
        assert!(cluster > studio, "cluster={cluster} studio={studio}");
    }

    #[test]
    fn sans_allegement_tous_les_outils_partent_tant_qu_ils_laissent_la_place() {
        // 8 192 jetons : l'allègement retirerait des outils, le réglage par
        // défaut les garde tous tant qu'ils restent sous 80 % de la fenêtre.
        let outils = beaucoup_d_outils();
        let tous = outils.len();
        let leger = fit_selon(outils.clone(), 8192, "x", true, &[]);
        assert!(leger.dropped > 0 || leger.compacted);
        let large = fit_selon(outils.clone(), 200_000, "x", false, &[]);
        assert_eq!(large.dropped, 0);
        assert!(!large.compacted && !large.forced);
        assert!(
            large.specs.len() <= tous,
            "seuls les doublons de noms partent"
        );
        // Des outils plus gros que la fenêtre : l'allègement s'impose et le dit.
        let force = fit_selon(outils, 1024, "x", false, &[]);
        assert!(force.forced);
    }

    /// Un connecteur désigné par la personne ne disparaît jamais derrière
    /// `charger_outils`, même quand le contexte ne porte pas tous les outils :
    /// c'est ce qui faisait dire à un petit modèle qu'il n'avait pas accès à
    /// Roblox Studio.
    #[test]
    fn un_outil_impose_n_est_jamais_differe() {
        let outils = beaucoup_d_outils();
        let libre = fit_selon(outils.clone(), 2048, "x", false, &[]);
        let differe = libre
            .deferred
            .first()
            .expect("à 2 048, des outils sont différés")
            .name
            .clone();
        // Imposé sous son nom préfixé, comme le produit une mention « @ ».
        let impose = if differe.starts_with("mcp__") {
            differe.clone()
        } else {
            outils
                .iter()
                .map(|s| s.name.clone())
                .find(|n| n.starts_with("mcp__") && n.ends_with(&format!("__{differe}")))
                .unwrap_or(differe.clone())
        };
        let r = fit_selon(outils, 2048, "x", false, std::slice::from_ref(&impose));
        assert!(
            r.specs
                .iter()
                .any(|s| s.name == differe || s.name == impose),
            "l'outil imposé doit être offert"
        );
        assert!(
            r.deferred
                .iter()
                .all(|s| s.name != differe && s.name != impose),
            "l'outil imposé ne doit pas être différé"
        );
    }

    #[test]
    fn l_allegement_impose_retire_bien_des_outils_de_connecteur() {
        // Outils de connecteur offerts sous deux noms, comme en vrai : le
        // repli imposé doit pouvoir en retirer.
        let r = fit_selon(beaucoup_d_outils(), 2048, "x", false, &[]);
        assert!(r.forced);
        assert!(r.dropped > 0, "des outils de connecteur doivent partir");
    }

    #[test]
    fn un_outil_qui_ne_tient_pas_est_differe_puis_chargeable() {
        let mut r = fit_selon(beaucoup_d_outils(), 2048, "x", false, &[]);
        assert_eq!(r.deferred.len(), r.dropped);
        let chargeur = r
            .specs
            .iter()
            .find(|s| s.name == CHARGER_OUTILS)
            .expect("l'outil de chargement est offert dès qu'un outil est différé");
        // Les connecteurs différés sont nommés dans le catalogue, et chaque
        // outil différé reste chargeable par son nom exact.
        let premier = r.deferred[0].name.clone();
        assert!(
            chargeur.description.contains("Roblox_Studio")
                || chargeur.description.contains(&premier),
            "chaque connecteur différé est nommé"
        );

        let avant = r.deferred.len();
        let (charges, inconnus) = charger(
            &mut r.deferred,
            &serde_json::json!({ "noms": [premier.clone(), "n_existe_pas"] }),
        );
        assert_eq!(charges.len(), 1);
        assert_eq!(charges[0].name, premier);
        assert_eq!(inconnus, vec!["n_existe_pas".to_string()]);
        assert_eq!(r.deferred.len(), avant - 1);
    }

    // ── Le catalogue (réglage « Alléger les outils ») ──────────────────────

    /// En mode catalogue, le modèle reçoit un connecteur par ligne — son nom,
    /// le nombre de commandes, ce qu'il fait — et jamais la liste des
    /// commandes : c'est la demande qui déplie.
    #[test]
    fn le_catalogue_nomme_les_connecteurs_sans_leurs_commandes() {
        let r = fit_selon(beaucoup_d_outils(), 8192, "x", true, &[]);
        let catalogue = r
            .specs
            .iter()
            .find(|s| s.name == CHARGER_OUTILS)
            .expect("le catalogue est offert");
        assert!(catalogue.description.contains("Roblox_Studio"));
        assert!(catalogue.description.contains("morph-grappe"));
        assert!(catalogue.description.contains("28 commandes"));
        assert!(catalogue.description.contains("30 commandes"));
        assert!(
            !catalogue.description.contains("studio_outil_5"),
            "aucune commande ne doit être nommée : {}",
            catalogue.description
        );
        assert_eq!(r.deferred.len(), 58, "les commandes restent différées");
        assert_eq!(r.dropped, 58);
        // L'outil intégré, lui, reste offert.
        assert!(r.specs.iter().any(|s| s.name == "lire_fichier"));
        assert!(!r.forced && !r.compacted);
    }

    /// Un connecteur entier se charge par son nom ; une commande exacte aussi.
    #[test]
    fn le_catalogue_charge_un_connecteur_entier() {
        let mut r = fit_selon(beaucoup_d_outils(), 8192, "x", true, &[]);
        let (charges, inconnus) = charger(
            &mut r.deferred,
            &serde_json::json!({ "noms": ["Roblox_Studio"] }),
        );
        assert_eq!(charges.len(), 28, "toutes les commandes du connecteur");
        assert!(inconnus.is_empty());
        assert!(charges
            .iter()
            .all(|s| s.name.starts_with("mcp__Roblox_Studio__")));
        // Une commande exacte continue de fonctionner.
        let reste = r.deferred[0].name.clone();
        let (une, inconnus) = charger(
            &mut r.deferred,
            &serde_json::json!({ "noms": [reste.clone()] }),
        );
        assert_eq!(une.len(), 1);
        assert_eq!(une[0].name, reste);
        assert!(inconnus.is_empty());
    }

    /// Les outils `@` de la personne ne passent jamais par le catalogue : le
    /// modèle ne doit pas recharger ce qu'elle a déjà désigné.
    #[test]
    fn le_catalogue_garde_les_outils_imposes() {
        let impose = "mcp__Roblox_Studio__studio_outil_3".to_string();
        let r = fit_selon(
            beaucoup_d_outils(),
            8192,
            "x",
            true,
            std::slice::from_ref(&impose),
        );
        assert!(r.specs.iter().any(|s| s.name == "lire_fichier"));
        assert!(
            r.specs.iter().any(|s| {
                s.name == "studio_outil_3" || s.name == "mcp__Roblox_Studio__studio_outil_3"
            }),
            "l'outil imposé doit être offert"
        );
        assert!(
            r.deferred.iter().all(|s| {
                s.name != "studio_outil_3" && s.name != "mcp__Roblox_Studio__studio_outil_3"
            }),
            "l'outil imposé ne doit pas être au catalogue"
        );
    }

    /// Un outil déjà offert au tour précédent reste offert, sous l'un ou
    /// l'autre de ses noms : le modèle ne le recharge pas à chaque message.
    #[test]
    fn le_catalogue_garde_les_outils_deja_offerts() {
        let mut specs = vec![spec("lire_fichier", "Lit un fichier.")];
        for i in 0..10 {
            let nom = format!("t{i}");
            let long = "Fait quelque chose d'utile dans le connecteur. ".repeat(6);
            specs.push(spec(&format!("mcp__s__{nom}"), &long));
            let mut court = spec(&nom, &long);
            court.required_permissions = vec![locaryn_shared_types::Permission::Mcp];
            specs.push(court);
        }
        // `t0` offert sous son nom préfixé (rechargé par le catalogue), `t1`
        // sous son nom court.
        let deja: HashSet<String> = ["mcp__s__t0".to_string(), "t1".to_string()]
            .into_iter()
            .collect();
        let r = catalogue_avec(specs, &[], &deja);
        assert!(
            r.specs.iter().any(|s| s.name == "t0"),
            "reconnu par son nom préfixé du tour précédent"
        );
        assert!(r.specs.iter().any(|s| s.name == "t1"));
        assert_eq!(r.deferred.len(), 8);
    }

    #[test]
    fn un_seul_nom_par_outil_quand_cela_suffit() {
        // Trop gros avec deux noms, assez petit avec un seul.
        let mut specs = Vec::new();
        for i in 0..10 {
            specs.push(spec(&format!("mcp__s__t{i}"), "Court."));
            specs.push(spec(&format!("t{i}"), "Court."));
        }
        let un_nom = total_tokens(&specs) / 2;
        let ctx = (un_nom as f64 / CONTEXT_SHARE).ceil() as usize + 8;
        let r = fit(specs, ctx, "x", &[]);
        assert_eq!(r.specs.len(), 10);
        assert!(r.specs.iter().all(|s| !s.name.starts_with("mcp__")));
        assert!(!r.compacted);
    }

    #[test]
    fn le_nom_court_suffit_quand_il_est_offert() {
        let specs = vec![spec("mcp__a__ouvrir", "x"), spec("ouvrir", "x")];
        let (kept, server_of) = one_name_per_tool(specs);
        let noms: Vec<&str> = kept.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(noms, ["ouvrir"]);
        assert_eq!(server_of["ouvrir"], "a");
    }

    #[test]
    fn un_connecteur_ne_prend_pas_le_nom_d_un_outil_integre() {
        let mut alias = spec("browser_click", "Chrome.");
        alias.required_permissions = vec![locaryn_shared_types::Permission::Mcp];
        let specs = vec![
            spec("browser_click", "Navigateur intégré."),
            spec("mcp__morph-chrome__chrome__browser_click", "Chrome."),
            alias,
            spec("mcp__morph-chrome__chrome__browser_status", "Chrome."),
            spec("browser_status", "Chrome."),
        ];
        let (kept, server_of) = one_name_per_tool(specs);
        let noms: Vec<&str> = kept.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(
            noms,
            [
                "browser_click",
                "mcp__morph-chrome__chrome__browser_click",
                "browser_status"
            ]
        );
        assert_eq!(kept[0].description, "Navigateur intégré.");
        assert!(!server_of.contains_key("browser_click"));
        assert_eq!(server_of["browser_status"], "morph-chrome__chrome");
    }

    #[test]
    fn le_navigateur_integre_passe_avant_celui_de_l_extension() {
        let mut alias = spec("browser_click", "Chrome.");
        alias.required_permissions = vec![locaryn_shared_types::Permission::Mcp];
        let mut statut = spec("browser_status", "Chrome.");
        statut.required_permissions = vec![locaryn_shared_types::Permission::Mcp];
        let mcp = vec![
            spec("mcp__morph-chrome__chrome__browser_click", "Chrome."),
            spec("mcp__morph-chrome__chrome__browser_status", "Chrome."),
            spec("mcp__morph-pilote__pilote__desktop_click", "Bureau."),
        ];
        let tous = vec![
            spec("browser_open", "Intégré."),
            spec("browser_click", "Intégré."),
            alias,
            statut,
        ];
        let capacites = vec![
            capacite_de(CAP_NAVIGATEUR, "morph-chrome"),
            capacite_de(CAP_BUREAU, "morph-pilote"),
        ];
        let o = outils_ecran(&mcp, &tous, &capacites);
        assert!(o.navigateur_integre);
        assert!(o.navigateur_externe.contains("browser_status"));
        assert!(o
            .navigateur_externe
            .contains("mcp__morph-chrome__chrome__browser_click"));
        assert!(
            !o.navigateur_externe.contains("browser_click"),
            "c'est l'intégré"
        );
        assert!(!o.navigateur_externe.contains("browser_open"));
        assert!(o.bureau.contains("desktop_click"));
    }

    #[test]
    fn deux_connecteurs_au_meme_nom_sans_nom_court_gardent_leur_nom_prefixe() {
        let specs = vec![spec("mcp__a__ouvrir", "x"), spec("mcp__b__ouvrir", "x")];
        let (kept, _) = one_name_per_tool(specs);
        assert_eq!(kept.len(), 2);
    }

    #[test]
    fn un_serveur_d_extension_contenant_deux_soulignes_est_lu_correctement() {
        let specs = vec![
            spec("mcp__morph-grappe__cluster__cluster_status", "x"),
            spec("cluster_status", "x"),
        ];
        let (kept, server_of) = one_name_per_tool(specs);
        assert_eq!(kept.len(), 1);
        assert_eq!(server_of["cluster_status"], "morph-grappe__cluster");
    }

    #[test]
    fn un_argument_nomme_description_survit_a_l_allegement() {
        let c = compact(&spec(
            "t",
            "Lit le contenu du fichier demandé. Seconde phrase.",
        ));
        let props = &c.input_schema["properties"];
        assert!(props.get("description").is_some(), "{props}");
        // `path` est obligatoire : sa description reste, raccourcie. L'argument
        // facultatif qui s'appelle « description » existe toujours, sans prose.
        assert!(props["path"].get("description").is_some());
        assert!(props["description"].get("description").is_none());
        assert!(c.input_schema.get("description").is_none());
        assert_eq!(c.description, "Lit le contenu du fichier demandé.");
        assert_eq!(c.input_schema["required"][0], "path");
    }

    #[test]
    fn un_argument_obligatoire_garde_sa_description_courte() {
        let mut schema = serde_json::json!({
            "type": "object",
            "properties": {
                "datamodel_type": { "type": "string", "enum": ["Edit"], "description": "Le datamodel visé. C'est un argument obligatoire. Plus de détails inutiles ici." },
                "note": { "type": "string", "description": "Facultatif, avec beaucoup de prose." }
            },
            "required": ["datamodel_type"]
        });
        strip_schema_prose(&mut schema, false);
        let props = &schema["properties"];
        assert_eq!(
            props["datamodel_type"]["description"],
            "Le datamodel visé. C'est un argument obligatoire."
        );
        assert_eq!(props["datamodel_type"]["enum"][0], "Edit");
        assert!(props["note"].get("description").is_none());
    }

    #[test]
    fn une_description_trop_longue_est_coupee() {
        let d = short_description(&"mot ".repeat(200));
        assert!(d.chars().count() <= SHORT_DESCRIPTION);
        assert!(d.ends_with('…'));
    }

    #[test]
    fn une_page_web_n_appelle_pas_le_bureau() {
        let d = demande_ecran("joue au echec dans le navigateur integrer");
        assert!(d.navigateur);
        assert_eq!(d.bureau, None);
    }

    #[test]
    fn un_refus_du_bureau_est_entendu() {
        let d = demande_ecran("nan utilise pas desktop et joue dans le navigateur intégré !");
        assert!(d.navigateur);
        assert_eq!(d.bureau, Some(false));
        let d = demande_ecran("teste le site dans le navigateur intégré");
        assert!(d.navigateur && !d.navigateur_externe);
        let d = demande_ecran("ouvre-le dans mon Chrome");
        assert!(d.navigateur_externe);
        let d = demande_ecran("prends le contrôle de mon ordinateur");
        assert_eq!(d.bureau, Some(true));
    }

    #[test]
    fn une_consigne_venue_de_la_barre_laterale_d_un_navigateur_vise_ce_navigateur() {
        let d = demande_ecran(
            "remplis le formulaire\n\n(Consigne envoyée depuis la barre latérale de Comet — browser « comet »)",
        );
        assert!(d.navigateur && d.navigateur_externe);
        assert!(demande_ecran("ouvre-le dans Vivaldi").navigateur_externe);
    }
}
