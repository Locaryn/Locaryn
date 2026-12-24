//! La conversation en texte simple : pour une sortie redirigée, un terminal
//! qui ne redessine pas, ou une seule demande (`-p`).
//!
//! Le texte de la réponse va sur la sortie, tout le reste (outils, accords,
//! erreurs) sur l'erreur : `locaryn -p "…" > fichier` ne garde que la réponse.

use crate::ecran::composition::nom_de_permission;
use crate::ecran::dialogue::{intitule, Accord};
use crate::ecran::equipe::{demande, OUTIL as EQUIPE};
use crate::ecran::outils::{cible, nom_court, Outil};
use crate::ecran::service::{expliquer, Poste};
use crate::ecran::texte::{propre, tronquer};
use crate::ecran::Depart;
use futures::StreamExt;
use locaryn_agent_runtime::reasoning::split_reasoning;
use locaryn_events::{LogLevel, StreamEvent};
use locaryn_sdk::conversation::{FluxReponse, Question};
use locaryn_sdk::SdkError;
use std::io::{BufRead, IsTerminal as _, Read, Write as _};
use std::time::Duration;
use tokio::sync::oneshot;
use tokio::time::timeout;

/// Lignes de sortie montrées sous un outil.
const SORTIE: usize = 12;
const LARGEUR: usize = 160;
const REGARD: Duration = Duration::from_millis(400);

struct Simple<'a> {
    poste: &'a Poste,
    depart: Depart,
    session: Option<String>,
    /// Quelqu'un est au clavier pour répondre aux demandes.
    present: bool,
    montrer_reflexion: bool,
    /// Demandes de sous-agents déjà tranchées : le service les montre encore
    /// un instant.
    tranchees: Vec<String>,
    erreurs: usize,
}

pub async fn converser(
    poste: &Poste,
    depart: Depart,
    demande: Option<String>,
) -> anyhow::Result<()> {
    let session = depart.reprise.as_ref().map(|r| r.session.id.to_string());
    // Personne n'est là pour lire l'erreur : le code de sortie doit la dire.
    let seul = demande.is_some() || !std::io::stdin().is_terminal();
    let mut s = Simple {
        poste,
        session,
        present: std::io::stdin().is_terminal(),
        montrer_reflexion: false,
        tranchees: Vec::new(),
        erreurs: 0,
        depart,
    };
    match demande {
        Some(d) => s.demander(&avec_l_entree(d, s.present).await?).await?,
        None => s.boucle().await?,
    }
    anyhow::ensure!(!seul || s.erreurs == 0, "La demande n'a pas abouti.");
    Ok(())
}

/// Au-delà, dire qu'on attend l'entrée.
const ENTREE_LENTE: Duration = Duration::from_secs(2);

/// `cat notes.txt | locaryn -p "résume"` : l'entrée suit la demande.
async fn avec_l_entree(demande: String, clavier: bool) -> anyhow::Result<String> {
    if clavier {
        return Ok(demande);
    }
    let entree = lire_l_entree(std::io::stdin(), ENTREE_LENTE).await?;
    Ok(match entree.trim() {
        "" => demande,
        e => format!("{demande}\n\n{e}"),
    })
}

/// Lire toute l'entrée. La commande d'amont peut n'écrire qu'à sa fin (`cargo
/// test | tail`) : on l'attend, en disant quoi faire s'il n'y a rien à lire.
async fn lire_l_entree(
    mut source: impl Read + Send + 'static,
    lente: Duration,
) -> anyhow::Result<String> {
    let (dire, mut tout) = oneshot::channel();
    // Pas `spawn_blocking` : Tokio attendrait cette lecture pour quitter.
    std::thread::spawn(move || {
        let mut texte = String::new();
        // Plus personne n'écoute quand la personne a interrompu la commande.
        let _ = dire.send(source.read_to_string(&mut texte).map(|_| texte));
    });
    if let Ok(lu) = timeout(lente, &mut tout).await {
        return Ok(lu??);
    }
    let vide = if cfg!(windows) {
        "< NUL"
    } else {
        "< /dev/null"
    };
    eprintln!("En attente de l'entrée standard… Rien à y lire ? Ajoutez {vide}");
    Ok(tout.await??)
}

