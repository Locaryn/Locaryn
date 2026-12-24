//! De vraies commandes, dans un vrai terminal.

use super::*;
use locaryn_events::StreamEvent;
use tokio::sync::mpsc;

fn contexte() -> ToolContext {
    ToolContext {
        project_path: std::env::temp_dir(),
        session_id: uuid::Uuid::new_v4(),
        ..Default::default()
    }
}

async fn appeler(ctx: &ToolContext, outil: &str, args: serde_json::Value) -> ToolResult {
    let appel = Appel {
        ctx,
        direct: Direct::muet(),
        question: None,
    };
    executer(outil, &args, &appel).await
}

/// Le nom de session annoncé par un résultat.
fn nom(sortie: &str) -> String {
    let suite = sortie.split("session ").nth(1).expect(sortie);
    suite
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric())
        .collect()
}

/// Trois questions, posées par l'interpréteur du système.
fn questionnaire() -> &'static str {
    if cfg!(windows) {
        "set /p a=Nom : & set /p b=Ville : & set /p c=Continuer [O/n] & call echo %^a% habite %^b%"
    } else {
        "printf 'Nom : '; read a; printf 'Ville : '; read b; printf 'Continuer [O/n] '; read c; echo \"$a habite $b\""
    }
}

#[tokio::test]
async fn une_commande_simple_rend_son_code_et_sa_sortie() {
    let ctx = contexte();
    let lu = appeler(
        &ctx,
        LANCER,
        serde_json::json!({ "command": "echo bonjour é" }),
    )
    .await;
    assert_eq!((lu.ok, lu.output.as_str()), (true, "[exit 0]\nbonjour é"));
    let rate = appeler(&ctx, LANCER, serde_json::json!({ "command": "exit 3" })).await;
    assert!(
        !rate.ok && rate.output.starts_with("[exit 3]"),
        "{}",
        rate.output
    );
}

#[tokio::test]
async fn trois_questions_recoivent_trois_reponses() {
    let ctx = contexte();
    let mut lu = appeler(
        &ctx,
        LANCER,
        serde_json::json!({ "command": questionnaire() }),
    )
    .await;
    for (question, reponse) in [("Nom :", "Ana"), ("Ville :", "Lyon"), ("Continuer", "o")] {
        assert!(lu.output.starts_with("[waiting for input"), "{}", lu.output);
        assert!(lu.output.contains(question), "{question} : {}", lu.output);
        let session = nom(&lu.output);
        let args = serde_json::json!({ "session": session, "text": reponse });
        lu = appeler(&ctx, SUIVRE, args).await;
    }
    assert!(lu.output.starts_with("[exit 0]"), "{}", lu.output);
    assert!(lu.output.contains("Ana habite Lyon"), "{}", lu.output);
}

/// Une touche avalée sans écho, puis deux secondes de silence : la question
/// encore à l'écran n'est plus posée.
#[tokio::test]
async fn une_reponse_sans_effet_visible_n_est_pas_redemandee() {
    let ctx = contexte();
    let muet = if cfg!(windows) {
        "powershell -NoProfile -Command \"Write-Host -NoNewline 'Nom : '; [void][Console]::ReadKey($true); Start-Sleep 2; ' fini'\""
    } else {
        "stty -echo; printf 'Nom : '; read a; sleep 2; echo ' fini'"
    };
    let pose = appeler(&ctx, LANCER, serde_json::json!({ "command": muet })).await;
    assert!(pose.output.starts_with("[waiting"), "{}", pose.output);
    let session = nom(&pose.output);
    let suite = serde_json::json!({ "session": session, "keys": ["enter"] });
    let fin = appeler(&ctx, SUIVRE, suite).await;
    assert!(
        fin.output.starts_with("[exit 0]") && fin.output.contains("fini"),
        "{}",
        fin.output
    );
}

#[tokio::test]
async fn une_question_relue_sans_reponse_ne_rend_pas_la_main_aussitot() {
    let ctx = contexte();
    let lu = appeler(
        &ctx,
        LANCER,
        serde_json::json!({ "command": questionnaire() }),
    )
    .await;
    let session = nom(&lu.output);
    let debut = Instant::now();
    let relu = appeler(
        &ctx,
        SUIVRE,
        serde_json::json!({ "session": session, "wait": 2 }),
    )
    .await;
    assert!(debut.elapsed() >= Duration::from_secs(2));
    assert!(
        relu.output.starts_with("[waiting for input"),
        "{}",
        relu.output
    );
    fermer_conversation(ctx.session_id);
    let apres = appeler(&ctx, SUIVRE, serde_json::json!({ "session": session })).await;
    assert!(
        !apres.ok && apres.output.contains("over or unknown"),
        "{}",
        apres.output
    );
}

