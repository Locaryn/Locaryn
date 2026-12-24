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
    let session =
        registre::ouvrir(ctx.session_id, longue, &ctx.project_path, &lancement).expect("session");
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

/// Ce qu'on tape dans un shell ouvert écrit aussi des fichiers : la garde « hors
/// du projet » y vaut comme au lancement, et suit les `cd`.
#[tokio::test]
async fn la_garde_hors_du_projet_vaut_pour_une_commande_ouverte() {
    let projet = std::env::temp_dir().join(format!("locaryn-garde-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(projet.join("sous")).expect("dossier");
    let ctx = ToolContext {
        project_path: projet.clone(),
        ..contexte()
    };
    let shell = if cfg!(windows) { "cmd /q /k" } else { "sh" };
    let lu = appeler(
        &ctx,
        LANCER,
        serde_json::json!({ "command": format!("cd sous && {shell}") }),
    )
    .await;
    let session = nom(&lu.output);
    let envoi = |texte: &str| serde_json::json!({ "session": session, "text": texte });
    let dehors = |texte: &str| crate::tools::hors_du_projet(SUIVRE, &envoi(texte), &projet);
    // Le shell est dans `sous` : remonter d'un cran reste dans le projet.
    assert_eq!(dehors("echo x > ../dedans.txt"), None);
    assert_eq!(dehors(&format!("cd {}", projet.display())), None);
    assert!(dehors("rm ../../voisin").is_some());
    // Une fois sorti, avec l'accord de la personne, tout écrit y est encore soumis.
    appeler(&ctx, SUIVRE, envoi("cd ../..")).await;
    assert!(dehors("mkdir ici").is_some());
    let spec = outil_suivre();
    let args = envoi("mkdir ici");
    let decision = crate::tools::approval_decision(&crate::tools::ApprovalInput {
        spec: &spec,
        args: &args,
        ctx: &ToolContext {
            trust: locaryn_shared_types::TrustLevel::Autonomous,
            ..ctx.clone()
        },
        agent_reason: None,
    });
    assert!(decision.needs_user_consent && decision.reason.contains("hors du projet"));
    fermer_conversation(ctx.session_id);
    tokio::time::sleep(Duration::from_millis(500)).await;
    std::fs::remove_dir_all(&projet).expect("ménage");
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

/// Un nombre qui n'est à personne d'autre, pour retrouver un programme d'essai.
#[cfg(any(windows, target_os = "linux"))]
fn duree_unique() -> String {
    (10_000 + uuid::Uuid::new_v4().as_u128() % 50_000).to_string()
}

/// Les programmes `nom` dont un argument contient `marque`.
#[cfg(any(windows, target_os = "linux"))]
fn trouver_programmes(nom: &str, marque: &str) -> Vec<locaryn_mcp::arbre::Repere> {
    locaryn_mcp::arbre::programmes_nommes(nom)
        .into_iter()
        .filter(|p| p.arguments.iter().any(|a| a.contains(marque)))
        .map(|p| p.repere)
        .collect()
}

/// Attendre que `nom` soit dans l'état voulu ; faux après dix secondes.
#[cfg(any(windows, target_os = "linux"))]
fn devient(nom: &str, marque: &str, vivant: bool) -> bool {
    (0..100).any(|_| {
        std::thread::sleep(Duration::from_millis(100));
        trouver_programmes(nom, marque).is_empty() != vivant
    })
}

/// Une application déclarée comme telle, mais sans fenêtre à l'écran, et un
/// programme de console : tous deux laissés en arrière-plan par la commande.
#[cfg(windows)]
struct EnArrierePlan {
    dossier: std::path::PathBuf,
    duree: String,
}

#[cfg(windows)]
impl EnArrierePlan {
    fn nouveau() -> Self {
        let duree = duree_unique();
        let dossier = std::env::temp_dir().join(format!("locaryn-appli-{duree}"));
        std::fs::create_dir_all(&dossier).expect("dossier");
        std::fs::write(dossier.join("dormir.js"), "WScript.Sleep(60000);").expect("script");
        Self { dossier, duree }
    }

    fn commande(&self) -> String {
        format!(
            "start \"\" wscript.exe //B \"{}\" & start /b ping -n {} 127.0.0.1 >nul",
            self.dossier.join("dormir.js").display(),
            self.duree
        )
    }

    fn application(&self, vivante: bool) -> bool {
        devient("wscript.exe", &self.duree, vivante)
    }

    fn console(&self, vivante: bool) -> bool {
        devient("ping.exe", &self.duree, vivante)
    }
}

#[cfg(windows)]
impl Drop for EnArrierePlan {
    fn drop(&mut self) {
        let mut restes = trouver_programmes("wscript.exe", &self.duree);
        restes.extend(trouver_programmes("ping.exe", &self.duree));
        locaryn_mcp::arbre::tuer(&restes);
        std::thread::sleep(Duration::from_millis(300));
        if let Err(e) = std::fs::remove_dir_all(&self.dossier) {
            eprintln!("dossier d'essai non retiré : {e}");
        }
    }
}

/// Le document ouvert par une commande reste ouvert quand la conversation est
/// supprimée ; le serveur laissé en arrière-plan, non.
#[cfg(windows)]
#[tokio::test]
async fn une_application_survit_a_la_conversation_pas_un_serveur() {
    let ctx = contexte();
    let essai = EnArrierePlan::nouveau();
    let args = serde_json::json!({ "command": essai.commande() });
    let lu = appeler(&ctx, LANCER, args).await;
    assert!(lu.output.contains("still running"), "{}", lu.output);
    assert!(essai.application(true) && essai.console(true));
    fermer_conversation(ctx.session_id);
    assert!(essai.console(false), "le serveur tourne encore");
    assert!(essai.application(true), "l'application a été fermée");
}

/// Un navigateur piloté sans fenêtre n'est l'application de personne.
#[cfg(windows)]
#[tokio::test]
async fn un_navigateur_sans_fenetre_s_arrete_avec_la_conversation() {
    let ctx = contexte();
    let essai = EnArrierePlan::nouveau();
    let commande = essai
        .commande()
        .replacen(".js\"", ".js\" --headless=new", 1);
    let args = serde_json::json!({ "command": commande });
    appeler(&ctx, LANCER, args).await;
    assert!(essai.application(true));
    fermer_conversation(ctx.session_id);
    assert!(essai.application(false), "le navigateur tourne encore");
}

/// Un arrêt demandé, lui, arrête tout.
#[cfg(windows)]
#[tokio::test]
async fn un_arret_demande_ferme_aussi_l_application() {
    let ctx = contexte();
    let essai = EnArrierePlan::nouveau();
    let args = serde_json::json!({ "command": essai.commande() });
    let lu = appeler(&ctx, LANCER, args).await;
    assert!(essai.application(true));
    let suite = lu.output.split("\"session\":\"").nth(1);
    let session = suite.and_then(|s| s.split('"').next()).expect("session");
    let args = serde_json::json!({ "session": session, "stop": true });
    appeler(&ctx, SUIVRE, args).await;
    assert!(essai.application(false) && essai.console(false));
}

/// Un plantage ferme toutes les poignées : c'est ce que fait l'abandon ici.
#[cfg(windows)]
#[test]
fn une_application_survit_a_un_plantage_pas_un_serveur() {
    let essai = EnArrierePlan::nouveau();
    let dossier = std::env::temp_dir();
    let lancement = lancement::preparer(&essai.commande(), &dossier).expect("lancement");
    let lance = processus::lancer(&lancement).expect("commande");
    lance.processus.attendre();
    assert!(essai.application(true) && essai.console(true));
    assert!(lance.processus.descendance());
    drop(lance);
    assert!(essai.console(false), "le serveur tourne encore");
    assert!(essai.application(true), "l'application a été fermée");
}

/// La fin du terminal n'emporte pas ce que `xdg-open` a ouvert.
#[cfg(target_os = "linux")]
#[test]
fn ce_qu_ouvre_xdg_open_survit_a_la_commande() {
    use std::os::unix::fs::PermissionsExt;
    let duree = duree_unique();
    let dossier = std::env::temp_dir().join(format!("locaryn-xdg-{duree}"));
    std::fs::create_dir_all(&dossier).expect("dossier");
    let faux = dossier.join("xdg-open");
    std::fs::write(&faux, format!("#!/bin/sh\nsleep {duree} &\n")).expect("script");
    std::fs::set_permissions(&faux, std::fs::Permissions::from_mode(0o755)).expect("droits");
    let mut lancement = lancement::preparer("cd / && xdg-open a.odt", &dossier).expect("lancement");
    let chemin = std::env::var("PATH").expect("PATH");
    let chemin = format!("{}:{chemin}", dossier.display());
    lancement.environnement.push(("PATH".into(), chemin));
    let lance = processus::lancer(&lancement).expect("commande");
    assert_eq!(lance.processus.attendre(), Some(0));
    lance.processus.quitter();
    std::thread::sleep(Duration::from_millis(300));
    let restes = trouver_programmes("sleep", &duree);
    locaryn_mcp::arbre::tuer(&restes);
    std::fs::remove_dir_all(&dossier).expect("ménage");
    assert_eq!(restes.len(), 1);
}

/// Une application encore rattachée à la commande se reconnaît à la
/// bibliothèque d'affichage qu'elle a chargée.
#[cfg(target_os = "linux")]
#[test]
fn une_application_linux_est_epargnee_pas_un_serveur() {
    let duree = duree_unique();
    let dossier = std::env::temp_dir().join(format!("locaryn-x11-{duree}"));
    std::fs::create_dir_all(&dossier).expect("dossier");
    std::fs::write(dossier.join("libX11.so.6"), "x").expect("bibliothèque");
    std::fs::write(
        dossier.join("appli.py"),
        "import mmap,time\nf=open('libX11.so.6','rb')\nm=mmap.mmap(f.fileno(),0,access=mmap.ACCESS_READ)\ntime.sleep(60)\n",
    )
    .expect("application");
    let commande = format!(
        "setsid python3 appli.py {duree} & setsid python3 appli.py --headless {duree} & \
         nohup sleep {duree} & wait"
    );
    let lancement = lancement::preparer(&commande, &dossier).expect("lancement");
    let lance = processus::lancer(&lancement).expect("commande");
    assert!(devient("sleep", &duree, true));
    std::thread::sleep(Duration::from_secs(1));
    lance.processus.quitter();
    assert!(devient("sleep", &duree, false));
    let restes = trouver_programmes("python3", &duree);
    locaryn_mcp::arbre::tuer(&restes);
    std::fs::remove_dir_all(&dossier).expect("ménage");
    assert_eq!(restes.len(), 1);
}