impl Simple<'_> {
    async fn boucle(&mut self) -> anyhow::Result<()> {
        eprintln!(
            "Locaryn — {}. /quitter pour sortir, /reflexion pour voir le raisonnement.",
            match self.depart.agentic {
                true => self.depart.dossier.as_str(),
                false => "conversation simple, sans accès à vos fichiers",
            }
        );
        loop {
            let Some(ligne) = lire_une_ligne("\n> ").await? else {
                return Ok(());
            };
            match ligne.trim() {
                "" => {}
                "/quitter" | "/exit" | "/quit" => return Ok(()),
                "/reflexion" | "/think" => {
                    self.montrer_reflexion = !self.montrer_reflexion;
                    let etat = if self.montrer_reflexion {
                        "affiché"
                    } else {
                        "masqué"
                    };
                    eprintln!("Raisonnement {etat}.");
                }
                texte => self.demander(texte).await?,
            }
        }
    }

    /// Une panne se dit, et la conversation continue.
    async fn demander(&mut self, texte: &str) -> anyhow::Result<()> {
        let flux = match self.session().await {
            Ok(id) => self.poste.client.converser(&id, texte, self.present).await,
            Err(e) => Err(e),
        };
        match flux {
            Ok(f) => self.suivre(f).await,
            Err(e) => {
                self.gronder(&expliquer(&e));
                Ok(())
            }
        }
    }

    async fn session(&mut self) -> Result<String, SdkError> {
        if let Some(id) = &self.session {
            return Ok(id.clone());
        }
        let client = &self.poste.client;
        let id = client
            .create_session(&self.depart.projet)
            .await?
            .id
            .to_string();
        if let Some(p) = self.depart.permission_demandee {
            client.set_session_trust(&id, Some(p)).await?;
        }
        self.session = Some(id.clone());
        Ok(id)
    }

    fn gronder(&mut self, texte: &str) {
        self.erreurs += 1;
        eprintln!("! {}", propre(texte.trim()));
    }

    async fn suivre(&mut self, mut flux: FluxReponse) -> anyhow::Result<()> {
        let mut texte = Texte::default();
        let mut outils: Vec<Outil> = Vec::new();
        let mut regard = tokio::time::interval(REGARD);
        loop {
            tokio::select! {
                e = flux.next() => match e {
                    None => break,
                    Some(Ok(e)) => self.recevoir(e, &mut texte, &mut outils).await?,
                    Some(Err(e)) => {
                        texte.clore();
                        self.gronder(&expliquer(&e));
                        break;
                    }
                },
                _ = regard.tick(), if !outils.is_empty() => {
                    if self.present {
                        self.questions(&mut texte).await?;
                    }
                    if outils.iter().any(|o| nom_court(&o.nom) == EQUIPE) {
                        self.accords_de_l_equipe(&mut texte).await?;
                    }
                }
            }
        }
        texte.clore();
        Ok(())
    }

    async fn recevoir(
        &mut self,
        e: StreamEvent,
        texte: &mut Texte,
        outils: &mut Vec<Outil>,
    ) -> anyhow::Result<()> {
        if let Some(a) = Accord::lire(&e, None) {
            texte.clore();
            return self.accord(&a).await;
        }
        match e {
            StreamEvent::Token { text } => texte.ecrire(&text, self.montrer_reflexion)?,
            StreamEvent::ToolCall {
                call_id,
                tool,
                args,
            } => {
                texte.clore();
                outils.push(Outil::nouveau(call_id, tool, args));
            }
            StreamEvent::ToolResult {
                call_id,
                ok,
                output,
            } => {
                texte.clore();
                if let Some(i) = outils.iter().position(|o| o.id == call_id) {
                    let mut outil = outils.remove(i);
                    outil.finir(ok, output);
                    raconter(&outil);
                }
            }
            StreamEvent::Log {
                level: LogLevel::Error,
                msg,
                ..
            } => {
                texte.clore();
                self.gronder(&msg);
            }
            StreamEvent::Log {
                level: LogLevel::Warn,
                msg,
                ..
            } => {
                texte.clore();
                eprintln!("! {}", propre(msg.trim()));
            }
            _ => {}
        }
        Ok(())
    }

    /// Les sous-agents attendent leurs accords ici : la personne est ici.
    async fn accords_de_l_equipe(&mut self, texte: &mut Texte) -> anyhow::Result<()> {
        let Some(session) = &self.session else {
            return Ok(());
        };
        let equipe = match self.poste.client.sous_agents(session).await {
            Ok(e) => e,
            Err(e) => {
                tracing::debug!(error = %e, "sous-agents non lus");
                return Ok(());
            }
        };
        for a in equipe.iter().filter_map(demande) {
            if !self.tranchees.contains(&a.call_id) {
                self.tranchees.push(a.call_id.clone());
                texte.clore();
                self.accord(&a).await?;
            }
        }
        Ok(())
    }

    /// Demander l'accord de la personne, sauf si `--yes` l'a donné d'avance.
    async fn accord(&mut self, a: &Accord) -> anyhow::Result<()> {
        let portee = match (self.depart.accepte, &a.hors_projet) {
            (true, None) => Some("once"),
            _ => {
                montrer_la_demande(a);
                self.trancher(a).await?
            }
        };
        // Une réponse tardive n'est pas une raison de quitter la conversation.
        let (client, dite) = (&self.poste.client, portee.unwrap_or("once"));
        let reponse = client.answer_approval(&a.call_id, &a.tool, portee.is_some(), dite);
        if let Err(e) = reponse.await {
            eprintln!("    Réponse non prise en compte : {}", expliquer(&e));
        }
        Ok(())
    }

    /// La portée accordée ; `None` : refusé, et l'on dit pourquoi quand
    /// personne n'a pu répondre.
    async fn trancher(&self, a: &Accord) -> anyhow::Result<Option<&'static str>> {
        if self.depart.accepte {
            eprintln!(
                "    Refusé : --yes ne vaut que dans le projet. Relancez sans --yes pour en décider."
            );
            return Ok(None);
        }
        if !self.present {
            let niveau = nom_de_permission(self.depart.permission.unwrap_or_default());
            let conseil = match a.hors_projet {
                Some(_) => "Lancez la demande depuis un terminal pour en décider.",
                None => "--yes l'accorde d'avance, dans le projet.",
            };
            eprintln!("    Refusé : personne pour répondre (permission « {niveau} »). {conseil}");
            return Ok(None);
        }
        let invite = match a.hors_projet {
            Some(_) => "    [o] une fois   [n] refuser > ",
            None => "    [o] une fois   [s] cet outil jusqu'à l'arrêt du service   [t] toujours   [n] refuser > ",
        };
        let dit = lire_une_ligne(invite).await?.unwrap_or_default();
        Ok(match dit.trim().to_lowercase().as_str() {
            "o" | "oui" => Some("once"),
            "s" if a.hors_projet.is_none() => Some("session"),
            "t" | "toujours" if a.hors_projet.is_none() => Some("always"),
            _ => None,
        })
    }

    async fn questions(&mut self, texte: &mut Texte) -> anyhow::Result<()> {
        let en_attente = match self.poste.client.questions().await {
            Ok(q) => q,
            Err(e) => {
                tracing::debug!(error = %e, "questions du modèle non lues");
                return Ok(());
            }
        };
        let session = self.session.clone();
        for q in en_attente.iter().filter(|q| q.session_id == session) {
            texte.clore();
            self.repondre(q).await?;
        }
        Ok(())
    }

    async fn repondre(&mut self, q: &Question) -> anyhow::Result<()> {
        eprintln!("? {}", propre(&q.title));
        for (i, c) in q.choices.iter().enumerate() {
            eprintln!("    {}  {}", i + 1, propre(&c.label));
        }
        let dit = lire_une_ligne("    Numéro ou réponse libre, vide pour passer > ").await?;
        let dit = dit.unwrap_or_default();
        let dit = dit.trim();
        let choisi = dit
            .parse::<usize>()
            .ok()
            .and_then(|n| q.choices.get(n.checked_sub(1)?));
        let client = &self.poste.client;
        let fait = match (choisi, dit) {
            (Some(c), _) => client.repondre_question(&q.id, Some(&c.id), None).await,
            (None, "") => client.passer_question(&q.id).await,
            (None, t) => client.repondre_question(&q.id, None, Some(t)).await,
        };
        if let Err(e) = fait {
            eprintln!("    Réponse non prise en compte : {}", expliquer(&e));
        }
        Ok(())
    }
}

