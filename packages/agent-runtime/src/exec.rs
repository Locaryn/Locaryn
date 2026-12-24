//! Exécution d'un appel d'outil avec gating d'approbation, partagée par
//! toutes les boucles d'outils — locale (OpenAI/llama) et ponts de noyaux
//! alternatifs (`core-bridge`).
//!
//! Une seule implémentation du chemin critique : la décision d'approbation,
//! le refus, le dispatch (outil intégré ou MCP) et les événements émis sont
//! identiques où que l'appel vienne. Dupliquer ce code entre boucles
//! reviendrait à maintenir deux politiques de sécurité en parallèle.

use crate::approval::{ApprovalHandle, ApprovalRequest};
use crate::commande::{Appel, Direct};
use crate::host_tools::HostToolsHandle;
use crate::question::QuestionHandle;
use crate::tools::{approval_decision, dispatch_tool, ApprovalInput, Risk, ToolContext, ToolSpec};
use locaryn_events::StreamEvent;
use locaryn_mcp::McpState;

/// Ce qui gouverne le dispatch d'un appel d'outil, identique quelle que soit
/// la boucle appelante — regroupé pour que `execute_tool_call` reste sous
/// le seuil d'arguments de clippy sans perdre en clarté.
#[derive(Clone, Copy)]
pub struct ToolDispatchContext<'a> {
    pub tools: &'a [ToolSpec],
    pub ctx: &'a ToolContext,
    pub mcp: Option<&'a McpState>,
    pub approval: Option<&'a ApprovalHandle>,
    /// Le moyen de poser une question à l'utilisateur. `None` dans un hôte
    /// sans interface : `ask_user` répond alors qu'il n'a personne à qui
    /// demander, au lieu de laisser croire que la question a été posée.
    pub question: Option<&'a QuestionHandle>,
    /// Les outils de l'application elle-même (connecteurs, morphs, skills).
    pub host: Option<&'a HostToolsHandle>,
    /// Où relire la permission pendant qu'une demande attend une réponse.
    pub trust: Option<&'a crate::trust_source::TrustSourceHandle>,
    /// L'arbitre de la carte pour les outils qui chargent leur propre modèle.
    pub gpu: Option<&'a crate::gpu::GpuArbiterHandle>,
}

