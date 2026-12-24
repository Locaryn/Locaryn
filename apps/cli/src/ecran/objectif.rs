//! `/objectif` : enchaîner les tours jusqu'à ce que les conditions soient
//! remplies. Le jugement est celui du moteur partagé (`agent-runtime`).

use super::service::Poste;
use locaryn_agent_runtime::objectif;
use locaryn_shared_types::ProviderKind;

/// Tours au plus avant de rendre la main.
const TOURS_MAX: usize = 12;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Verdict {
    Atteint,
    Reste(String),
}

#[derive(Debug, Clone)]
pub struct Objectif {
    pub texte: String,
    pub tour: usize,
    /// Ce qui manquait au tour d'avant : redit à l'identique, rien n'avance.
    dernier_reste: String,
}

/// Ce qu'il faut faire après un verdict.
#[derive(Debug, PartialEq, Eq)]
pub enum Suite {
    Atteint,
    Relancer { reste: String, message: String },
    Abandonner { raison: String },
}

impl Objectif {
    pub fn nouveau(texte: &str) -> Self {
        Self {
            texte: texte.to_string(),
            tour: 1,
            dernier_reste: String::new(),
        }
    }

    pub fn consigne(&self) -> String {
        objectif::consigne(&self.texte)
    }

    pub fn suite(&mut self, verdict: Verdict) -> Suite {
        let Verdict::Reste(reste) = verdict else {
            return Suite::Atteint;
        };
        if self.tour >= TOURS_MAX {
            let raison =
                format!("Objectif non atteint après {TOURS_MAX} tours. Il reste : {reste}");
            return Suite::Abandonner { raison };
        }
        if reste == self.dernier_reste {
            let raison = format!("L'objectif n'avance plus. Il reste : {reste}");
            return Suite::Abandonner { raison };
        }
        self.tour += 1;
        self.dernier_reste.clone_from(&reste);
        let message = objectif::relance(&reste);
        Suite::Relancer { reste, message }
    }

    pub fn etat(&self) -> String {
        format!("Objectif, tour {} sur {TOURS_MAX}", self.tour)
    }
}

/// Juger la réponse avec le modèle actif, joint par ce poste. Un fournisseur
/// distant demande sa clé, que seul le service connaît : on se fie alors à ce
/// que le modèle annonce lui-même.
pub async fn juger(poste: &Poste, objectif: &str, reponse: &str) -> Verdict {
    let actif = poste
        .client
        .health()
        .await
        .ok()
        .and_then(|h| h.active_provider);
    let joignable = actif.filter(|p| poste.local && p.kind == ProviderKind::Local);
    if let Some(p) = joignable {
        let modele = p.model.as_deref().unwrap_or("default");
        match objectif::juger(None, &p.endpoint, None, modele, objectif, reponse).await {
            Ok(v) if v.atteint => return Verdict::Atteint,
            Ok(v) => return Verdict::Reste(v.reste),
            Err(e) => tracing::debug!(error = %e, "juge indisponible"),
        }
    }
    if reponse.to_lowercase().contains("objectif atteint") {
        Verdict::Atteint
    } else {
        Verdict::Reste("terminer, vérifier, puis le confirmer".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn un_objectif_relance_tant_qu_il_avance() {
        let mut o = Objectif::nouveau("les tests passent");
        let reste = |t: &str| Verdict::Reste(t.into());
        assert!(matches!(
            o.suite(reste("deux tests")),
            Suite::Relancer { .. }
        ));
        assert!(matches!(o.suite(reste("un test")), Suite::Relancer { .. }));
        assert_eq!(o.tour, 3);
        assert!(matches!(
            o.suite(reste("un test")),
            Suite::Abandonner { .. }
        ));
        assert_eq!(o.suite(Verdict::Atteint), Suite::Atteint);
    }

    #[test]
    fn un_objectif_ne_tourne_pas_sans_fin() {
        let mut o = Objectif::nouveau("x");
        let mut tours = 1;
        while let Suite::Relancer { .. } = o.suite(Verdict::Reste(format!("reste {tours}"))) {
            tours += 1;
        }
        assert_eq!(tours, TOURS_MAX);
    }
}