/// Le texte de la réponse, écrit à mesure et sans la réflexion.
#[derive(Default)]
struct Texte {
    tout: String,
    ecrit: usize,
    reflexion_dite: bool,
}

impl Texte {
    fn ecrire(&mut self, t: &str, montrer: bool) -> std::io::Result<()> {
        self.tout.push_str(t);
        let coupe = split_reasoning(&self.tout);
        if coupe.in_progress {
            return Ok(());
        }
        if montrer && !self.reflexion_dite && !coupe.reasoning.is_empty() {
            self.reflexion_dite = true;
            eprintln!("[raisonnement]\n{}\n", propre(coupe.reasoning.trim()));
        }
        let mut sortie = std::io::stdout();
        sortie.write_all(coupe.answer.get(self.ecrit..).unwrap_or("").as_bytes())?;
        self.ecrit = coupe.answer.len();
        sortie.flush()
    }

    /// Finir la ligne avant d'écrire autre chose.
    fn clore(&mut self) {
        if self.ecrit > 0 && !self.tout.ends_with('\n') {
            println!();
        }
        *self = Self::default();
    }
}

fn ligne_d_outil(o: &Outil) -> String {
    o.titre(LARGEUR, "·").to_string().trim_end().to_string()
}

/// Ce que l'outil veut faire, assez pour décider.
fn montrer_la_demande(a: &Accord) {
    let ou = if a.is_remote {
        " (agit sur une autre machine)"
    } else {
        ""
    };
    let de = a.de.as_ref();
    let de = de.map_or_else(String::new, |n| format!(" (sous-agent {n})"));
    let quoi = cible(&a.tool, &a.args);
    eprintln!("? {}  {quoi}{ou}{de}", intitule(&a.tool));
    if let Some(t) = a.avertissement() {
        eprintln!("    {t}");
    }
    // Un outil d'extension s'explique ; ceux de Locaryn se lisent.
    let raison = a.reason.lines().next().filter(|_| a.tool.contains("__"));
    if let Some(r) = raison.filter(|r| !r.is_empty()) {
        eprintln!("    {}", propre(r));
    }
    let outil = Outil::nouveau(a.call_id.clone(), a.tool.clone(), a.args.clone());
    for l in outil.diff(LARGEUR, 40) {
        eprintln!("{l}");
    }
}