#[tokio::test]
async fn une_commande_longue_se_lit_puis_s_arrete() {
    let ctx = contexte();
    let longue = if cfg!(windows) {
        "ping -n 60 127.0.0.1"
    } else {
        "for i in $(seq 60); do echo $i; sleep 1; done"
    };
    let lancement = lancement::preparer(longue, &ctx.project_path).expect("lancement");
    let session = registre::ouvrir(ctx.session_id, longue, &lancement).expect("session");
    let args = serde_json::json!({ "session": session.id, "wait": 2 });
    let lu = appeler(&ctx, SUIVRE, args).await;
    assert!(lu.output.starts_with("[running, session"), "{}", lu.output);
    let args = serde_json::json!({ "session": session.id, "stop": true });
    let fini = appeler(&ctx, SUIVRE, args).await;
    assert!(fini.output.contains("Stopped"), "{}", fini.output);
    assert!(!session.en_vie());
    // Une autre conversation n'y a pas accès.
    assert!(registre::trouver(&session.id, uuid::Uuid::new_v4()).is_err());
}

#[tokio::test]
async fn ce_que_la_personne_a_repondu_n_est_pas_repondu_deux_fois() {
    let ctx = contexte();
    let lu = appeler(
        &ctx,
        LANCER,
        serde_json::json!({ "command": questionnaire() }),
    )
    .await;
    let session = nom(&lu.output);
    let vu = a_l_ecran(&session, ctx.session_id).expect("commande ouverte");
    assert_eq!(
        (vu.state, vu.question.as_deref()),
        ("waiting", Some("Nom :"))
    );
    repondre(&session, ctx.session_id, Some("Ana"), &[])
        .await
        .expect("réponse");
    let args = serde_json::json!({ "session": session, "text": "Bob" });
    let suite = appeler(&ctx, SUIVRE, args).await;
    assert!(
        suite.output.contains("already answered"),
        "{}",
        suite.output
    );
    assert!(suite.output.contains("Ville"), "{}", suite.output);
    arreter(&session, ctx.session_id).expect("arrêt");
    fermer_conversation(ctx.session_id);
}

#[tokio::test]
async fn la_sortie_part_en_direct() {
    let ctx = contexte();
    let (tx, mut rx) = mpsc::channel(64);
    let lente = if cfg!(windows) {
        "echo un& ping -n 2 127.0.0.1 >nul& echo deux"
    } else {
        "echo un; sleep 1; echo deux"
    };
    let appel = Appel {
        ctx: &ctx,
        direct: Direct::pour_l_outil(&tx, "a1"),
        question: None,
    };
    let args = serde_json::json!({ "command": lente });
    let lu = executer(LANCER, &args, &appel).await;
    let mut morceaux = Vec::new();
    while let Ok(StreamEvent::ToolOutput { text, .. }) = rx.try_recv() {
        morceaux.push(text);
    }
    assert!(morceaux.len() >= 2, "{morceaux:?}");
    assert!(morceaux[0].contains("un") && !morceaux[0].contains("deux"));
    assert_eq!(lu.output, "[exit 0]\nun\ndeux");
}

#[tokio::test]
async fn l_avancement_d_une_extension_part_en_direct() {
    let (tx, mut rx) = mpsc::channel(64);
    let rendu = relayer(Direct::pour_l_outil(&tx, "a1"), async {
        tokio::time::sleep(CADENCE * 2).await;
        7
    })
    .await;
    assert_eq!(rendu, 7);
    assert!(rx.try_recv().is_err(), "rien d'annoncé, rien d'envoyé");
}

/// « Stop » : la réponse n'est plus écoutée, la commande qu'elle attendait
/// s'arrête au lieu de tourner pour personne.
#[tokio::test]
async fn arreter_la_reponse_arrete_la_commande_suivie() {
    let longue = if cfg!(windows) {
        "ping -n 30 127.0.0.1"
    } else {
        "sleep 30"
    };
    let ctx = contexte();
    let (tx, rx) = mpsc::channel(64);
    let appel = Appel {
        ctx: &ctx,
        direct: Direct::pour_l_outil(&tx, "a1"),
        question: None,
    };
    drop(rx);
    let debut = Instant::now();
    let args = serde_json::json!({ "command": longue });
    executer(LANCER, &args, &appel).await;
    assert!(debut.elapsed() < Duration::from_secs(10));

    let copie = contexte();
    let conversation = copie.session_id;
    let suivie = tokio::spawn(async move {
        appeler(&copie, LANCER, serde_json::json!({ "command": longue })).await
    });
    tokio::time::sleep(Duration::from_secs(1)).await;
    interrompre(conversation);
    let lu = tokio::time::timeout(Duration::from_secs(5), suivie).await;
    assert!(lu
        .expect("arrêt immédiat")
        .expect("tâche")
        .output
        .starts_with("[exit"));
}
