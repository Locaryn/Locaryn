//! Le catalogue de modèles d'un fournisseur : le lire, le garder, le relire.
//!
//! Lu chez le fournisseur et non figé dans le paquet — c'est ce qui fait qu'un
//! modèle publié ce matin apparaît sans nouvelle version de l'extension. Gardé
//! sur disque le temps déclaré par le manifeste, et resservi tel quel quand la
//! lecture échoue : une liste d'hier vaut mieux qu'un écran vide.

use crate::gateway::{Compte, Disponibles};
use crate::{stored_key, DeclaredProvider, Host};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// Un modèle du catalogue.
///
/// Les champs sont ceux que tous les catalogues compatibles OpenAI publient,
/// plus ceux qu'une passerelle ajoute et dont l'utilisateur a réellement
/// besoin pour choisir : la fenêtre de contexte et le prix.
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct CloudModel {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub context_length: u64,
    /// Prix pour un million de jetons d'entrée, en dollars. `None` quand le
    /// catalogue n'en publie pas — un modèle gratuit affiche 0.
    #[serde(default)]
    pub prompt_price_per_m: Option<f64>,
    #[serde(default)]
    pub completion_price_per_m: Option<f64>,
    /// `text`, `text+image`… tel que le catalogue le déclare.
    #[serde(default)]
    pub modality: String,
    /// Le modèle sait-il appeler des outils ? Sans cela, la boucle d'outils
    /// tourne à vide, et il vaut mieux le dire avant.
    #[serde(default)]
    pub supports_tools: bool,
    /// La passerelle peut-elle le servir ? `None` : elle ne le dit pas.
    /// `Some(false)` : publié, mais son fournisseur n'est pas connecté — il
    /// échouera (`cloud_provider.local.available_models`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub available: Option<bool>,
    /// Pour un moteur de la machine : ses poids sont-ils déjà sur le disque ?
    /// `None` : la passerelle ne le dit pas (un service distant).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub installed: Option<bool>,
    /// Ce que le modèle produit : `chat`, `image`, `video`, `music`, `3d`,
    /// `speech`, `transcription`, `realtime`, `embedding`, `rerank`…
    #[serde(default = "genre_conversation")]
    pub kind: String,
    /// Pourquoi le modèle ne répond pas, quand une sonde ou un usage l'a vu
    /// échouer (voir [`crate::sonde`]). Posé à la lecture, jamais gardé dans
    /// le catalogue : le verdict a sa propre durée de vie.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unavailable_reason: Option<String>,
    /// Pour un moteur de la machine : l'appareil pour lequel cette variante
    /// est faite (`npu`, `gpu`, `cpu`), tel que le catalogue du moteur le
    /// déclare. `None` : la passerelle ne le dit pas.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device: Option<String>,
    /// `full` : le modèle tourne entièrement sur `device` ; `partial` : une
    /// partie des calculs seulement, le reste ailleurs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub offload: Option<String>,
    /// Le moteur qui le sert, en clair.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub engine: Option<String>,
    /// Le fournisseur d'exécution du moteur (ONNX Runtime…), quand il le dit.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub execution_provider: Option<String>,
    /// Les autres noms sous lesquels ce modèle est connu (nom long de la
    /// variante…) : c'est ce qui le fait reconnaître sur les cartes d'autres
    /// catalogues.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub aliases: Vec<String>,
    /// Le moteur l'a-t-il en mémoire en ce moment ?
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub loaded: Option<bool>,
    /// Où il tourne vraiment, d'après le moteur : posé seulement sur le
    /// modèle chargé.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub runtime: Option<ModelRuntime>,
    /// Pour un moteur de la machine : la taille de ses poids sur le disque,
    /// en octets, quand il la publie.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size_bytes: Option<u64>,
}

/// Ce que le moteur rapporte du modèle qu'il fait tourner.
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct ModelRuntime {
    #[serde(default)]
    pub engine: String,
    /// `npu`, `gpu`, `cpu`.
    #[serde(default)]
    pub device: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub execution_provider: Option<String>,
    /// La variante exacte chargée.
    #[serde(default)]
    pub variant: String,
    /// `engine` : déclaré par le moteur ; `served_variant` : la variante que
    /// la passerelle lui a fait servir.
    #[serde(default)]
    pub source: String,
}