/// Un outil fini : ce qu'il a fait, puis la fin de sa sortie.
fn raconter(o: &Outil) {
    eprintln!("{}", ligne_d_outil(o));
    let sortie = o.commande().map(|c| c.texte).unwrap_or_default();
    let sortie = propre(sortie.trim_end());
    let lignes: Vec<&str> = sortie.lines().collect();
    let avant = lignes.len().saturating_sub(SORTIE);
    if avant > 0 {
        eprintln!("    … {avant} lignes avant");
    }
    for l in &lignes[avant..] {
        eprintln!("    {}", tronquer(l, LARGEUR));
    }
}

/// Lire une ligne sans bloquer le reste. `None` : l'entrée est finie.
async fn lire_une_ligne(invite: &str) -> anyhow::Result<Option<String>> {
    eprint!("{invite}");
    std::io::stderr().flush()?;
    let lue = tokio::task::spawn_blocking(|| {
        let mut ligne = String::new();
        std::io::stdin()
            .lock()
            .read_line(&mut ligne)
            .map(|n| (n, ligne))
    })
    .await??;
    Ok((lue.0 > 0).then_some(lue.1))
}

#[cfg(test)]
mod tests {
    use super::*;

    const COURT: Duration = Duration::from_millis(50);

    #[tokio::test]
    async fn une_commande_lente_est_attendue() {
        let (lecture, mut ecriture) = std::io::pipe().expect("tube");
        std::thread::spawn(move || {
            std::thread::sleep(COURT * 6);
            ecriture.write_all(b"enfin").expect("écriture");
        });
        let lu = lire_l_entree(lecture, COURT).await.expect("lisible");
        assert_eq!(lu, "enfin");
    }

    #[tokio::test]
    async fn une_entree_commencee_se_lit_jusqu_au_bout() {
        let (lecture, mut ecriture) = std::io::pipe().expect("tube");
        std::thread::spawn(move || {
            ecriture.write_all(b"un ").expect("écriture");
            std::thread::sleep(COURT * 6);
            ecriture.write_all(b"deux").expect("écriture");
        });
        let lu = lire_l_entree(lecture, COURT).await.expect("lisible");
        assert_eq!(lu, "un deux");
    }
}
