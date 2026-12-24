//! La conversation en texte simple : pour une sortie redirigée, un terminal
//! qui ne redessine pas, ou une seule demande (`-p`).
//!
//! Le texte de la réponse va sur la sortie, tout le reste (outils, accords,
//! erreurs) sur l'erreur : `locaryn -p "…" > fichier` ne garde que la réponse.

use crate::ecran::composition::nom_de_permission;
use crate::ecran::dialogue::intitule;
use crate::ecran::outils::{cible, Outil};
use crate::ecran::service::{expliquer, Poste};
use crate::ecran::texte::{propre, tronquer};
use crate::ecran::Depart;
use futures::StreamExt;
use locaryn_agent_runtime::reasoning::split_reasoning;
use locaryn_events::{LogLevel, StreamEvent};
use locaryn_sdk::conversation::{FluxReponse, Question};
use locaryn_sdk::SdkError;
use std::io::{BufRead, IsTerminal as _, Write as _};
use std::time::Duration;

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
    erreurs: usize,
}

pub async fn converser(
    poste: &Poste,
    depart: Depart,
    demande: Option<String>,
) -> anyhow::Result<()> {
    let session = depart.reprise.as_ref().map(|r| r.session.id.to_string());
    let mut s = Simple {
        poste,
        session,
        present: std::io::stdin().is_terminal(),
        montrer_reflexion: false,
        erreurs: 0,
        depart,
    };
    match demande {
        Some(d) => {
            s.demander(&avec_l_entree(d, s.present)?).await?;
            anyhow::ensure!(s.erreurs == 0, "La demande n'a pas abouti.");
        }
        None => s.boucle().await?,
    }
    Ok(())
}

/// `cat notes.txt | locaryn -p "résume"` : l'entrée suit la demande.
fn avec_l_entree(demande: String, clavier: bool) -> anyhow::Result<String> {
    if clavier {
        return Ok(demande);
    }
    let entree = std::io::read_to_string(std::io::stdin())?;
    Ok(match entree.trim() {
        "" => demande,
        e => format!("{demande}\n\n{e}"),
    })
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
                _ = regard.tick(), if self.present && !outils.is_empty() => {
                    self.questions(&mut texte).await?;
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
            StreamEvent::ToolApproval {
                call_id,
                tool,
                args,
                reason,
                is_remote,
                ..
            } => {
                texte.clore();
                let outil = Outil::nouveau(call_id, tool, args);
                self.accord(&outil, &reason, is_remote).await?;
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

    /// Demander l'accord de la personne. Personne au clavier : on refuse, et on
    /// dit comment l'accorder d'avance.
    async fn accord(&mut self, outil: &Outil, raison: &str, distant: bool) -> anyhow::Result<()> {
        let quoi = cible(&outil.nom, &outil.args);
        let ou = if distant {
            " (agit sur une autre machine)"
        } else {
            ""
        };
        eprintln!("? {}  {quoi}{ou}", intitule(&outil.nom));
        // Un outil d'extension s'explique ; ceux de Locaryn se lisent.
        let raison = raison.lines().next().filter(|_| outil.nom.contains("__"));
        if let Some(r) = raison.filter(|r| !r.is_empty()) {
            eprintln!("    {}", propre(r));
        }
        for l in outil.diff(LARGEUR, 40) {
            eprintln!("{l}");
        }
        let (accorde, portee) = match self.present {
            true => {
                let dit = lire_une_ligne("    [o] une fois   [s] cet outil jusqu'à l'arrêt du service   [t] toujours   [n] refuser > ").await?;
                match dit.unwrap_or_default().trim().to_lowercase().as_str() {
                    "o" | "oui" => (true, "once"),
                    "s" => (true, "session"),
                    "t" | "toujours" => (true, "always"),
                    _ => (false, "once"),
                }
            }
            false => {
                let niveau = nom_de_permission(self.depart.permission.unwrap_or_default());
                eprintln!(
                    "    Refusé : personne pour répondre (permission « {niveau} »). \
                     --permission autonome l'accorde d'avance."
                );
                (false, "once")
            }
        };
        // Une réponse tardive n'est pas une raison de quitter la conversation.
        let reponse = self
            .poste
            .client
            .answer_approval(&outil.id, &outil.nom, accorde, portee);
        if let Err(e) = reponse.await {
            eprintln!("    Réponse non prise en compte : {}", expliquer(&e));
        }
        Ok(())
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
