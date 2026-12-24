//! Les fournisseurs de modèles apportés par une extension, côté application.
//!
//! Toute la mécanique — découverte, clé, catalogue, passerelle locale — vit
//! dans `locaryn-cloud-providers`, parce que le service en a besoin autant que
//! l'application : c'est le même fournisseur qui alimente le dossier de « Mes
//! modèles » et l'API compatible OpenAI du mode serveur. Ce module n'est que
//! la façade Tauri : il ouvre les poignées de l'application au socle partagé,
//! et vérifie les permissions que l'interface ne peut pas vérifier seule.

use crate::Core;
use locaryn_cloud_providers as cloud;
use locaryn_cloud_providers::{CloudModel, CloudProviderInfo, CloudProviderStatus, Host};
use tauri::State;

/// Les poignées de l'application, prêtées au socle partagé.
fn host(core: &Core) -> Host<'_> {
    Host {
        storage: &core.storage,
        data_dir: &core.data_dir,
        http: &core.http,
        keychain: core.keychain.as_ref(),
    }
}

/// La clé du fournisseur actif, quand le fournisseur actif est un catalogue
/// distant. C'est le seul point d'entrée dont la conversation a besoin.
pub fn key_for_active_provider(
    core: &Core,
    provider: &locaryn_shared_types::Provider,
) -> Option<String> {
    cloud::key_for_active_provider(&host(core), provider)
}

/// Un modèle d'un fournisseur pour une tâche ponctuelle (un tri de la mémoire
/// demandé à l'instant), sans en faire le modèle de la conversation : son
/// adresse, le nom du modèle tel que le fournisseur l'attend, sa clé, et le
/// client de son autorité quand c'est un autre PC Locaryn.
pub struct ModeleDistant {
    pub endpoint: String,
    pub modele: String,
    pub cle: Option<String>,
    pub http_autorite: Option<reqwest::Client>,
}

pub async fn modele_distant(
    core: &Core,
    provider: &str,
    model: &str,
) -> Result<ModeleDistant, String> {
    let h = host(core);
    let p = cloud::find(&h, provider).await?;
    let cle = cloud::stored_key(&h, &p.id);
    if cloud::key_required(&p) && cle.is_none() {
        return Err(format!(
            "Aucune clé enregistrée pour {}. Collez la vôtre dans son dossier.",
            p.label()
        ));
    }
    let http_autorite = match p.autorite.as_deref() {
        Some(pem) => Some(cloud::serveurs::client_pour(
            Some(pem),
            Some(std::time::Duration::from_secs(600)),
        )?),
        None => None,
    };
    Ok(ModeleDistant {
        endpoint: p.manifest.api_url.trim_end_matches('/').to_string(),
        modele: cloud::strip_provider_prefix(&p.id, model.trim()),
        cle,
        http_autorite,
    })
}

/// Le modèle distant actif vient d'échouer : s'il est introuvable chez son
/// fournisseur, il sort de la liste jusqu'à sa prochaine sonde.
pub fn signaler_echec_du_modele(
    core: &Core,
    provider: &locaryn_shared_types::Provider,
    raison: &str,
) {
    let Some(id) = locaryn_storage::repos::ProviderRepo::cloud_provider_of(provider) else {
        return;
    };
    let Some(modele) = provider.model.as_deref() else {
        return;
    };
    cloud::sonde::signaler_echec(&host(core), &id, modele, raison);
}

/// Le client HTTP pour converser avec le fournisseur actif quand c'est un
/// autre PC Locaryn (son certificat vient de sa propre autorité).
pub async fn http_for_active_provider(
    core: &Core,
    provider: &locaryn_shared_types::Provider,
) -> Option<reqwest::Client> {
    cloud::http_for_active(&host(core), provider).await
}

// ============================================================================
// Commandes
// ============================================================================

/// Le compte d'un fournisseur local (pont Claude Code, Codex…) : état,
/// connexion, déconnexion.
#[tauri::command]
pub async fn cloud_provider_account(
    core: State<'_, Core>,
    provider: String,
    action: String,
    code: Option<String>,
) -> Result<serde_json::Value, String> {
    cloud::account(&host(&core), &provider, &action, code.as_deref()).await
}

