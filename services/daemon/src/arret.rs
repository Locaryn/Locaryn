//! « Arrêter » tombé avant le premier mot.
//!
//! Le moteur ne rend la main qu'une fois la requête lue (et le modèle chargé) :
//! sans cette attente à côté, l'arrêt n'avait encore rien à couper.

use locaryn_agent_runtime::EventStream;
use std::future::Future;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

const PAS: Duration = Duration::from_millis(100);

async fn demande(drapeau: &AtomicBool) {
    while !drapeau.load(Ordering::Relaxed) {
        tokio::time::sleep(PAS).await;
    }
}

/// Lancer la réponse, sauf si l'arrêt est demandé avant qu'elle commence : la
/// requête en attente est alors abandonnée et le flux est vide.
pub async fn ou_arret<E>(
    drapeau: &AtomicBool,
    lancement: impl Future<Output = Result<EventStream, E>>,
) -> Result<EventStream, E> {
    tokio::select! {
        flux = lancement => flux,
        () = demande(drapeau) => Ok(Box::pin(futures::stream::empty())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use futures::StreamExt;

    #[tokio::test]
    async fn un_arret_abandonne_le_lancement() {
        let drapeau = AtomicBool::new(true);
        let jamais = std::future::pending::<Result<EventStream, String>>();
        let flux = ou_arret(&drapeau, jamais).await.expect("flux vide");
        assert_eq!(flux.count().await, 0);
    }
}