/// Exécute un appel d'outil du modèle, avec le gating d'approbation, et
/// émet les événements `ToolCall` / `ToolApproval` / `ToolResult` /
/// `Artifact` dans l'ordre attendu par l'UI.
///
/// Retourne le texte à renvoyer au modèle (résultat d'outil, ou motif de
/// refus) — ou `None` si le client a disparu (émission impossible) : dans
/// ce cas l'appelant doit interrompre sa boucle, personne n'écoute plus.
pub async fn execute_tool_call(
    tx: &tokio::sync::mpsc::Sender<StreamEvent>,
    call_id: &str,
    tool: &str,
    args: serde_json::Value,
    dispatch: &ToolDispatchContext<'_>,
) -> Option<String> {
    let ToolDispatchContext {
        tools,
        ctx,
        mcp,
        approval,
        question,
        host,
        trust: dispatch_trust,
        gpu,
    } = *dispatch;

    // L'événement ToolCall part d'abord : c'est lui qui fait apparaître la
    // carte d'outil. Sans lui, l'utilisateur verrait le résultat sans savoir
    // ce qui a été appelé.
    if tx
        .send(StreamEvent::ToolCall {
            call_id: call_id.to_string(),
            tool: tool.to_string(),
            args: args.clone(),
        })
        .await
        .is_err()
    {
        return None;
    }

    // Demander n'est pas agir : `ask_user` ne modifie rien, ne lance rien, et
    // ne passe donc pas par la porte d'approbation — on ne demande pas la
    // permission de demander. Il est intercepté ici parce que la porte des
    // questions vit dans cette boucle, et nulle part plus bas.
    // Retenir une fiche passe par la meme porte : la personne est interrogee,
    // et c'est sa reponse qui ecrit. Le modele ne choisit pas qui la verra.
    if tool == "remember_project_context" {
        let sortie = match crate::question::lire_proposition(
            &args,
            Some(ctx.project_id.to_string()),
            Some(ctx.session_id.to_string()),
        ) {
            Ok(p) => match question {
                Some(g) => g.0.propose_context(p).await.pour_le_modele(),
                None => crate::question::QuestionOutcome::no_one_to_ask().pour_le_modele(),
            },
            Err(motif) => format!("ERROR: {motif}"),
        };
        if tx
            .send(StreamEvent::ToolResult {
                call_id: call_id.to_string(),
                ok: !sortie.starts_with("ERROR:"),
                output: sortie.clone(),
            })
            .await
            .is_err()
        {
            return None;
        }
        return Some(sortie);
    }

    // Un secret se demande comme une question, dans un champ masqué : la
    // réponse va au trousseau du système, le modèle n'en apprend que le nom.
    if tool == crate::coffre::OUTIL {
        let sortie = match crate::coffre::lire_demande(&args) {
            Ok(d) if crate::coffre::existe(&d.nom) && !d.remplacer => crate::coffre::pret(&d.nom),
            Ok(d) => {
                let req = crate::question::QuestionRequest {
                    id: uuid::Uuid::new_v4().to_string(),
                    project_id: Some(ctx.project_id.to_string()),
                    session_id: Some(ctx.session_id.to_string()),
                    urgency: crate::question::Urgency::Question,
                    title: d.libelle.clone(),
                    detail: Some(match &d.raison {
                        Some(r) => format!(
                            "{r} — rangé dans le trousseau du système ; le modèle ne le verra pas."
                        ),
                        None => {
                            "Rangé dans le trousseau du système ; le modèle ne le verra pas.".into()
                        }
                    }),
                    choices: Vec::new(),
                    free_text: Some("Mot de passe".into()),
                    secret: true,
                };
                match crate::question::ask(question, req).await {
                    crate::question::QuestionOutcome::Answered { text: Some(v), .. } if !v.is_empty() => {
                        match crate::coffre::definir(&d.nom, &v, &d.libelle) {
                            Ok(()) => crate::coffre::pret(&d.nom),
                            Err(e) => format!("ERROR: secret non enregistré : {e}"),
                        }
                    }
                    crate::question::QuestionOutcome::Unanswered { reason } => {
                        format!("Pas de secret donné : {reason}")
                    }
                    _ => "L'utilisateur n'a pas donné le secret. Continuez sans, ou dites-lui ce qui en a besoin.".into(),
                }
            }
            Err(motif) => format!("ERROR: {motif}"),
        };
        if tx
            .send(StreamEvent::ToolResult {
                call_id: call_id.to_string(),
                ok: !sortie.starts_with("ERROR:"),
                output: sortie.clone(),
            })
            .await
            .is_err()
        {
            return None;
        }
        return Some(sortie);
    }

    if tool == "ask_user" {
        let sortie = match crate::question::lire_appel(
            &args,
            Some(ctx.project_id.to_string()),
            Some(ctx.session_id.to_string()),
        ) {
            Ok(req) => crate::question::ask(question, req).await.pour_le_modele(),
            Err(motif) => format!("ERROR: {motif}"),
        };
        // Une question posée puis restée sans réponse n'est pas un échec de
        // l'outil : le modèle doit lire ce qui s'est passé, pas un rouge qui
        // l'enverrait réessayer.
        if tx
            .send(StreamEvent::ToolResult {
                call_id: call_id.to_string(),
                ok: !sortie.starts_with("ERROR:"),
                output: sortie.clone(),
            })
            .await
            .is_err()
        {
            return None;
        }
        return Some(sortie);
    }

    let tool_spec = tools.iter().find(|t| t.name == tool);

    let decision = match tool_spec {
        Some(spec) => approval_decision(&ApprovalInput {
            spec,
            args: &args,
            ctx,
            agent_reason: None,
        }),
        None => crate::tools::ApprovalDecision {
            call_id: call_id.to_string(),
            tool: tool.to_string(),
            effective_risk: Risk::High,
            declared_risk: Risk::High,
            escalated_to_critical: false,
            needs_user_consent: true,
            reason: "Unknown tool — not in the built-in tool set.".into(),
            diff: None,
            min_scope: locaryn_shared_types::RiskScope::Once,
            hard_blocked: true,
            debug_trace: "tool not found in the declared tool set".into(),
        },
    };

    // Un outil interdit ne se négocie pas : on ne pose pas la question,
    // sinon un « Autoriser » laisserait croire qu'il suffit d'insister.
    let verdict = if decision.hard_blocked {
        Some(format!("Tool '{}' was blocked. {}.", tool, decision.reason))
    } else if decision.needs_user_consent {
        let hors_projet = crate::tools::hors_du_projet(tool, &args, &ctx.project_path);
        let request = ApprovalRequest {
            call_id: call_id.to_string(),
            tool: tool.to_string(),
            args: args.clone(),
            risk: decision.effective_risk,
            reason: decision.reason.clone(),
            diff: decision.diff.clone(),
            is_remote: ctx.remote_target.is_some(),
            project_id: ctx.project_id,
            a_chaque_fois: hors_projet.is_some(),
        };
        // Un « toujours » accordé à `run_command` ne couvre pas une commande
        // qui écrit hors du projet : elle est redemandée à chaque fois.
        let already = match approval {
            Some(handle) => handle.0.already_allowed(&request).await,
            None => false,
        };

        let outcome = if already {
            // Accordé plus tôt : on n'annonce pas une question à laquelle la
            // porte répond seule.
            crate::approval::ApprovalOutcome::Allow
        } else {
            // L'événement part d'abord : c'est lui qui fait apparaître la
            // fenêtre. L'attente vient ensuite, sinon on demanderait à
            // quelqu'un qui n'a encore rien vu.
            let _ = tx
                .send(StreamEvent::ToolApproval {
                    call_id: call_id.to_string(),
                    tool: tool.to_string(),
                    args: args.clone(),
                    risk: decision.effective_risk,
                    reason: decision.reason.clone(),
                    diff: decision.diff.clone(),
                    is_remote: ctx.remote_target.is_some(),
                    installation: tool_spec
                        .is_some_and(|spec| crate::tools::est_une_installation(spec, &args)),
                    hors_projet: hors_projet.clone(),
                })
                .await;
            match (dispatch_trust, tool_spec) {
                (Some(source), Some(spec)) => {
                    attendre_ou_suivre_la_permission(
                        approval, request, source, spec, &args, ctx, call_id,
                    )
                    .await
                }
                _ => crate::approval::ask(approval, request).await,
            }
        };

        match outcome {
            crate::approval::ApprovalOutcome::Allow => None,
            crate::approval::ApprovalOutcome::Deny { reason } => Some(match &hors_projet {
                // Dire au modèle pourquoi, sinon il retente la même commande.
                Some(chemin) => format!(
                    "Tool '{tool}' was denied: the command writes outside the project ({chemin}). \
                     Work inside the project root with relative paths. {reason}."
                ),
                None => format!("Tool '{tool}' was denied by the user. {reason}."),
            }),
        }
    } else {
        None
    };

    let result_content = if let Some(denial) = verdict {
        if tx
            .send(StreamEvent::ToolResult {
                call_id: call_id.to_string(),
                ok: false,
                output: denial.clone(),
            })
            .await
            .is_err()
        {
            return None;
        }
        denial
    } else {
        // Un nom court appartient à une extension dès lors que le socle ne
        // le sert pas lui-même : c'est sous ce nom-là que le modèle appelle.
        let mut par_mcp = false;
        // Un outil qui charge son propre modèle passe d'abord par l'arbitre :
        // l'appel est vérifié en entier tant que le modèle de conversation est
        // là pour se corriger, puis la carte est libérée s'il le faut.
        let mut args = args;
        if let Some(arbitre) = gpu.filter(|_| mcp.is_some()) {
            if arbitre.0.claims(tool).await.is_some() {
                let annonce = crate::gpu::Annonce::pour_l_outil(tx, call_id);
                match arbitre
                    .0
                    .prepare(tool, &args, &ctx.project_path, &annonce)
                    .await
                {
                    Ok(prete) => {
                        if let Some(m) = prete.media {
                            if tx
                                .send(StreamEvent::MediaPending {
                                    call_id: call_id.to_string(),
                                    kind: m.kind,
                                    count: m.count,
                                    width: m.width,
                                    height: m.height,
                                })
                                .await
                                .is_err()
                            {
                                return None;
                            }
                        }
                        args = prete.args;
                    }
                    Err(motif) => {
                        let sortie = format!(
                            "ERROR: appel non envoyé, rien n'a été chargé : {motif}. Corrigez l'appel et relancez-le."
                        );
                        if tx
                            .send(StreamEvent::ToolResult {
                                call_id: call_id.to_string(),
                                ok: false,
                                output: sortie.clone(),
                            })
                            .await
                            .is_err()
                        {
                            return None;
                        }
                        return Some(sortie);
                    }
                }
            }
        }
        // `{{secret:nom}}` : la valeur n'est mise qu'ici, après l'accord et
        // juste avant l'envoi à l'extension — la carte d'outil et l'historique
        // gardent la référence. Une ligne de commande n'en reçoit pas : elle
        // reste lisible dans la liste des processus et dans l'historique du
        // shell. Ce que l'on tape dans une commande ouverte, si.
        if crate::coffre::reference_dans(&args) {
            let vers_extension = !crate::tools::is_native_tool(tool)
                || tool.starts_with(crate::mcp_tools::MCP_PREFIX);
            let refus = if vers_extension || crate::commande::secret_permis(tool, &args) {
                match crate::coffre::substituer(&args) {
                    Ok(pleins) => {
                        args = pleins;
                        None
                    }
                    Err(e) => Some(e),
                }
            } else {
                Some(format!(
                    "les références {{{{secret:…}}}} ne vont pas dans « {tool} ». Une commande qui demande \
                     un mot de passe attend : la référence se tape alors dans `text` de {}",
                    crate::commande::SUIVRE
                ))
            };
            if let Some(motif) = refus {
                let sortie = format!("ERROR: appel non envoyé : {motif}.");
                if tx
                    .send(StreamEvent::ToolResult {
                        call_id: call_id.to_string(),
                        ok: false,
                        output: sortie.clone(),
                    })
                    .await
                    .is_err()
                {
                    return None;
                }
                return Some(sortie);
            }
        }
        let result = if let Some(h) = host.filter(|h| h.serves(tool)) {
            h.0.call(tool, &args).await
        } else if tool.starts_with(crate::mcp_tools::MCP_PREFIX)
            || !crate::tools::is_native_tool(tool)
        {
            match mcp {
                Some(mcp) => {
                    par_mcp = true;
                    // Ce que l'outil écrit en tournant part tout de suite à
                    // l'écran (secrets masqués) ; une file pleine perd un
                    // morceau plutôt que de ralentir l'outil.
                    crate::commande::relayer(
                        Direct::pour_l_outil(tx, call_id),
                        crate::mcp_tools::dispatch_mcp_tool(mcp, tool, &args),
                    )
                    .await
                }
                None => crate::tools::ToolResult {
                    ok: false,
                    output: format!(
                        "outil « {tool} » inconnu : aucune extension active ne l'expose."
                    ),
                    artifact: None,
                },
            }
        } else if crate::commande::sert(tool) {
            let appel = Appel {
                ctx,
                direct: Direct::pour_l_outil(tx, call_id),
                question,
            };
            crate::commande::executer(tool, &args, &appel).await
        } else {
            dispatch_tool(tool, &args, ctx).await
        };
        // Un outil qui produit un fichier le fait savoir ici. Sans cet
        // événement, une image générée restait un chemin dans une phrase :
        // le fichier existait sur le serveur, et aucun client ne pouvait le
        // montrer.
        let mut fichiers = if par_mcp && result.ok {
            crate::mcp_tools::artifacts_in_output(&result.output)
        } else {
            Vec::new()
        };
        if fichiers.is_empty() {
            fichiers.extend(result.artifact.clone());
        }
        for art in &fichiers {
            if tx
                .send(StreamEvent::Artifact {
                    artifact_id: uuid::Uuid::new_v4().to_string(),
                    kind: art.kind,
                    path: art.path.clone(),
                })
                .await
                .is_err()
            {
                return None;
            }
        }
        // Un secret répété par l'outil (une erreur qui cite la commande, un
        // fichier relu) n'atteint ni l'écran ni le modèle.
        let mut result = result;
        result.output = crate::coffre::masquer(&result.output);
        if tx
            .send(StreamEvent::ToolResult {
                call_id: call_id.to_string(),
                ok: result.ok,
                output: result.output.clone(),
            })
            .await
            .is_err()
        {
            return None;
        }
        if result.ok {
            result.output
        } else {
            format!("ERROR: {}", result.output)
        }
    };

    Some(result_content)
}