/// Les limites d'un fournisseur précis (dossier ouvert dans la liste des
/// modèles), `null` s'il n'en publie pas.
#[tauri::command]
pub async fn cloud_usage_of(
    core: State<'_, Core>,
    provider_id: String,
) -> Result<Option<serde_json::Value>, String> {
    Ok(cloud::usage_of(&host(&core), &provider_id).await)
}

/// Les autres PC Locaryn ajoutés comme fournisseurs de modèle.
#[tauri::command(async)]
pub fn serveurs_modeles(core: State<'_, Core>) -> Vec<cloud::serveurs::ServeurModeles> {
    cloud::serveurs::lister(&core.data_dir)
        .into_iter()
        // L'autorité ne sert qu'ici : inutile de la promener dans l'interface.
        .map(|s| cloud::serveurs::ServeurModeles {
            autorite: None,
            ..s
        })
        .collect()
}

/// Ajouter un autre PC Locaryn : ses modèles deviennent un catalogue.
#[tauri::command]
pub async fn serveur_modeles_ajouter(
    core: State<'_, Core>,
    adresse: String,
    identifiant: String,
    mot_de_passe: String,
    empreinte: Option<String>,
) -> Result<cloud::serveurs::ServeurModeles, String> {
    let h = host(&core);
    let ce_poste = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "ce PC".into());
    let s = cloud::serveurs::ajouter(
        &h,
        &adresse,
        &identifiant,
        &mot_de_passe,
        &ce_poste,
        empreinte.as_deref(),
    )
    .await?;
    // Le catalogue tout de suite : le sélecteur s'ouvre plein.
    if let Ok(p) = cloud::find(&h, &s.id).await {
        if let Err(e) = cloud::models(&h, &p, true).await {
            tracing::warn!(serveur = %s.id, erreur = %e, "liste des modèles du serveur illisible");
        }
    }
    Ok(cloud::serveurs::ServeurModeles {
        autorite: None,
        ..s
    })
}

/// Retirer un autre PC. S'il servait la conversation, le modèle local
/// reprend la main.
#[tauri::command]
pub async fn serveur_modeles_retirer(core: State<'_, Core>, id: String) -> Result<(), String> {
    let h = host(&core);
    let actif = core.storage.providers.active().await.ok().flatten();
    cloud::serveurs::retirer(&h, &id).await?;
    let servait = actif
        .as_ref()
        .and_then(locaryn_storage::repos::ProviderRepo::cloud_provider_of)
        == Some(id);
    if servait {
        if let Ok(liste) = core.storage.providers.list().await {
            if let Some(local) = liste
                .into_iter()
                .find(|p| p.engine == locaryn_shared_types::ProviderEngine::LlamaCpp)
            {
                let _ = core.storage.providers.set_active(local.id).await;
            }
        }
    }
    Ok(())
}

/// Les catalogues disponibles, avec ce qu'on sait déjà d'eux.
#[tauri::command]
pub async fn cloud_providers(core: State<'_, Core>) -> Result<Vec<CloudProviderInfo>, String> {
    Ok(cloud::list_infos(&host(&core)).await)
}

/// Enregistrer la clé d'un fournisseur dans le trousseau du système.
#[tauri::command]
pub async fn cloud_provider_set_key(
    core: State<'_, Core>,
    provider: String,
    key: String,
) -> Result<(), String> {
    let h = host(&core);
    let p = cloud::find(&h, &provider).await?;
    cloud::set_key(&h, &p.id, &key)
}

/// Oublier la clé. Le catalogue reste consultable s'il est public.
#[tauri::command]
pub async fn cloud_provider_clear_key(
    core: State<'_, Core>,
    provider: String,
) -> Result<(), String> {
    let h = host(&core);
    let p = cloud::find(&h, &provider).await?;
    cloud::clear_key(&h, &p.id)
}

