//! `locaryn users` et `locaryn provision` : le mode serveur.

use crate::connexion::{donnees_du_poste, empreinte_du_poste};
use crate::options::UsersCmd;
use crate::tableau;
use locaryn_storage::users::{Role, UserRepo};
use std::io::{IsTerminal as _, Write as _};
use std::path::{Path, PathBuf};

pub async fn executer(action: UsersCmd) -> anyhow::Result<()> {
    let donnees = donnees_du_poste(&locaryn_config::load(None)?);
    // La base même du service.
    let depot = UserRepo::new(locaryn_storage::open(&donnees.join("locaryn.db")).await?);
    match action {
        UsersCmd::List => lister(&depot).await,
        UsersCmd::Add { username, admin } => creer(&depot, &username, admin).await,
        UsersCmd::Cert { username, days } => certifier(&donnees, &username, days),
        UsersCmd::Disable { username } => desactiver(&depot, &username, true).await,
        UsersCmd::Enable { username } => desactiver(&depot, &username, false).await,
    }
}

fn nom_du_role(admin: bool) -> &'static str {
    match admin {
        true => "administrateur",
        false => "membre",
    }
}

async fn lister(depot: &UserRepo) -> anyhow::Result<()> {
    let rangs: Vec<Vec<String>> = depot
        .list()
        .await?
        .into_iter()
        .map(|u| {
            let etat = if u.disabled { "désactivé" } else { "actif" };
            vec![
                u.username,
                nom_du_role(u.role == Role::Admin).into(),
                etat.into(),
            ]
        })
        .collect();
    if rangs.is_empty() {
        println!("Aucun compte : le service ne sert que ce poste.");
        return Ok(());
    }
    tableau::afficher(&["Nom", "Rôle", "État"], &rangs);
    Ok(())
}

async fn creer(depot: &UserRepo, nom: &str, admin: bool) -> anyhow::Result<()> {
    let passe = lire_le_mot_de_passe(nom)?;
    anyhow::ensure!(
        !passe.is_empty(),
        "Le mot de passe est vide : aucun compte créé."
    );
    let role = if admin { Role::Admin } else { Role::Member };
    let u = depot.create(nom, &passe, role).await?;
    println!("Compte « {} » créé ({}).", u.username, nom_du_role(admin));
    Ok(())
}

/// Au clavier, jamais en argument : il finirait dans l'historique du terminal
/// et la liste des processus. Il ne s'affiche pas non plus en se tapant.
fn lire_le_mot_de_passe(nom: &str) -> anyhow::Result<String> {
    eprint!("Mot de passe pour « {nom} » (il ne s'affiche pas) : ");
    std::io::stderr().flush()?;
    if !std::io::stdin().is_terminal() {
        let mut ligne = String::new();
        std::io::stdin().read_line(&mut ligne)?;
        return Ok(ligne.trim_end_matches(['\n', '\r']).to_string());
    }
    crossterm::terminal::enable_raw_mode()?;
    let lu = taper_sans_echo();
    crossterm::terminal::disable_raw_mode()?;
    eprintln!();
    lu
}

fn taper_sans_echo() -> anyhow::Result<String> {
    use crossterm::event::{read, Event, KeyCode, KeyEventKind, KeyModifiers};
    let mut passe = String::new();
    loop {
        let Event::Key(k) = read()? else { continue };
        if k.kind == KeyEventKind::Release {
            continue;
        }
        match k.code {
            KeyCode::Enter => return Ok(passe),
            KeyCode::Esc => anyhow::bail!("Abandonné."),
            KeyCode::Char('c') if k.modifiers == KeyModifiers::CONTROL => {
                anyhow::bail!("Abandonné.")
            }
            KeyCode::Backspace => {
                passe.pop();
            }
            KeyCode::Char(c) => passe.push(c),
            _ => {}
        }
    }
}

fn certifier(donnees: &Path, nom: &str, jours: u32) -> anyhow::Result<()> {
    let emis = locaryn_config::mtls::issue_client(donnees, nom, jours)?;
    let autorite = donnees.join("tls").join("ca-cert.pem");
    println!("Certificat émis pour « {nom} », valide {jours} jours.\n");
    println!("  Certificat et clé : {}", emis.path.display());
    println!("  Autorité          : {}\n", autorite.display());
    println!("À transmettre au poste de la personne : le premier prouve qui elle est (c'est");
    println!("un secret), le second lui permet de reconnaître ce serveur.\n");
    println!("Pour l'exiger, sur le serveur : require_client_cert = true");
    println!("Les postes sans certificat ne se connecteront alors plus.");
    Ok(())
}

async fn desactiver(depot: &UserRepo, nom: &str, oui: bool) -> anyhow::Result<()> {
    let comptes = depot.list().await?;
    let Some(u) = comptes
        .into_iter()
        .find(|u| u.username.eq_ignore_ascii_case(nom))
    else {
        anyhow::bail!("Compte « {nom} » : introuvable.");
    };
    depot.set_disabled(u.id, oui).await?;
    let etat = match oui {
        true => "désactivé : ses jetons ne fonctionnent plus",
        false => "réactivé",
    };
    println!("Compte « {} » {etat}.", u.username);
    Ok(())
}

pub fn provisionner(
    url: &str,
    organisation: Option<String>,
    note: Option<String>,
    dossier: Option<String>,
) -> anyhow::Result<()> {
    let cfg = locaryn_config::load(None)?;
    let server_url = locaryn_config::provision::normalise_url(url, cfg.daemon.port)
        .map_err(|e| anyhow::anyhow!(e))?;
    let certificate_fingerprint = empreinte_du_poste();
    if certificate_fingerprint.is_none() {
        eprintln!(
            "Aucun certificat sur cette machine : le fichier est écrit sans empreinte, et les \
             postes ne pourront pas distinguer votre serveur d'un autre. Démarrez le serveur une \
             fois, puis relancez cette commande."
        );
    }
    // L'autorité est publique : elle se porte garante, elle n'autorise rien.
    // Sans elle, un téléphone ne peut pas vérifier un code scanné.
    let authority_pem = locaryn_config::mtls::authority(&donnees_du_poste(&cfg))
        .map(|a| a.cert_pem)
        .map_err(|e| {
            eprintln!(
                "Autorité locale illisible ({e}) : le fichier est écrit sans elle, et les \
                 téléphones ne pourront pas vérifier les codes du mode voyage."
            );
        })
        .ok();
    let fichier = locaryn_config::provision::write(
        &PathBuf::from(dossier.unwrap_or_else(|| ".".into())),
        &locaryn_config::provision::Provisioning {
            server_url: server_url.clone(),
            organisation: organisation.unwrap_or_default(),
            certificate_fingerprint,
            authority_pem,
            note: note.unwrap_or_default(),
            // Un fichier de déploiement n'a pas de chemin d'accès choisi à la
            // génération, contrairement au code scanné.
            access_mode: None,
            login_code: None,
            login: false,
            local_url: None,
        },
    )
    .map_err(|e| anyhow::anyhow!(e))?;
    println!("Configuration écrite : {}", fichier.display());
    println!("Serveur : {server_url}\n");
    println!("À distribuer avec l'installeur : placez ce fichier à côté de lui, ou dans");
    println!("C:\\ProgramData\\Locaryn\\ sur chaque poste. Chacun n'aura plus qu'à se connecter.");
    Ok(())
}
