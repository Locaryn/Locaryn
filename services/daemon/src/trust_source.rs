//! La permission d'une conversation, telle qu'elle est maintenant.
//!
//! Changée depuis le téléphone ou le web pendant que le modèle travaille, elle
//! vaut dès le prochain outil — et pour ses sous-agents —, et ferme la demande
//! d'accord qui n'a plus lieu d'être (voir `locaryn_agent_runtime::trust_source`).

use crate::DaemonState;
use locaryn_agent_runtime::trust_source::{TrustSource, TrustSourceHandle};
use locaryn_shared_types::TrustLevel;
use std::sync::Arc;
use uuid::Uuid;

struct SessionTrustSource {
    etat: Arc<DaemonState>,
    session: Uuid,
}

#[async_trait::async_trait]
impl TrustSource for SessionTrustSource {
    async fn current(&self) -> Option<TrustLevel> {
        self.etat.storage.session_trust(self.session).await
    }
}

pub fn pour(etat: Arc<DaemonState>, session: Uuid) -> TrustSourceHandle {
    TrustSourceHandle::new(SessionTrustSource { etat, session })
}