/// La liste des modèles du fournisseur.
///
/// Lue chez lui quand le catalogue gardé a vieilli, ou quand `refresh` le
/// demande. En cas de panne, le catalogue gardé est renvoyé tel quel : une
/// liste d'hier vaut mieux qu'un écran vide.
#[tauri::command]
pub async fn cloud_provider_models(
    core: State<'_, Core>,
    provider: String,
    refresh: Option<bool>,
    include_hidden: Option<bool>,
) -> Result<Vec<CloudModel>, String> {
    let h = host(&core);
    let p = cloud::find(&h, &provider).await?;
    let tous = cloud::catalog::models(&h, &p, refresh.unwrap_or(false)).await?;
    // Ni modèle refusé par le compte ou vu en échec — sauf sur demande —, ni
    // genre qu'aucune extension active ne sait utiliser (image, voix…).
    let capacites = crate::extensions::active_capabilities(&core).await;
    Ok(cloud::catalog::proposables(
        tous,
        &capacites,
        include_hidden.unwrap_or(false),
    ))
}

/// Retirer du disque un modèle d'un moteur de la machine.
///
/// `DELETE {api_url}/v1/models/<id>`, et seulement vers une passerelle locale :
/// un service distant n'a rien à supprimer ici.
#[tauri::command]
pub async fn cloud_provider_delete_model(
    core: State<'_, Core>,
    provider: String,
    model: String,
) -> Result<(), String> {
    let h = host(&core);
    let p = cloud::find(&h, &provider).await?;
    if p.manifest.local.is_none() {
        return Err(format!(
            "{} ne garde aucun modèle sur cette machine.",
            p.label()
        ));
    }
    let base = p.manifest.api_url.trim_end_matches('/');
    let reponse = core
        .http
        .delete(format!("{base}/v1/models/{model}"))
        .timeout(std::time::Duration::from_secs(120))
        .send()
        .await
        .map_err(|e| format!("{} ne répond pas : {e}", p.label()))?;
    if !reponse.status().is_success() {
        let code = reponse.status();
        let corps: serde_json::Value = reponse.json().await.unwrap_or_default();
        let raison = corps["error"]["message"]
            .as_str()
            .map_or_else(|| code.to_string(), str::to_string);
        return Err(format!("Suppression refusée : {raison}"));
    }
    tracing::info!(fournisseur = %p.id, modele = %model, "modèle supprimé de la passerelle locale");
    // La liste gardée ne doit pas continuer à le montrer installé.
    if let Err(e) = cloud::catalog::models(&h, &p, true).await {
        tracing::warn!(erreur = %e, "catalogue non relu après la suppression");
    }
    Ok(())
}

/// La passerelle répond-elle, et est-elle seulement installée ?
///
/// Sondée à la demande, jamais en boucle : un dossier qu'on n'ouvre pas n'a
/// pas à interroger un port toutes les secondes.
#[tauri::command]
pub async fn cloud_provider_status(
    core: State<'_, Core>,
    provider: String,
) -> Result<CloudProviderStatus, String> {
    let h = host(&core);
    let p = cloud::find(&h, &provider).await?;
    Ok(cloud::gateway::status(&h, &p).await)
}

/// Où en est la passerelle, étape par étape, et le geste qui la débloque.
/// `null` pour un service distant.
#[tauri::command]
pub async fn cloud_provider_diagnostic(
    core: State<'_, Core>,
    provider: String,
) -> Result<Option<cloud::diagnostic::Diagnostic>, String> {
    let h = host(&core);
    let p = cloud::find(&h, &provider).await?;
    let mut d = cloud::diagnostic::diagnostic(&h, &p).await;
    if let Some(d) = &mut d {
        // Le rapport se colle dans un message : rien n'y désigne la personne.
        d.rapport = format!(
            "Locaryn {}\n{}",
            env!("CARGO_PKG_VERSION"),
            crate::journaux::masquer(&d.rapport)
        );
    }
    Ok(d)
}

