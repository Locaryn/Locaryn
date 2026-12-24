//! Locaryn dans le terminal. Un client du service, rien de plus :
//!
//!   locaryn            ouvrir l'agent dans le dossier courant
//!   locaryn chat       converser sans accès aux fichiers
//!   locaryn -p "…"     une demande, sa réponse, et l'on rend la main
//!   locaryn status     et les autres sous-commandes : voir `locaryn --help`

mod connexion;
mod conversation;
mod donnees;
mod ecran;
mod options;
mod projet;
mod service_local;
mod simple;
mod sous;
mod tableau;
mod user_path;

use std::process::ExitCode;

#[tokio::main]
async fn main() -> ExitCode {
    locaryn_config::reseau::ecarter_la_boucle_locale_du_proxy();
    // Le serveur range ces connexions sous « terminal ».
    locaryn_sdk::secure_client::set_client_name("Cli");
    tenir_un_journal();
    // Appelés par l'installeur, avant tout le reste.
    if let Some(code) = user_path::depuis_les_arguments().or_else(donnees::depuis_les_arguments) {
        std::process::exit(code);
    }
    match lancer(options::lire()).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            let dit = match e.downcast_ref::<locaryn_sdk::SdkError>() {
                Some(panne) => ecran::service::expliquer(panne),
                None => format!("{e:#}"),
            };
            eprintln!("{dit}");
            ExitCode::FAILURE
        }
    }
}

/// Sur la sortie d'erreur : un avertissement au milieu de l'interface la
/// salirait, d'où le seul niveau « erreur » par défaut.
fn tenir_un_journal() {
    let filtre = tracing_subscriber::EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("error"));
    tracing_subscriber::fmt()
        .with_env_filter(filtre)
        .with_target(false)
        .with_writer(std::io::stderr)
        .init();
}

async fn lancer(cli: options::Cli) -> anyhow::Result<()> {
    let poste = connexion::preparer(cli.cible).await?;
    if !cli.cmd.as_ref().is_some_and(sous::sans_service) {
        connexion::assurer(&poste).await?;
    }
    match cli.cmd {
        Some(cmd) => sous::executer(cmd, poste, cli.conversation).await,
        None => conversation::ouvrir(poste, cli.conversation, true).await,
    }
}