/// Attendre la réponse de l'utilisateur en suivant la permission de la
/// conversation. Si elle change pendant l'attente au point que l'appel n'a
/// plus besoin d'accord (ou devient interdit), la demande se clôt d'elle-même :
/// passer en « Autonome » ne laisse plus une question à l'écran, ni le modèle
/// arrêté devant.
async fn attendre_ou_suivre_la_permission(
    approval: Option<&ApprovalHandle>,
    request: ApprovalRequest,
    source: &crate::trust_source::TrustSourceHandle,
    spec: &ToolSpec,
    args: &serde_json::Value,
    ctx: &ToolContext,
    call_id: &str,
) -> crate::approval::ApprovalOutcome {
    use crate::approval::ApprovalOutcome;
    let attente = crate::approval::ask(approval, request);
    tokio::pin!(attente);
    let mut battement = tokio::time::interval(std::time::Duration::from_secs(1));
    battement.tick().await;
    let mut connue = ctx.trust;
    loop {
        tokio::select! {
            issue = &mut attente => return issue,
            _ = battement.tick() => {
                let maintenant = source.refresh(connue).await;
                if maintenant == connue {
                    continue;
                }
                connue = maintenant;
                let mut nouveau = ctx.clone();
                nouveau.trust = maintenant;
                let decision = approval_decision(&ApprovalInput {
                    spec,
                    args,
                    ctx: &nouveau,
                    agent_reason: None,
                });
                let issue = if decision.hard_blocked {
                    ApprovalOutcome::Deny {
                        reason: format!("la permission de la conversation l'interdit désormais ({})", decision.reason),
                    }
                } else if !decision.needs_user_consent {
                    ApprovalOutcome::Allow
                } else {
                    continue;
                };
                tracing::info!(tool = %spec.name, trust = ?maintenant, "demande close par un changement de permission");
                if let Some(h) = approval {
                    h.0.resolve(call_id, matches!(issue, ApprovalOutcome::Allow)).await;
                }
                return issue;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::approval::{ApprovalGate, ApprovalOutcome};
    use crate::trust_source::{TrustSource, TrustSourceHandle};
    use locaryn_shared_types::TrustLevel;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};

    /// Une porte où personne ne répond, qui note qu'on l'a close.
    struct PorteMuette(AtomicBool);

    #[async_trait::async_trait]
    impl ApprovalGate for PorteMuette {
        async fn request(&self, _req: ApprovalRequest) -> ApprovalOutcome {
            std::future::pending().await
        }
        async fn resolve(&self, _call_id: &str, allow: bool) -> bool {
            self.0.store(allow, Ordering::SeqCst);
            true
        }
    }

    struct Reglage(Mutex<TrustLevel>);

    #[async_trait::async_trait]
    impl TrustSource for Reglage {
        async fn current(&self) -> Option<TrustLevel> {
            Some(*self.0.lock().unwrap())
        }
    }

    #[tokio::test]
    async fn relever_la_permission_pendant_l_attente_laisse_passer_l_appel() {
        let porte = Arc::new(PorteMuette(AtomicBool::new(false)));
        let approval = ApprovalHandle(porte.clone());
        let reglage = Arc::new(Reglage(Mutex::new(TrustLevel::Untrusted)));
        let source = TrustSourceHandle(reglage.clone());
        let spec = ToolSpec {
            name: "write_file".into(),
            description: "écrit".into(),
            input_schema: serde_json::json!({}),
            risk: crate::tools::Risk::Medium,
            required_permissions: Vec::new(),
        };
        let ctx = ToolContext {
            trust: TrustLevel::Untrusted,
            ..Default::default()
        };
        let request = ApprovalRequest {
            call_id: "c1".into(),
            tool: "write_file".into(),
            args: serde_json::json!({}),
            risk: crate::tools::Risk::Medium,
            reason: "test".into(),
            diff: None,
            is_remote: false,
            project_id: uuid::Uuid::nil(),
            a_chaque_fois: false,
        };
        let changer = {
            let reglage = reglage.clone();
            tokio::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_millis(1200)).await;
                *reglage.0.lock().unwrap() = TrustLevel::Unrestricted;
            })
        };
        let issue = tokio::time::timeout(
            std::time::Duration::from_secs(10),
            attendre_ou_suivre_la_permission(
                Some(&approval),
                request,
                &source,
                &spec,
                &serde_json::json!({}),
                &ctx,
                "c1",
            ),
        )
        .await
        .expect("la demande aurait dû se clore seule");
        changer.await.unwrap();
        assert_eq!(issue, ApprovalOutcome::Allow);
        assert!(
            porte.0.load(Ordering::SeqCst),
            "la demande à l'écran est close"
        );
    }
}