/// Reposer le programme de la passerelle, sans toucher à ses données, puis la
/// redémarrer.
#[tauri::command]
pub async fn cloud_provider_repair(
    core: State<'_, Core>,
    provider: String,
) -> Result<CloudProviderStatus, String> {
    let h = host(&core);
    let p = cloud::find(&h, &provider).await?;
    exiger_shell(&core, &p).await?;
    cloud::gateway::uninstall(&h, &p).await?;
    cloud::gateway::start(&h, &p).await
}

/// Installer la passerelle avec la commande déclarée par le manifeste.
#[tauri::command]
pub async fn cloud_provider_install(
    core: State<'_, Core>,
    provider: String,
) -> Result<String, String> {
    let h = host(&core);
    let p = cloud::find(&h, &provider).await?;
    exiger_shell(&core, &p).await?;
    cloud::gateway::install(&h, &p).await
}

/// Démarrer la passerelle — en l'installant d'abord si elle manque.
#[tauri::command]
pub async fn cloud_provider_start(
    core: State<'_, Core>,
    provider: String,
) -> Result<CloudProviderStatus, String> {
    let h = host(&core);
    let p = cloud::find(&h, &provider).await?;
    exiger_shell(&core, &p).await?;
    cloud::gateway::start(&h, &p).await
}

/// Démarrer, au lancement de l'application, chaque passerelle locale déjà
/// installée d'une extension active et autorisée.
///
/// Sans cela, un modèle servi par la passerelle restait injoignable tant que
/// l'on n'avait pas ouvert son dossier pour cliquer « Démarrer ». Jamais
/// d'installation ici : poser des centaines de mégaoctets reste un geste de
/// la personne. Connecté à un serveur, c'est lui qui parle aux modèles :
/// rien à démarrer sur ce poste.
pub async fn demarrer_passerelles(core: &Core) {
    if core.remote_client().is_some() {
        return;
    }
    let h = host(core);
    let mut candidates = Vec::new();
    for p in cloud::declared(&h).await {
        if p.manifest.local.is_none() || exiger_shell(core, &p).await.is_err() {
            continue;
        }
        let etat = cloud::gateway::status(&h, &p).await;
        if etat.installed && !etat.running {
            candidates.push(p);
        }
    }
    let demarrages = candidates.iter().map(|p| async {
        match cloud::gateway::start(&h, p).await {
            Ok(s) if s.running => {
                tracing::info!(fournisseur = %p.id, "passerelle démarrée au lancement")
            }
            Ok(s) => tracing::warn!(fournisseur = %p.id, detail = %s.detail, "passerelle lancée sans réponse"),
            Err(e) => tracing::warn!(fournisseur = %p.id, erreur = %e, "passerelle non démarrée au lancement"),
        }
    });
    futures::future::join_all(demarrages).await;
}

/// Le fournisseur d'extension qui sert le modèle actif, s'il y en a un.
pub async fn fournisseur_actif(
    core: &Core,
    provider: &locaryn_shared_types::Provider,
) -> Option<cloud::DeclaredProvider> {
    let id = locaryn_storage::repos::ProviderRepo::cloud_provider_of(provider)?;
    cloud::find(&host(core), &id).await.ok()
}

/// La fenêtre de contexte du modèle distant actif, d'après le catalogue gardé
/// de son fournisseur. `None` pour un modèle local, ou si le catalogue ne la
/// publie pas.
///
/// Un service distant ne dit sa fenêtre qu'ici : sans elle, la conversation
/// était mesurée contre le réglage du moteur local — celui d'un autre modèle.
pub async fn fenetre_du_modele_actif(
    core: &Core,
    provider: &locaryn_shared_types::Provider,
) -> Option<usize> {
    let f = fournisseur_actif(core, provider).await?;
    let modele = provider.model.as_deref()?;
    let liste = cloud::models(&host(core), &f, false).await.ok()?;
    liste
        .iter()
        .find(|m| m.id == modele)
        .map(|m| m.context_length as usize)
        .filter(|n| *n > 0)
}