/// Un champ texte non vide d'une entrée de catalogue.
fn texte_non_vide(m: &serde_json::Value, champ: &str) -> Option<String> {
    m.get(champ)
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

/// Les champs d'exécution qu'un moteur de la machine publie avec ses modèles.
fn lire_execution(m: &serde_json::Value, modele: &mut CloudModel) {
    modele.device = texte_non_vide(m, "device").map(|d| d.to_ascii_lowercase());
    modele.offload = texte_non_vide(m, "offload").map(|d| d.to_ascii_lowercase());
    modele.engine = texte_non_vide(m, "engine");
    modele.execution_provider = texte_non_vide(m, "execution_provider");
    modele.aliases = m
        .get("aliases")
        .and_then(serde_json::Value::as_array)
        .map(|l| {
            l.iter()
                .filter_map(serde_json::Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    modele.loaded = m.get("loaded").and_then(serde_json::Value::as_bool);
    modele.size_bytes = m
        .get("size_bytes")
        .and_then(serde_json::Value::as_u64)
        .filter(|t| *t > 0);
    modele.runtime = m
        .get("runtime")
        .filter(|r| r.is_object())
        .and_then(|r| serde_json::from_value::<ModelRuntime>(r.clone()).ok())
        .map(|mut r| {
            r.device = r.device.to_ascii_lowercase();
            r
        });
}

fn genre_conversation() -> String {
    GENRE_CONVERSATION.to_string()
}

/// Le genre des modèles qui conversent : le seul que le chat propose.
pub const GENRE_CONVERSATION: &str = "chat";

/// Le format du catalogue gardé. Un catalogue plus ancien n'a pas les genres :
/// il est relu au lieu d'être servi, sinon des centaines de modèles d'image
/// passeraient pour des modèles de conversation.
pub const FORMAT_CATALOGUE: u32 = 2;

impl CloudModel {
    /// Un modèle que le chat peut proposer : il converse, et le compte peut
    /// l'appeler.
    pub fn pour_le_chat(&self) -> bool {
        self.utilisable() && capacite_du_genre(&self.kind).is_none()
    }

    /// Ni refusé par le compte, ni vu en échec.
    pub fn utilisable(&self) -> bool {
        self.available != Some(false) && self.unavailable_reason.is_none()
    }
}

/// Le catalogue gardé sur disque.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct CachedCatalog {
    pub updated_at: String,
    pub models: Vec<CloudModel>,
    #[serde(default)]
    pub format: u32,
    /// Les comptes branchés sur la passerelle, quand elle en parle.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub comptes: Option<Vec<Compte>>,
    /// Les modèles que le morph essaie encore : la liste va bouger.
    #[serde(default)]
    pub en_attente: u64,
}

/// Tant que des essais sont en cours, le catalogue se relit à ce rythme.
const RELECTURE_PENDANT_ESSAIS: i64 = 30;

impl CachedCatalog {
    pub fn path(data_dir: &Path, provider_id: &str) -> PathBuf {
        // Le nom du fichier vient d'un identifiant de manifeste : le réduire à
        // des caractères sûrs évite qu'un « ../ » aille écrire ailleurs.
        let safe: String = provider_id
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
            .collect();
        data_dir.join("cloud").join(format!("{safe}.json"))
    }

    pub fn load(data_dir: &Path, provider_id: &str) -> Option<Self> {
        let text = std::fs::read_to_string(Self::path(data_dir, provider_id)).ok()?;
        serde_json::from_str(&text).ok()
    }

    pub fn save(&self, data_dir: &Path, provider_id: &str) -> std::io::Result<()> {
        let path = Self::path(data_dir, provider_id);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(
            path,
            serde_json::to_string(self).unwrap_or_else(|_| "{}".into()),
        )
    }

    /// Les modèles marqués utilisables ; vide si rien n'a été marqué.
    pub fn utilisables(&self) -> std::collections::HashSet<String> {
        self.models
            .iter()
            .filter(|m| m.available == Some(true))
            .map(|m| m.id.clone())
            .collect()
    }

    /// Les modèles gratuits.
    pub fn gratuits(&self) -> std::collections::HashSet<String> {
        self.models
            .iter()
            .filter(|m| m.prompt_price_per_m == Some(0.0) && m.completion_price_per_m == Some(0.0))
            .map(|m| m.id.clone())
            .collect()
    }

    /// Combien de modèles sont utilisables, si le catalogue a été marqué.
    pub fn nombre_utilisables(&self) -> Option<usize> {
        self.models.iter().any(|m| m.available.is_some()).then(|| {
            self.models
                .iter()
                .filter(|m| m.available == Some(true))
                .count()
        })
    }

    /// Le catalogue est-il encore frais pour cette fenêtre de fraîcheur ?
    pub fn is_fresh(&self, refresh_hours: u32) -> bool {
        if self.models.is_empty() || refresh_hours == 0 || self.format < FORMAT_CATALOGUE {
            return false;
        }
        chrono::DateTime::parse_from_rfc3339(&self.updated_at)
            .map(|t| {
                let age = chrono::Utc::now().signed_duration_since(t.with_timezone(&chrono::Utc));
                let duree = if self.en_attente > 0 {
                    chrono::Duration::seconds(RELECTURE_PENDANT_ESSAIS)
                } else {
                    chrono::Duration::hours(i64::from(refresh_hours))
                };
                age < duree
            })
            .unwrap_or(false)
    }
}

/// La liste des modèles du fournisseur.
pub async fn models(
    host: &Host<'_>,
    p: &DeclaredProvider,
    refresh: bool,
) -> Result<Vec<CloudModel>, String> {
    let cache = CachedCatalog::load(host.data_dir, &p.id);
    if !refresh {
        if let Some(c) = cache
            .as_ref()
            .filter(|c| c.is_fresh(p.manifest.refresh_hours))
        {
            return Ok(avec_sondes(host, p, c.models.clone(), false));
        }
    }

    let lus = lire_et_garder(host, p, cache).await?;
    Ok(avec_sondes(host, p, lus, refresh))
}

/// Les verdicts des sondes posés sur la liste, et la sonde relancée en
/// tâche de fond pour les modèles qui n'en ont pas de frais.
fn avec_sondes(
    host: &Host<'_>,
    p: &DeclaredProvider,
    mut models: Vec<CloudModel>,
    tout: bool,
) -> Vec<CloudModel> {
    crate::sonde::lancer(host, p, &models, tout);
    crate::sonde::appliquer(host, &p.id, &mut models);
    models
}

/// Lire chez le fournisseur et garder sur disque ; le catalogue gardé quand
/// la lecture échoue.
async fn lire_et_garder(
    host: &Host<'_>,
    p: &DeclaredProvider,
    cache: Option<CachedCatalog>,
) -> Result<Vec<CloudModel>, String> {
    let lecture = match fetch(host, p).await {
        // La passerelle locale refuse la clé gardée : elle en redonne une.
        Err(Echec::Refus(_)) if crate::gateway::renouveler_cle(host, p).await => {
            fetch(host, p).await
        }
        autre => autre,
    };
    match lecture {
        Ok(models) => {
            let disponibles = crate::gateway::modeles_disponibles(host, p).await;
            Ok(garder(host, p, models, disponibles, cache.as_ref()))
        }
        Err(e) => match cache {
            Some(c) if !c.models.is_empty() => {
                tracing::warn!(fournisseur = %p.id, erreur = %e.texte(), "liste illisible, catalogue gardé");
                Ok(c.models)
            }
            _ => Err(e.texte()),
        },
    }
}

/// Marquer les modèles, puis écrire le catalogue sur le disque.
fn garder(
    host: &Host<'_>,
    p: &DeclaredProvider,
    models: Vec<CloudModel>,
    disponibles: Option<Disponibles>,
    precedent: Option<&CachedCatalog>,
) -> Vec<CloudModel> {
    let (comptes, en_attente) = disponibles
        .as_ref()
        .map_or((None, 0), |d| (d.comptes.clone(), d.en_attente));
    let catalog = CachedCatalog {
        updated_at: chrono::Utc::now().to_rfc3339(),
        models: marquer_disponibles(p, models, disponibles, precedent),
        format: FORMAT_CATALOGUE,
        comptes,
        en_attente,
    };
    if let Err(e) = catalog.save(host.data_dir, &p.id) {
        tracing::warn!(erreur = %e, "catalogue non enregistré");
    }
    catalog.models
}

/// Relire où en sont les comptes de la passerelle, et la liste s'ils ont
/// changé : un compte connecté, une clé remplacée ou un essai terminé
/// n'apparaissaient qu'à l'expiration du catalogue, une heure plus tard.
///
/// `None` : la passerelle ne dit rien de ses comptes.
pub async fn suivre_les_comptes(host: &Host<'_>, p: &DeclaredProvider) -> Option<CachedCatalog> {
    let disponibles = crate::gateway::modeles_disponibles(host, p).await?;
    let cache = CachedCatalog::load(host.data_dir, &p.id);
    let inchange = cache.as_ref().is_some_and(|c| {
        c.comptes == disponibles.comptes
            && c.en_attente == disponibles.en_attente
            && !c.models.is_empty()
    });
    if inchange {
        return cache;
    }
    match fetch(host, p).await {
        Ok(models) => {
            garder(host, p, models, Some(disponibles), cache.as_ref());
        }
        // Les comptes se lisent, pas la liste : la clé, le plus souvent. La
        // prochaine lecture du catalogue la renouvelle.
        Err(e) => {
            tracing::warn!(fournisseur = %p.id, erreur = %e.texte(), "liste non relue après un changement de compte");
            let mut c = cache.unwrap_or_default();
            c.comptes = disponibles.comptes;
            c.en_attente = disponibles.en_attente;
            return Some(c);
        }
    }
    CachedCatalog::load(host.data_dir, &p.id)
}

/// Marquer chaque modèle d'après la liste de ceux que la passerelle sert
/// vraiment, et mettre ceux-là en tête.
///
/// Si la commande a échoué — passerelle encore au démarrage, le plus souvent —
/// le marquage du catalogue précédent est repris : le perdre faisait
/// réapparaître des centaines de modèles inutilisables (Locaryn/Locaryn#90).
/// Sans liste déclarée ni marquage connu, rien ne change : mieux vaut tout
/// montrer que tout cacher.
fn marquer_disponibles(
    p: &DeclaredProvider,
    mut models: Vec<CloudModel>,
    disponibles: Option<Disponibles>,
    precedent: Option<&CachedCatalog>,
) -> Vec<CloudModel> {
    let (utilisables, gratuits) = match disponibles {
        Some(d) => (d.ids, d.gratuits),
        None => match precedent
            .map(|c| (c.utilisables(), c.gratuits()))
            .filter(|(l, _)| !l.is_empty())
        {
            Some(listes) => {
                tracing::info!(fournisseur = %p.id, "liste des modèles utilisables illisible : marquage précédent repris");
                listes
            }
            None => return models,
        },
    };
    for m in &mut models {
        m.available = Some(utilisables.contains(&m.id));
        // Un modèle gratuit sans prix publié : l'interface lisait « prix
        // inconnu », et le filtre « Gratuits » restait vide.
        if gratuits.contains(&m.id) {
            m.prompt_price_per_m = Some(0.0);
            m.completion_price_per_m = Some(0.0);
        }
    }
    // Tri stable : l'ordre du fournisseur reste, les utilisables d'abord.
    models.sort_by_key(|m| m.available != Some(true));
    models
}

/// Pourquoi la liste n'a pas été lue.
enum Echec {
    /// La clé est refusée, ou manque.
    Refus(String),
    Autre(String),
}

impl Echec {
    fn texte(&self) -> String {
        match self {
            Self::Refus(t) | Self::Autre(t) => t.clone(),
        }
    }
}

/// Lire la liste chez le fournisseur.
async fn fetch(host: &Host<'_>, p: &DeclaredProvider) -> Result<Vec<CloudModel>, Echec> {
    let url = p.manifest.effective_models_url();
    let mut req = crate::http_for(host, p).get(&url);
    // La clé n'est pas toujours nécessaire pour lire un catalogue ; quand elle
    // l'est, l'absence se voit sur un 401 explicite plutôt que sur une liste
    // vide.
    let cle = stored_key(host, &p.id);
    if let Some(key) = &cle {
        req = req.bearer_auth(key);
    }
    for (name, value) in &p.manifest.headers {
        req = req.header(name.as_str(), value.as_str());
    }
    let resp = req
        .send()
        .await
        .map_err(|e| Echec::Autre(format!("{} est injoignable : {e}", p.label())))?;
    if !resp.status().is_success() {
        let code = resp.status();
        return Err(match code.as_u16() {
            // Pas de clé du tout : il n'y a rien à « vérifier », elle manque.
            401 | 403 if cle.is_none() && p.manifest.local.is_some() => Echec::Refus(format!(
                "{} attend sa clé d'accès. Locaryn la demande à la passerelle dès qu'elle est \
                 prête.",
                p.label()
            )),
            401 | 403 if cle.is_none() => Echec::Refus(format!(
                "{} demande une clé d'accès : collez-la dans ce dossier.",
                p.label()
            )),
            401 | 403 => Echec::Refus(format!(
                "{} a refusé la clé ({code}). Vérifiez-la dans le panneau du fournisseur.",
                p.label()
            )),
            _ => Echec::Autre(format!("{} a répondu {code}.", p.label())),
        });
    }
    let body: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| Echec::Autre(format!("Réponse illisible de {} : {e}", p.label())))?;
    Ok(parse_models(&body))
}

/// Extraire les modèles d'une réponse au format OpenAI.
///
/// Isolée du réseau pour être testable : c'est la partie qui casse quand un
/// fournisseur change la forme de sa réponse.
pub fn parse_models(body: &serde_json::Value) -> Vec<CloudModel> {
    let list = body
        .get("data")
        .and_then(|d| d.as_array())
        .or_else(|| body.get("models").and_then(|d| d.as_array()))
        .or_else(|| body.as_array());
    let Some(list) = list else {
        return Vec::new();
    };

    // Un même identifiant publié deux fois n'apparaît qu'une fois : le
    // premier gagne, l'ordre du fournisseur reste.
    let mut vus = std::collections::HashSet::new();
    list.iter()
        .filter_map(|m| {
            let id = m.get("id").and_then(|v| v.as_str())?.trim().to_string();
            if id.is_empty() {
                return None;
            }
            let pricing = m.get("pricing");
            // Les prix sont publiés par jeton, en chaîne. Par million, ils
            // deviennent lisibles — et comparables à ce qu'affichent les
            // fournisseurs eux-mêmes.
            let per_million = |champ: &str| -> Option<f64> {
                pricing?
                    .get(champ)
                    .and_then(|v| {
                        v.as_str()
                            .and_then(|s| s.parse::<f64>().ok())
                            .or_else(|| v.as_f64())
                    })
                    .map(|prix| prix * 1_000_000.0)
            };
            let architecture = m.get("architecture");
            let mut modele = CloudModel {
                name: m
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&id)
                    .to_string(),
                description: m
                    .get("description")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string(),
                context_length: m
                    .get("context_length")
                    .and_then(serde_json::Value::as_u64)
                    .or_else(|| m.get("top_provider")?.get("context_length")?.as_u64())
                    .unwrap_or(0),
                prompt_price_per_m: per_million("prompt"),
                completion_price_per_m: per_million("completion"),
                modality: architecture
                    .and_then(|a| a.get("modality"))
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string(),
                // Deux formes publiées : la liste des paramètres acceptés, ou
                // un drapeau de capacités. Ne lire que la première faisait
                // passer tous les modèles d'une passerelle pour incapables
                // d'appeler des outils.
                supports_tools: m
                    .get("supported_parameters")
                    .and_then(|v| v.as_array())
                    .map(|params| {
                        params
                            .iter()
                            .filter_map(|p| p.as_str())
                            .any(|p| p == "tools" || p == "tool_choice")
                    })
                    .unwrap_or(false)
                    || m.get("capabilities")
                        .and_then(|c| c.get("tool_calling"))
                        .and_then(serde_json::Value::as_bool)
                        .unwrap_or(false),
                available: None,
                installed: m.get("installed").and_then(serde_json::Value::as_bool),
                kind: genre(m, &id),
                unavailable_reason: None,
                id,
                ..Default::default()
            };
            lire_execution(m, &mut modele);
            Some(modele)
        })
        .filter(|m| vus.insert(m.id.to_ascii_lowercase()))
        .collect()
}

/// Le genre d'un modèle, d'après ce que le catalogue publie.
///
/// Trois formes coexistent : un `type` explicite (avec un `subtype` pour
/// l'audio), les modalités de sortie, ou la modalité « entrée->sortie » des
/// catalogues façon OpenRouter. À défaut, quelques noms sans ambiguïté ; le
/// reste converse.
pub fn genre(m: &serde_json::Value, id: &str) -> String {
    let texte = |champ: &str| {
        m.get(champ)
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_ascii_lowercase())
            .filter(|s| !s.is_empty())
    };
    if let Some(t) = texte("type") {
        return genre_declare(&t, texte("subtype").as_deref());
    }
    let sorties: Vec<String> = m
        .get("output_modalities")
        .and_then(|v| v.as_array())
        .map(|l| {
            l.iter()
                .filter_map(|x| x.as_str())
                .map(str::to_ascii_lowercase)
                .collect()
        })
        .or_else(|| {
            let modalite = m.get("architecture")?.get("modality")?.as_str()?;
            let sortie = modalite.split("->").nth(1)?;
            Some(
                sortie
                    .split('+')
                    .map(|s| s.trim().to_ascii_lowercase())
                    .collect(),
            )
        })
        .unwrap_or_default();
    if let Some(g) = genre_des_sorties(&sorties) {
        return g.to_string();
    }
    genre_du_nom(id).to_string()
}

