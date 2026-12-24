//! Les sous-agents au travail : qui fait quoi, depuis quand, et leurs demandes
//! d'accord, qui arrivent ici parce que la personne est ici.

use super::dialogue::{Accord, Dialogue, Objet};
use super::outils::{cible, verbe};
use super::style::{accent, alerte, doux, simple};
use super::texte::{couper_ligne, duree, largeur, pluriel, tronquer};
use super::vues::{Activite, Cle, Vue};
use super::{service, App};
use locaryn_events::StreamEvent;
use locaryn_sdk::conversation::{EtatSousAgent, SousAgent};
use ratatui::text::Line;
use std::time::Duration;

/// L'outil par lequel le modèle confie des tâches.
pub const OUTIL: &str = "lancer_sous_agents";
/// Colonnes données aux noms, au plus.
const NOM_MAX: usize = 24;
/// Sous-agents montrés sous l'activité ; les autres sont dans « En cours ».
const VISIBLES: usize = 4;

/// Ce que fait un sous-agent, en quelques mots.
pub fn ouvrage(a: &SousAgent) -> String {
    let geste = a.outil.as_ref().map(|o| {
        let nom = o["tool"].as_str().unwrap_or("");
        format!("{} {}", verbe(nom, false), cible(nom, &o["args"]))
    });
    match a.etat {
        EtatSousAgent::EnCours => geste.unwrap_or_else(|| "Travaille".into()),
        EtatSousAgent::AttendUnAccord => "attend votre accord".into(),
        EtatSousAgent::Fini if a.actions == 0 => "terminé".into(),
        EtatSousAgent::Fini => format!("terminé, {}", pluriel(a.actions, "action")),
        EtatSousAgent::Echec => "échec".into(),
    }
}

fn est_fini(a: &SousAgent) -> bool {
    matches!(a.etat, EtatSousAgent::Fini | EtatSousAgent::Echec)
}