/// La passerelle locale de ce fournisseur ne répond pas encore : faut-il
/// l'attendre avant d'envoyer le message ?
///
/// Juste après le lancement de l'application, elle met jusqu'à plusieurs
/// minutes à servir sa première requête. Le message partait quand même, la
/// connexion était refusée, et la conversation affichait une panne de modèle
/// local — avec le conseil d'installer un moteur qui n'a rien à voir.
pub async fn passerelle_muette(core: &Core, p: &cloud::DeclaredProvider) -> bool {
    p.manifest.local.is_some() && !cloud::gateway::status(&host(core), p).await.running
}

/// Attendre la passerelle locale : rejoint le démarrage en cours, ou la lance
/// si elle est installée. L'erreur dit ce qui l'empêche de répondre.
pub async fn attendre_passerelle(core: &Core, p: &cloud::DeclaredProvider) -> Result<(), String> {
    exiger_shell(core, p).await?;
    let h = host(core);
    let etat = cloud::gateway::status(&h, p).await;
    if etat.running {
        return Ok(());
    }
    // Jamais d'installation au détour d'un message : c'est un geste de la
    // personne, dans le dossier du fournisseur.
    if !etat.installed {
        return Err(etat.detail);
    }
    let etat = cloud::gateway::start(&h, p).await?;
    if etat.running {
        Ok(())
    } else {
        Err(etat.detail)
    }
}

/// Arrêter, à la fermeture de l'application, les passerelles locales des
/// extensions actives.
pub async fn arreter_passerelles(core: &Core) {
    let h = host(core);
    let locales: Vec<_> = cloud::declared(&h)
        .await
        .into_iter()
        .filter(|p| p.manifest.local.is_some())
        .collect();
    let arrets = locales.iter().map(|p| {
        let h = &h;
        async move {
            if let Err(e) = cloud::gateway::stop(h, p).await {
                tracing::warn!(fournisseur = %p.id, erreur = %e, "passerelle non arrêtée à la fermeture");
            }
        }
    });
    futures::future::join_all(arrets).await;
}

/// Arrêter la passerelle avec la commande déclarée par le manifeste.
#[tauri::command]
pub async fn cloud_provider_stop(
    core: State<'_, Core>,
    provider: String,
) -> Result<CloudProviderStatus, String> {
    let h = host(&core);
    let p = cloud::find(&h, &provider).await?;
    exiger_shell(&core, &p).await?;
    cloud::gateway::stop(&h, &p).await
}

/// Le mot de passe du tableau de bord que Locaryn a généré pour la passerelle.
///
/// Rendu à l'écran de l'application seulement : la façade des panneaux
/// d'extension ne l'expose pas. C'est le mot de passe de l'utilisateur, et le
/// tableau de bord qu'il ouvre détient ses clés de fournisseurs.
#[tauri::command]
pub async fn cloud_provider_dashboard_password(
    core: State<'_, Core>,
    provider: String,
) -> Result<Option<String>, String> {
    let h = host(&core);
    let p = cloud::find(&h, &provider).await?;
    Ok(cloud::gateway::dashboard_password(&h, &p))
}

/// Retirer la passerelle qu'une extension avait installée.
///
/// Lu depuis le manifeste sur disque et non depuis la liste des fournisseurs
/// actifs : une extension désactivée n'y figure plus, et sa passerelle
/// resterait alors sur le disque après la désinstallation.
pub async fn retirer_passerelle(core: &Core, record: &locaryn_storage::repos::ExtensionRecord) {
    let Some(p) = passerelle_de(record) else {
        return;
    };
    match cloud::gateway::uninstall(&host(core), &p).await {
        Ok(()) => tracing::info!(fournisseur = %p.id, "passerelle retirée avec son extension"),
        Err(e) => tracing::warn!(fournisseur = %p.id, erreur = %e, "passerelle non retirée"),
    }
}

/// Arrêter la passerelle locale d'une extension qu'on désactive : elle ne
/// sert plus personne et continuait de tourner en arrière-plan.
pub async fn arreter_passerelle(core: &Core, record: &locaryn_storage::repos::ExtensionRecord) {
    let Some(p) = passerelle_de(record) else {
        return;
    };
    match cloud::gateway::stop(&host(core), &p).await {
        Ok(_) => tracing::info!(fournisseur = %p.id, "passerelle arrêtée avec son extension"),
        Err(e) => tracing::warn!(fournisseur = %p.id, erreur = %e, "passerelle non arrêtée"),
    }
}