fn genre_declare(t: &str, sous_type: Option<&str>) -> String {
    match (t, sous_type) {
        ("chat" | "text" | "completion" | "responses" | "llm", _) => GENRE_CONVERSATION.into(),
        ("image" | "images" | "image_generation", _) => "image".into(),
        ("embedding" | "embeddings", _) => "embedding".into(),
        ("audio", Some("speech" | "tts")) | ("speech" | "tts", _) => "speech".into(),
        ("audio", Some("transcription" | "stt" | "asr")) | ("transcription", _) => {
            "transcription".into()
        }
        (autre, _) => autre.into(),
    }
}

fn genre_des_sorties(sorties: &[String]) -> Option<&'static str> {
    if sorties.is_empty() || sorties.iter().any(|s| s == "text") {
        return None;
    }
    let a = |nom: &str| sorties.iter().any(|s| s == nom);
    Some(if a("image") {
        "image"
    } else if a("video") {
        "video"
    } else if a("audio") {
        "speech"
    } else if a("3d") || a("mesh") {
        "3d"
    } else {
        return None;
    })
}

/// Les mots d'un identifiant qui trahissent un modèle qui ne converse pas,
/// avec son genre. Le catalogue de NIM n'a ni `type` ni modalités : sans
/// cette liste, embeddings, notes de récompense et garde-fous passaient
/// pour des modèles de conversation (Locaryn/Locaryn#138).
const GENRES_PAR_NOM: [(&str, &str); 22] = [
    ("realtime", "realtime"),
    ("embed", "embedding"),
    ("rerank", "rerank"),
    ("retriever", "embedding"),
    ("nvclip", "embedding"),
    ("bge-", "embedding"),
    ("arctic-embed", "embedding"),
    ("reward", "reward"),
    ("guard", "guard"),
    ("content-safety", "guard"),
    ("topic-control", "guard"),
    ("safety-guard", "guard"),
    ("deplot", "vision"),
    ("kosmos", "vision"),
    ("grounding-dino", "vision"),
    ("ocdrnet", "vision"),
    ("paddleocr", "vision"),
    ("-parse", "vision"),
    ("whisper", "transcription"),
    ("parakeet", "transcription"),
    ("stable-diffusion", "image"),
    ("flux.1", "image"),
];