fn ligne(a: &SousAgent, noms: usize, point: &'static str, place: usize) -> Line<'static> {
    let signe = match a.etat {
        EtatSousAgent::Fini => doux("    • "),
        EtatSousAgent::Echec => alerte("    × "),
        _ => accent(format!("    {point} ")),
    };
    let nom = tronquer(&a.nom, noms);
    let blanc = " ".repeat(noms - largeur(&nom) + 2);
    let temps = format!("  {}", duree(Duration::from_secs(a.secondes)));
    let etape = a.etape.as_ref().map(|e| format!("{e} · "));
    let reste = place.saturating_sub(6 + noms + 2 + largeur(&temps));
    let dit = tronquer(
        &format!("{}{}", etape.unwrap_or_default(), ouvrage(a)),
        reste,
    );
    let dit = match a.etat {
        EtatSousAgent::AttendUnAccord => alerte(dit),
        _ => doux(dit),
    };
    couper_ligne(
        vec![signe, simple(nom), simple(blanc), dit, doux(temps)],
        place,
    )
}

/// L'équipe sous l'activité : combien, où ils en sont, et la touche qui ouvre.
pub fn lignes(equipe: &[SousAgent], point: &'static str, place: usize) -> Vec<Line<'static>> {
    if equipe.is_empty() {
        return Vec::new();
    }
    let finis = equipe.iter().filter(|a| est_fini(a)).count();
    let compte = match finis {
        0 => pluriel(equipe.len(), "sous-agent"),
        n => format!(
            "{}, {}",
            pluriel(equipe.len(), "sous-agent"),
            pluriel(n, "fini")
        ),
    };
    let entete = format!("  {compte}  Ctrl+T pour les suivre");
    let mut lignes = vec![couper_ligne(vec![doux(entete)], place)];
    let noms = equipe
        .iter()
        .map(|a| largeur(&a.nom))
        .max()
        .unwrap_or(0)
        .min(NOM_MAX);
    // Ceux qui travaillent d'abord.
    let mut ordre: Vec<&SousAgent> = equipe.iter().collect();
    ordre.sort_by_key(|a| est_fini(a));
    lignes.extend(
        ordre
            .iter()
            .take(VISIBLES)
            .map(|a| ligne(a, noms, point, place)),
    );
    if equipe.len() > VISIBLES {
        let reste = equipe.len() - VISIBLES;
        lignes.push(Line::from(doux(format!(
            "    et {}",
            pluriel(reste, "autre")
        ))));
    }
    lignes
}

/// Les mêmes, dans la vue « En cours ».
pub fn activites(equipe: &[SousAgent]) -> impl Iterator<Item = Activite> + '_ {
    equipe.iter().map(|a| Activite {
        cle: Cle::Conversation(a.id.clone()),
        titre: match &a.etape {
            Some(e) => format!("{} · {e}", a.nom),
            None => a.nom.clone(),
        },
        etat: ouvrage(a),
        depuis: Some(Duration::from_secs(a.secondes)),
        attend: a.etat == EtatSousAgent::AttendUnAccord,
    })
}

impl App {
    pub(super) fn regarder_l_equipe(&self) {
        let en_equipe = self
            .reponse
            .iter()
            .flat_map(|f| f.outils())
            .any(|o| super::outils::nom_court(&o.nom) == OUTIL);
        if let Some(session) = self.session.clone().filter(|_| en_equipe) {
            self.lancer(|p, fil| service::lire_l_equipe(p, session, fil));
        }
    }

    pub(super) fn connaitre_l_equipe(&mut self, mut equipe: Vec<SousAgent>) {
        // Une nouvelle peut arriver après la fin de la réponse.
        if self.reponse.is_none() {
            return;
        }
        // Accordé, le sous-agent travaille déjà : le service le dira à la
        // première sortie de l'outil.
        for a in &mut equipe {
            let tranchee = demande(a).is_some_and(|d| self.tranches.contains(&d.call_id));
            if tranchee && a.etat == EtatSousAgent::AttendUnAccord {
                a.etat = EtatSousAgent::EnCours;
                a.accord = None;
            }
        }
        let demandes: Vec<Accord> = equipe.iter().filter_map(demande).collect();
        self.dialogues.retain(|d| match &d.objet {
            Objet::Accord(a) if a.de.is_some() => demandes.iter().any(|n| n.call_id == a.call_id),
            _ => true,
        });
        for a in demandes {
            let connue =
                |d: &Dialogue| matches!(&d.objet, Objet::Accord(d) if d.call_id == a.call_id);
            if !self.dialogues.iter().any(connue) {
                self.dialogues.push_back(Dialogue::accord(a));
            }
        }
        self.equipe = equipe;
        self.clore_le_fil_fini();
    }
}

impl App {
    /// Le fil d'un sous-agent reste lisible jusqu'à la fin de l'équipe : c'est
    /// l'équipe, pas la coupure du fil, qui dit qu'il a terminé.
    fn clore_le_fil_fini(&mut self) {
        let place = self.place();
        let Some(Vue::Conversation(s)) = &mut self.vue else {
            return;
        };
        let fini = |a: &SousAgent| a.id == s.session && est_fini(a);
        if !s.finie && s.fil.recu && self.equipe.iter().any(fini) {
            s.fil.finir(&mut s.journal, place);
            s.lignes.extend(s.journal.prendre());
            s.finie = true;
        }
    }
}

/// La demande d'accord qui arrête un sous-agent.
fn demande(a: &SousAgent) -> Option<Accord> {
    match a.accord.as_ref()? {
        StreamEvent::ToolApproval {
            call_id,
            tool,
            args,
            reason,
            is_remote,
            installation,
            ..
        } => Some(Accord {
            call_id: call_id.clone(),
            tool: tool.clone(),
            args: args.clone(),
            reason: reason.clone(),
            is_remote: *is_remote,
            installation: *installation,
            de: Some(a.nom.clone()),
        }),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ecran::essai::a_l_ecran;
    use serde_json::json;

    fn agent(nom: &str, etat: EtatSousAgent, secondes: u64) -> SousAgent {
        SousAgent {
            id: nom.into(),
            nom: nom.into(),
            etape: None,
            etat,
            actions: 2,
            outil: Some(json!({ "tool": "read_file", "args": { "path": "src/main.rs" } })),
            accord: None,
            secondes,
        }
    }

    #[test]
    fn l_equipe_dit_qui_fait_quoi_et_depuis_quand() {
        let equipe = [
            agent("Relecture", EtatSousAgent::Fini, 9),
            agent("Lecture", EtatSousAgent::EnCours, 12),
            agent("Essais", EtatSousAgent::AttendUnAccord, 3),
        ];
        let vu = a_l_ecran(lignes(&equipe, "•", 60), 60, 5);
        let vu: Vec<&str> = vu.iter().map(|l| l.trim_end()).collect();
        assert_eq!(
            vu[..4],
            [
                "  3 sous-agents, 1 fini  Ctrl+T pour les suivre",
                "    • Lecture    Lit src/main.rs  12 s",
                "    • Essais     attend votre accord  3 s",
                "    • Relecture  terminé, 2 actions  9 s",
            ]
        );
    }

    #[test]
    fn une_grande_equipe_reste_dans_la_largeur() {
        let mut equipe: Vec<SousAgent> = (0..6)
            .map(|i| {
                agent(
                    &format!("Un nom vraiment très long, numéro {i}"),
                    EtatSousAgent::EnCours,
                    700,
                )
            })
            .collect();
        equipe[0].etape = Some("Explorer".into());
        let l = lignes(&equipe, "•", 50);
        assert!(l.iter().all(|l| l.width() <= 50));
        assert!(l
            .last()
            .is_some_and(|l| l.to_string().contains("et 2 autres")));
    }
}