/// La passerelle locale qu'une extension déclare, s'il y en a une.
fn passerelle_de(
    record: &locaryn_storage::repos::ExtensionRecord,
) -> Option<cloud::DeclaredProvider> {
    let root = cloud::plugin_root(&record.manifest_path)?;
    let manifest = locaryn_extensions::manifest::load(&root).ok()?;
    let cloud_m = manifest.cloud_provider.filter(|c| c.local.is_some())?;
    Some(cloud::DeclaredProvider {
        id: cloud_m.effective_id(&record.name),
        manifest: cloud_m,
        extension_id: record.id,
        extension_name: record.name.clone(),
        plugin_root: root,
        autorite: None,
    })
}

/// Installer ou démarrer un programme au nom de l'utilisateur n'est pas
/// anodin : l'extension doit en avoir reçu la permission.
async fn exiger_shell(core: &Core, p: &cloud::DeclaredProvider) -> Result<(), String> {
    let row = core
        .storage
        .extensions
        .get(p.extension_id)
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "extension introuvable".to_string())?;
    if row
        .granted
        .contains(&locaryn_shared_types::Permission::Shell)
    {
        return Ok(());
    }
    Err(format!(
        "L'extension {} n'a pas la permission « shell » : accordez-la dans Réglages → \
         Extensions pour qu'elle puisse installer et démarrer sa passerelle.",
        p.extension_name
    ))
}

/// Ouvrir le tableau de bord de la passerelle dans le navigateur du système.
///
/// L'URL vient du manifeste, jamais de l'interface : une commande qui
/// accepterait une adresse quelconque ferait de l'application un ouvreur de
/// liens pour n'importe quel panneau d'extension.
#[tauri::command]
pub async fn cloud_provider_open_dashboard(
    core: State<'_, Core>,
    provider: String,
) -> Result<String, String> {
    let h = host(&core);
    let p = cloud::find(&h, &provider).await?;
    let url = p
        .manifest
        .local
        .as_ref()
        .and_then(|l| l.dashboard_url.clone())
        .or_else(|| p.manifest.keys_url.clone())
        .ok_or_else(|| format!("{} ne déclare pas de tableau de bord à ouvrir.", p.label()))?;
    // Une URL de manifeste reste une entrée : on refuse tout ce qui n'est pas
    // du web, plutôt que de passer « file:// » ou pire à l'ouvreur du système.
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err(format!("Adresse de tableau de bord inattendue : {url}"));
    }

    let mut command = if cfg!(target_os = "windows") {
        // Pas `cmd /C start` : cmd lit `&`, `|` et `^` dans l'URL comme des
        // opérateurs, et `https://x/?a=1&calc.exe` lançait un programme.
        // L'ouvreur d'URL de Windows reçoit l'adresse telle quelle.
        let mut c = std::process::Command::new("rundll32");
        c.args(["url.dll,FileProtocolHandler", &url]);
        c
    } else if cfg!(target_os = "macos") {
        let mut c = std::process::Command::new("open");
        c.arg(&url);
        c
    } else {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(&url);
        c
    };
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt as _;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
        .spawn()
        .map_err(|e| format!("Le navigateur n'a pas pu être ouvert : {e}"))?;
    Ok(url)
}

/// Choisir un modèle du catalogue : il devient le modèle actif.
#[tauri::command]
pub async fn cloud_provider_select(
    core: State<'_, Core>,
    provider: String,
    model: String,
) -> Result<(), String> {
    cloud::select(&host(&core), &provider, &model).await?;
    // Le moteur local n'a plus rien à servir : le laisser tourner garderait
    // plusieurs gigaoctets en mémoire pour un modèle que personne n'appelle.
    core.supervisor
        .set_pinned(&locaryn_shared_types::ProviderEngine::LlamaCpp, false)
        .await;
    Ok(())
}