fn genre_du_nom(id: &str) -> &'static str {
    let id = id.to_ascii_lowercase();
    GENRES_PAR_NOM
        .iter()
        .find(|(mot, _)| id.contains(mot))
        .map(|(_, g)| *g)
        .unwrap_or(GENRE_CONVERSATION)
}

/// La capacité d'extension qui se sert d'un genre de modèle ; `None` pour la
/// conversation, que l'application sert elle-même.
///
/// Un modèle d'image n'a rien à faire dans la liste tant qu'aucune extension
/// installée ne sait générer d'image. Le lien passe par la capacité déclarée,
/// jamais par le nom d'une extension.
pub fn capacite_du_genre(genre: &str) -> Option<&str> {
    match genre {
        GENRE_CONVERSATION | "" => None,
        "image" => Some("image-gen"),
        "video" => Some("video-gen"),
        "music" => Some("music-gen"),
        "3d" => Some("3d-gen"),
        "speech" => Some("voice-tts"),
        "transcription" => Some("speech-to-text"),
        "realtime" => Some("voice-conversation"),
        "embedding" | "rerank" => Some("rag-qa"),
        autre => Some(autre),
    }
}

/// Les modèles à proposer : ceux que le compte peut appeler, de la
/// conversation ou d'un genre qu'une extension active sait utiliser.
///
/// `avec_masques` garde ceux que le compte refuse ou qu'une sonde a vus
/// échouer : c'est « Afficher les modèles masqués ».
pub fn proposables(
    models: Vec<CloudModel>,
    capacites: &[String],
    avec_masques: bool,
) -> Vec<CloudModel> {
    models
        .into_iter()
        .filter(|m| avec_masques || m.utilisable())
        .filter(|m| match capacite_du_genre(&m.kind) {
            None => true,
            Some(c) => capacites.iter().any(|x| x == c),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// La forme publiée par une passerelle, réduite à ce que l'écran montre.
    #[test]
    fn la_reponse_dun_catalogue_se_lit() {
        let body = serde_json::json!({
            "data": [{
                "id": "anthropic/claude-opus-5",
                "name": "Claude Opus 5",
                "context_length": 1_000_000,
                "architecture": { "modality": "text+image->text" },
                "pricing": { "prompt": "0.000005", "completion": "0.000025" },
                "supported_parameters": ["tools", "max_tokens"]
            }]
        });
        let m = &parse_models(&body)[0];
        assert_eq!(m.id, "anthropic/claude-opus-5");
        assert_eq!(m.context_length, 1_000_000);
        // Publié par jeton, montré par million : 0,000005 → 5 $.
        assert_eq!(m.prompt_price_per_m, Some(5.0));
        assert!(m.supports_tools);
    }

    /// Le marquage d'un catalogue se relit : c'est lui qui est repris quand
    /// la passerelle ne sait pas encore dire ce qu'elle sert (Locaryn/Locaryn#90).
    #[test]
    fn le_marquage_garde_se_relit_et_se_compte() {
        let body = serde_json::json!({ "data": [{ "id": "a" }, { "id": "b" }, { "id": "c" }] });
        let mut models = parse_models(&body);
        let brut = CachedCatalog {
            updated_at: String::new(),
            models: models.clone(),
            format: FORMAT_CATALOGUE,
            ..Default::default()
        };
        assert_eq!(
            brut.nombre_utilisables(),
            None,
            "rien de marqué : on ne sait pas"
        );
        assert!(brut.utilisables().is_empty());

        models[0].available = Some(true);
        models[1].available = Some(false);
        models[2].available = Some(false);
        let marque = CachedCatalog {
            updated_at: String::new(),
            models,
            format: FORMAT_CATALOGUE,
            ..Default::default()
        };
        assert_eq!(marque.nombre_utilisables(), Some(1));
        assert_eq!(
            marque.utilisables(),
            std::collections::HashSet::from(["a".to_string()])
        );
    }

    /// Un modèle sans identifiant n'est pas sélectionnable : le garder
    /// mettrait dans la liste une ligne qu'aucun clic ne peut activer.
    #[test]
    fn un_modele_sans_identifiant_est_ecarte() {
        let body = serde_json::json!({ "data": [{ "name": "sans id" }, { "id": "  " }] });
        assert!(parse_models(&body).is_empty());
    }

    /// Tous les catalogues ne publient pas `data` : certains renvoient un
    /// tableau nu, d'autres `models`. Les trois formes se lisent.
    #[test]
    fn les_trois_formes_de_liste_se_lisent() {
        for body in [
            serde_json::json!([{ "id": "a/b" }]),
            serde_json::json!({ "models": [{ "id": "a/b" }] }),
            serde_json::json!({ "data": [{ "id": "a/b" }] }),
        ] {
            assert_eq!(parse_models(&body).len(), 1, "forme non reconnue : {body}");
        }
    }

    /// Sans `name`, l'identifiant sert de nom : une ligne vide dans la liste
    /// serait pire qu'un identifiant technique.
    #[test]
    fn sans_nom_lidentifiant_fait_office() {
        let body = serde_json::json!({ "data": [{ "id": "meta/llama-4" }] });
        assert_eq!(parse_models(&body)[0].name, "meta/llama-4");
    }

    /// Un catalogue vieilli doit être relu ; un catalogue vide n'est jamais
    /// « frais », sinon une panne du premier jour figerait un écran vide.
    #[test]
    fn la_fraicheur_du_catalogue() {
        let frais = CachedCatalog {
            updated_at: chrono::Utc::now().to_rfc3339(),
            models: vec![CloudModel::default()],
            format: FORMAT_CATALOGUE,
            ..Default::default()
        };
        assert!(frais.is_fresh(12));
        assert!(
            !frais.is_fresh(0),
            "0 heure veut dire « relis à chaque fois »"
        );

        let vieux = CachedCatalog {
            updated_at: (chrono::Utc::now() - chrono::Duration::hours(30)).to_rfc3339(),
            models: vec![CloudModel::default()],
            format: FORMAT_CATALOGUE,
            ..Default::default()
        };
        assert!(!vieux.is_fresh(12));

        let vide = CachedCatalog {
            updated_at: chrono::Utc::now().to_rfc3339(),
            models: Vec::new(),
            format: FORMAT_CATALOGUE,
            ..Default::default()
        };
        assert!(!vide.is_fresh(12));

        let ancien = CachedCatalog {
            updated_at: chrono::Utc::now().to_rfc3339(),
            models: vec![CloudModel::default()],
            format: 0,
            ..Default::default()
        };
        assert!(!ancien.is_fresh(12), "un catalogue sans genres est relu");
    }

    /// Le genre se lit dans les trois formes publiées, et à défaut le modèle
    /// converse.
    #[test]
    fn le_genre_se_lit() {
        let g = |v: serde_json::Value| genre(&v, v["id"].as_str().unwrap_or_default());
        assert_eq!(
            g(serde_json::json!({ "id": "a/flux", "type": "image" })),
            "image"
        );
        assert_eq!(
            g(serde_json::json!({ "id": "a/w", "type": "audio", "subtype": "transcription" })),
            "transcription"
        );
        assert_eq!(
            g(serde_json::json!({ "id": "a/veo", "output_modalities": ["video"] })),
            "video"
        );
        assert_eq!(
            g(
                serde_json::json!({ "id": "a/vl", "input_modalities": ["text", "image"], "output_modalities": ["text"] })
            ),
            "chat"
        );
        assert_eq!(
            g(serde_json::json!({ "id": "a/sd", "architecture": { "modality": "text->image" } })),
            "image"
        );
        assert_eq!(
            g(serde_json::json!({ "id": "openai/gpt-realtime" })),
            "realtime"
        );
        assert_eq!(g(serde_json::json!({ "id": "meta/llama-4" })), "chat");
    }

    /// Un moteur de la machine publie, avec chaque modèle, l'appareil de sa
    /// variante, ses autres noms et, pour celui qui tourne, où il tourne
    /// vraiment. Un catalogue distant ne publie rien de tout ça.
    #[test]
    fn l_appareil_et_l_execution_d_un_moteur_local_sont_lus() {
        let corps = serde_json::json!({"data": [
            {"id": "variante-npu:1", "name": "petit-modele", "device": "Npu", "offload": "full",
             "engine": "Moteur local", "execution_provider": "QNNExecutionProvider",
             "aliases": ["Petit-Modele-Instruct-7B"], "loaded": true, "size_bytes": 2048,
             "runtime": {"engine": "Moteur local", "device": "CPU", "variant": "variante-cpu:1",
                         "execution_provider": "CPUExecutionProvider", "source": "engine"}},
            {"id": "distant/modele"}
        ]});
        let l = parse_models(&corps);
        assert_eq!(l[0].device.as_deref(), Some("npu"));
        assert_eq!(l[0].offload.as_deref(), Some("full"));
        assert_eq!(l[0].aliases, ["Petit-Modele-Instruct-7B"]);
        assert_eq!(l[0].loaded, Some(true));
        assert_eq!(l[0].size_bytes, Some(2048));
        assert_eq!(l[1].size_bytes, None);
        let r = l[0].runtime.as_ref().unwrap();
        // Le moteur dit CPU : c'est ce qui s'affiche, pas l'appareil annoncé.
        assert_eq!(r.device, "cpu");
        assert_eq!(r.variant, "variante-cpu:1");
        assert_eq!(l[1].device, None);
        assert!(l[1].aliases.is_empty());
        assert_eq!(l[1].runtime, None);
        let json = serde_json::to_value(&l[1]).unwrap();
        assert!(json.get("device").is_none() && json.get("aliases").is_none());
    }

    /// Un modèle refusé par le compte n'est jamais proposé ; un modèle
    /// d'image l'est seulement si une extension active sait générer d'image.
    #[test]
    fn seuls_les_modeles_utilisables_et_utiles_sont_proposes() {
        let m = |id: &str, kind: &str, available: Option<bool>| CloudModel {
            id: id.into(),
            kind: kind.into(),
            available,
            ..Default::default()
        };
        let catalogue = vec![
            m("texte", "chat", Some(true)),
            m("refuse", "chat", Some(false)),
            m("image", "image", Some(true)),
            m("inconnu", "", None),
        ];
        let ids = |l: Vec<CloudModel>| l.into_iter().map(|m| m.id).collect::<Vec<_>>();
        assert_eq!(
            ids(proposables(catalogue.clone(), &[], false)),
            ["texte", "inconnu"]
        );
        assert_eq!(
            ids(proposables(catalogue.clone(), &["image-gen".into()], false)),
            ["texte", "image", "inconnu"]
        );
        assert_eq!(
            ids(proposables(catalogue.clone(), &[], true)),
            ["texte", "refuse", "inconnu"],
            "les masqués se montrent sur demande, jamais les genres inutiles"
        );
        assert!(catalogue[0].pour_le_chat());
        assert!(!catalogue[1].pour_le_chat());
        assert!(!catalogue[2].pour_le_chat());
    }

    /// Le catalogue de NIM n'a pas de genre : les modèles qui ne conversent
    /// pas se reconnaissent à leur nom, et ne sont pas proposés.
    #[test]
    fn les_modeles_de_nim_qui_ne_conversent_pas_sont_ecartes() {
        let body = serde_json::json!({ "data": [
            { "id": "meta/llama-3.3-70b-instruct" },
            { "id": "nvidia/nv-embedqa-e5-v5" },
            { "id": "nvidia/llama-3.2-nv-rerankqa-1b-v2" },
            { "id": "nvidia/nemotron-4-340b-reward" },
            { "id": "meta/llama-guard-4-12b" },
            { "id": "nvidia/llama-3.1-nemoguard-8b-content-safety" },
            { "id": "google/deplot" },
            { "id": "microsoft/kosmos-2" },
            { "id": "baai/bge-m3" },
            { "id": "nvidia/nemoretriever-parse" },
            { "id": "deepseek-ai/deepseek-r1" },
        ]});
        let chat: Vec<String> = proposables(parse_models(&body), &[], false)
            .into_iter()
            .map(|m| m.id)
            .collect();
        assert_eq!(
            chat,
            ["meta/llama-3.3-70b-instruct", "deepseek-ai/deepseek-r1"]
        );
    }

    /// Un identifiant publié deux fois n'apparaît qu'une fois.
    #[test]
    fn les_doublons_sont_ecartes() {
        let body = serde_json::json!({ "data": [
            { "id": "a/b", "name": "premier" },
            { "id": "A/B", "name": "second" },
            { "id": "c/d" },
        ]});
        let l = parse_models(&body);
        assert_eq!(l.len(), 2);
        assert_eq!(l[0].name, "premier");
    }

    /// Le nom de fichier du cache vient d'un manifeste : un identifiant tordu
    /// ne doit pas pouvoir écrire hors du dossier de données.
    #[test]
    fn un_identifiant_tordu_ne_sort_pas_du_dossier() {
        let base = Path::new("/donnees");
        let chemin = CachedCatalog::path(base, "../../etc/passwd");
        assert!(chemin.starts_with(base.join("cloud")));
        assert!(!chemin.to_string_lossy().contains(".."));
    }
}
