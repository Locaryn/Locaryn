//! Où en est une passerelle locale, étape par étape, avec un geste par problème.
//!
//! L'écran montrait « éteinte », une clé « en attente » et une liste vide sans
//! dire laquelle de ces trois choses causait les autres, ni quoi faire. Ici,
//! une seule liste : ce que Locaryn a le droit de lancer, Node, le programme,
//! son démarrage, sa clé, les comptes branchés, les modèles. La première étape
//! qui bloque porte le bouton qui la débloque.

use crate::catalog::{suivre_les_comptes, CachedCatalog};
use crate::gateway::{self, Compte};
use crate::node::{self, Trouve};
use crate::pannes::{self, Genre, Panne};
use crate::{stored_key, DeclaredProvider, Host};
use locaryn_extensions::manifest::CloudLocalRuntime;
use locaryn_shared_types::Permission;
use serde::Serialize;
use std::path::Path;
use std::time::Duration;

/// Où en est une étape.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Etat {
    Ok,
    EnCours,
    /// Pas encore faite : elle le sera après la précédente, ou au bouton.
    Attente,
    Erreur,
}

/// Le geste qui débloque une étape.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Geste {
    /// Accorder la permission de lancer des commandes, puis démarrer.
    Autoriser,
    /// Installer ce qui manque et démarrer.
    Demarrer,
    /// Reposer le programme sans toucher aux données, puis démarrer.
    Reparer,
    /// Arrêter puis démarrer.
    Redemarrer,
    /// Ouvrir le tableau de bord de la passerelle.
    TableauDeBord,
}

/// Une ligne de l'écran.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Etape {
    pub id: &'static str,
    pub titre: &'static str,
    pub etat: Etat,
    pub detail: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub geste: Option<Geste>,
}

impl Etape {
    fn nouvelle(
        id: &'static str,
        titre: &'static str,
        etat: Etat,
        detail: impl Into<String>,
    ) -> Self {
        Self {
            id,
            titre,
            etat,
            detail: detail.into(),
            geste: None,
        }
    }

    fn avec(mut self, geste: Geste) -> Self {
        self.geste = Some(geste);
        self
    }
}

/// L'état complet d'une passerelle.
#[derive(Debug, Clone, Serialize)]
pub struct Diagnostic {
    pub running: bool,
    /// L'hôte installe ou démarre en ce moment.
    pub busy: bool,
    pub etapes: Vec<Etape>,
    pub comptes: Vec<Compte>,
    /// Modèles que le compte peut appeler, et parmi eux les gratuits.
    pub modeles: usize,
    pub gratuits: usize,
    /// Ce qui empêchait le démarrage a disparu : l'écran peut relancer seul.
    pub reprise: bool,
    /// Le texte à copier pour demander de l'aide. Sans clé ni mot de passe.
    pub rapport: String,
}

/// Le temps d'une relecture des comptes : chacune lance une commande du morph.
const RELECTURE_DES_COMPTES: Duration = Duration::from_secs(12);

fn relecture_permise(id: &str) -> bool {
    use std::collections::HashMap;
    use std::sync::{LazyLock, Mutex};
    use std::time::Instant;
    static LUES: LazyLock<Mutex<HashMap<String, Instant>>> = LazyLock::new(Default::default);
    let mut lues = LUES.lock().unwrap_or_else(|e| e.into_inner());
    if lues
        .get(id)
        .is_some_and(|t| t.elapsed() < RELECTURE_DES_COMPTES)
    {
        return false;
    }
    lues.insert(id.to_string(), Instant::now());
    true
}

/// L'état de la passerelle de `p`. `None` : un service distant, rien à en dire.
pub async fn diagnostic(host: &Host<'_>, p: &DeclaredProvider) -> Option<Diagnostic> {
    let local = p.manifest.local.clone()?;
    let dir = gateway::dossier_de(p);
    let etat = gateway::status(host, p).await;
    let activite = gateway::activite(&p.id);
    let panne = pannes::derniere(&p.id).filter(|_| !etat.running && activite.is_none());

    let catalogue = if etat.running && relecture_permise(&p.id) {
        suivre_les_comptes(host, p).await
    } else {
        None
    }
    .or_else(|| CachedCatalog::load(host.data_dir, &p.id));

    let vue = Vue {
        p,
        local: &local,
        dir: &dir,
        running: etat.running,
        installed: etat.installed,
        activite: activite.as_ref(),
        panne: panne.as_ref(),
        cle: stored_key(host, &p.id).is_some(),
        catalogue: catalogue.as_ref(),
    };
    // Sans commande de démarrage, la personne lance la passerelle elle-même :
    // rien à autoriser ni à installer, et aucun bouton ne pourrait aboutir.
    let lancable = !local.start.is_empty();
    let mut etapes = Vec::new();
    if lancable {
        etapes.push(autorisation(host, p).await);
        etapes.extend(vue.node());
        etapes.push(vue.installation());
    }
    etapes.push(vue.demarrage());
    etapes.extend(vue.acces());
    etapes.extend(vue.comptes());
    etapes.push(vue.modeles());
    un_seul_blocage(&mut etapes);

    let (modeles, gratuits) = vue.comptage();
    let mut d = Diagnostic {
        running: etat.running,
        busy: activite.is_some(),
        reprise: lancable && reprise_possible(p, &etapes, panne.as_ref(), &local, &dir),
        comptes: vue.liste_des_comptes(),
        modeles,
        gratuits,
        rapport: String::new(),
        etapes,
    };
    d.rapport = rapport(p, &local, &dir, &d);
    Some(d)
}

/// Ce qui bloquait a-t-il disparu ? Le port rendu ; ou une installation coupée,
/// déjà acceptée une fois, qu'il suffit de reprendre. Jamais sans la
/// permission, ni après un échec qui se reproduirait.
fn reprise_possible(
    p: &DeclaredProvider,
    etapes: &[Etape],
    panne: Option<&Panne>,
    local: &CloudLocalRuntime,
    dir: &Path,
) -> bool {
    let autorisee = etapes.first().is_some_and(|e| e.etat == Etat::Ok);
    let bloquee = etapes.iter().any(|e| e.etat == Etat::Erreur);
    autorisee
        && bloquee
        && match panne {
            Some(panne) => panne.genre == Genre::Port && gateway::port_libre(p),
            None => gateway::installation_partielle(dir, local),
        }
}

/// Une étape arrêtée arrête les suivantes : elles attendent, sans bouton.
/// Deux gestes proposés à la fois faisaient choisir au hasard, et une liste de
/// modèles cochée sous une passerelle éteinte faisait croire que tout allait.
fn un_seul_blocage(etapes: &mut [Etape]) {
    let mut bloque = false;
    for e in etapes {
        if bloque {
            e.etat = Etat::Attente;
            e.detail.clear();
            e.geste = None;
        }
        bloque |= e.etat != Etat::Ok;
    }
}

async fn autorisation(host: &Host<'_>, p: &DeclaredProvider) -> Etape {
    let accordee = match host.storage.extensions.get(p.extension_id).await {
        Ok(ligne) => ligne.is_some_and(|l| l.granted.contains(&Permission::Shell)),
        Err(e) => {
            tracing::warn!(fournisseur = %p.id, erreur = %e, "permissions de l'extension illisibles");
            false
        }
    };
    let (id, titre) = ("autorisation", "Autorisation");
    if accordee {
        Etape::nouvelle(
            id,
            titre,
            Etat::Ok,
            "Locaryn peut installer et lancer la passerelle.",
        )
    } else {
        Etape::nouvelle(
            id,
            titre,
            Etat::Erreur,
            "Vous n'avez pas encore autorisé cette extension à lancer sa passerelle : sans cela, \
             aucun modèle ne peut apparaître.",
        )
        .avec(Geste::Autoriser)
    }
}

/// Ce qu'il faut pour écrire les étapes, rassemblé une fois.
struct Vue<'a> {
    p: &'a DeclaredProvider,
    local: &'a CloudLocalRuntime,
    dir: &'a Path,
    running: bool,
    installed: bool,
    activite: Option<&'a gateway::Activite>,
    panne: Option<&'a Panne>,
    cle: bool,
    catalogue: Option<&'a CachedCatalog>,
}

impl Vue<'_> {
    /// L'activité en cours si elle concerne cette étape.
    fn en_cours(&self, id: &'static str, titre: &'static str) -> Option<Etape> {
        let a = self.activite.filter(|a| a.etape == id)?;
        let minutes = a.debut.elapsed().as_secs() / 60;
        let depuis = if minutes > 0 {
            format!(" (depuis {minutes} min)")
        } else {
            String::new()
        };
        Some(Etape::nouvelle(
            id,
            titre,
            Etat::EnCours,
            format!("{}{depuis}", a.detail),
        ))
    }

    fn node(&self) -> Option<Etape> {
        if !node::necessaire(self.local) {
            return None;
        }
        let (id, titre) = ("node", "Node.js");
        if let Some(e) = self.en_cours(id, titre) {
            return Some(e);
        }
        let plage = node::exigence(self.local, self.dir);
        let trouve = node::chercher(&plage);
        if let Trouve::Convient(n) = &trouve {
            let qui = if n.prive { ", posé par Locaryn" } else { "" };
            return Some(Etape::nouvelle(
                id,
                titre,
                Etat::Ok,
                format!("Version {}{qui}.", n.version),
            ));
        }
        if self.running {
            // Lancée autrement, elle tourne : ce n'est pas le moment d'inquiéter.
            return Some(Etape::nouvelle(
                id,
                titre,
                Etat::Ok,
                "La passerelle tourne déjà.",
            ));
        }
        if let Some(panne) = self
            .panne
            .filter(|p| p.genre == Genre::Node || p.message.contains("Node.js depuis nodejs.org"))
        {
            return Some(
                Etape::nouvelle(id, titre, Etat::Erreur, &panne.message).avec(Geste::Demarrer),
            );
        }
        let detail = match trouve {
            Trouve::Refuse(n) => format!(
                "Cet ordinateur a la version {}, il faut la {}. Locaryn en posera une à part, sans \
                 toucher à la vôtre.",
                n.version,
                node::en_clair(&plage)
            ),
            _ => {
                "Absent de cet ordinateur : Locaryn le télécharge depuis nodejs.org (35 Mo), pour \
                  la passerelle seulement."
                    .to_string()
            }
        };
        Some(Etape::nouvelle(id, titre, Etat::Attente, detail).avec(Geste::Demarrer))
    }

    fn installation(&self) -> Etape {
        let (id, titre) = ("installation", "Installation");
        if let Some(e) = self.en_cours(id, titre) {
            return e;
        }
        // Elle peut tourner sans que Locaryn l'ait installée.
        if self.installed || self.running {
            let version = gateway::version_installee(self.dir, self.local);
            let detail = match version {
                Some(v) => format!("{} {v} est installée.", self.p.label()),
                None => format!("{} est installée.", self.p.label()),
            };
            return Etape::nouvelle(id, titre, Etat::Ok, detail);
        }
        if let Some(panne) = self.panne {
            return Etape::nouvelle(id, titre, Etat::Erreur, &panne.message).avec(Geste::Demarrer);
        }
        if gateway::installation_partielle(self.dir, self.local) {
            return Etape::nouvelle(
                id,
                titre,
                Etat::Erreur,
                "L'installation a été coupée en route. La reprendre ne perd aucun réglage.",
            )
            .avec(Geste::Demarrer);
        }
        let detail = match &self.local.install {
            Some(i) if i.is_runnable() => {
                "À faire une fois : plusieurs centaines de mégaoctets, quelques minutes.".into()
            }
            _ => self
                .local
                .install_hint
                .clone()
                .unwrap_or_else(|| "À installer à la main.".into()),
        };
        Etape::nouvelle(id, titre, Etat::Attente, detail).avec(Geste::Demarrer)
    }

    fn demarrage(&self) -> Etape {
        let (id, titre) = ("demarrage", "Démarrage");
        if self.running {
            return Etape::nouvelle(
                id,
                titre,
                Etat::Ok,
                format!("Elle répond sur {}.", self.p.manifest.api_url),
            );
        }
        if self.local.start.is_empty() {
            let detail = self
                .local
                .install_hint
                .clone()
                .unwrap_or_else(|| "Elle est éteinte : lancez-la vous-même.".into());
            return Etape::nouvelle(id, titre, Etat::Attente, detail);
        }
        if let Some(e) = self.en_cours(id, titre) {
            return e;
        }
        match self.panne {
            Some(panne) => {
                let geste = if panne.genre == Genre::Incomplete {
                    Geste::Reparer
                } else {
                    Geste::Demarrer
                };
                Etape::nouvelle(id, titre, Etat::Erreur, &panne.message).avec(geste)
            }
            None => {
                Etape::nouvelle(id, titre, Etat::Attente, "Elle est éteinte.").avec(Geste::Demarrer)
            }
        }
    }

    /// La clé que la passerelle donne à Locaryn.
    fn acces(&self) -> Option<Etape> {
        self.local.provision_key.as_ref()?;
        let (id, titre) = ("acces", "Accès de Locaryn");
        Some(if self.cle {
            Etape::nouvelle(
                id,
                titre,
                Etat::Ok,
                "Clé obtenue et gardée dans le trousseau.",
            )
        } else if gateway::cle_non_obtenue(&self.p.id) {
            Etape::nouvelle(
                id,
                titre,
                Etat::Erreur,
                "La passerelle tourne, mais n'a pas donné de clé à Locaryn. Un redémarrage suffit \
                 le plus souvent.",
            )
            .avec(Geste::Redemarrer)
        } else {
            Etape::nouvelle(
                id,
                titre,
                Etat::EnCours,
                "Locaryn demande sa clé à la passerelle, et recommence tant qu'elle ne l'a pas.",
            )
        })
    }

    fn liste_des_comptes(&self) -> Vec<Compte> {
        self.catalogue
            .and_then(|c| c.comptes.clone())
            .unwrap_or_default()
    }

    fn comptes(&self) -> Option<Etape> {
        let comptes = self.catalogue?.comptes.as_ref()?;
        let (id, titre) = ("comptes", "Vos fournisseurs");
        if comptes.is_empty() {
            return Some(
                Etape::nouvelle(
                    id,
                    titre,
                    Etat::Attente,
                    "Aucun n'est connecté. Ajoutez-en un dans le tableau de bord : cette page le \
                     verra toute seule.",
                )
                .avec(Geste::TableauDeBord),
            );
        }
        let en_defaut: Vec<&str> = comptes
            .iter()
            .filter(|c| c.state == "error")
            .map(|c| c.detail.as_str())
            .collect();
        let bons = comptes.len() - en_defaut.len();
        Some(if en_defaut.is_empty() {
            let tous: Vec<String> = comptes
                .iter()
                .map(|c| format!("{} : {}", c.label, c.detail.trim_end_matches('.')))
                .collect();
            Etape::nouvelle(id, titre, Etat::Ok, format!("{}.", tous.join(" · ")))
        } else {
            // Un compte en défaut n'arrête pas les autres.
            let etat = if bons == 0 { Etat::Erreur } else { Etat::Ok };
            Etape::nouvelle(id, titre, etat, en_defaut.join(" ")).avec(Geste::TableauDeBord)
        })
    }

    /// Les modèles à proposer pour converser, et les gratuits.
    fn comptage(&self) -> (usize, usize) {
        let Some(c) = self.catalogue else {
            return (0, 0);
        };
        let bons = c.models.iter().filter(|m| m.pour_le_chat());
        bons.fold((0, 0), |(n, g), m| {
            (n + 1, g + usize::from(m.prompt_price_per_m == Some(0.0)))
        })
    }

    fn modeles(&self) -> Etape {
        let (id, titre) = ("modeles", "Modèles");
        let (n, gratuits) = self.comptage();
        let en_attente = self.catalogue.map_or(0, |c| c.en_attente);
        let compte = format!(
            "{n} modèle{} utilisable{}, dont {gratuits} gratuit{}",
            pluriel(n),
            pluriel(n),
            pluriel(gratuits)
        );
        if en_attente > 0 {
            // La liste sert déjà : la vérification la resserre en route. Pas
            // encore « utilisables » : ils n'ont pas tous répondu.
            return Etape::nouvelle(
                id,
                titre,
                Etat::EnCours,
                format!(
                    "Vérification en cours : {en_attente} encore à essayer. Vous pouvez déjà \
                     choisir parmi {n}."
                ),
            );
        }
        if n == 0 {
            return Etape::nouvelle(id, titre, Etat::EnCours, "Lecture de la liste…");
        }
        Etape::nouvelle(id, titre, Etat::Ok, format!("{compte}."))
    }
}

fn pluriel(n: usize) -> &'static str {
    if n > 1 {
        "s"
    } else {
        ""
    }
}

/// Les dernières lignes d'un journal du dossier de la passerelle.
fn queue_du_journal(dir: &Path, nom: &str) -> Option<String> {
    let octets = std::fs::read(dir.join(nom)).ok()?;
    let texte = pannes::fin(&String::from_utf8_lossy(&octets), 25);
    (!texte.is_empty()).then(|| format!("\n--- {nom}\n{texte}\n"))
}

/// Le texte à copier. Aucune clé n'y entre ; l'hôte masque ensuite ce qui
/// désigne la personne (dossier personnel, adresses).
fn rapport(p: &DeclaredProvider, local: &CloudLocalRuntime, dir: &Path, d: &Diagnostic) -> String {
    let mut t = format!(
        "{} ({}) — {} {}\nDossier : {}\n\n",
        p.label(),
        p.extension_name,
        std::env::consts::OS,
        std::env::consts::ARCH,
        dir.display()
    );
    for e in &d.etapes {
        let marque = match e.etat {
            Etat::Ok => "ok",
            Etat::EnCours => "en cours",
            Etat::Attente => "en attente",
            Etat::Erreur => "ERREUR",
        };
        t.push_str(&format!("[{marque}] {}", e.titre));
        if !e.detail.is_empty() {
            t.push_str(&format!(" : {}", e.detail));
        }
        t.push('\n');
    }
    for c in &d.comptes {
        t.push_str(&format!("- {} ({}) : {}\n", c.label, c.state, c.detail));
    }
    if node::necessaire(local) {
        t.push_str(&format!(
            "Node demandé : {} ; trouvé : {}\n",
            node::exigence(local, dir),
            match node::chercher(&node::exigence(local, dir)) {
                Trouve::Convient(n) => format!("{} ({})", n.version, n.programme.display()),
                Trouve::Refuse(n) => format!("{} refusé ({})", n.version, n.programme.display()),
                Trouve::Absent => "aucun".into(),
            }
        ));
    }
    if let Some(panne) = pannes::derniere(&p.id).filter(|p| !p.technique.is_empty()) {
        t.push_str(&format!("\n--- dernière panne\n{}\n", panne.technique));
    }
    for journal in [gateway::JOURNAL, gateway::JOURNAL_INSTALLATION] {
        t.extend(queue_du_journal(dir, journal));
    }
    t
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Un seul bouton à la fois : celui de la première étape qui bloque. Les
    /// suivantes attendent, même si elles avaient quelque chose à dire.
    #[test]
    fn la_premiere_etape_bloquee_porte_le_seul_geste() {
        let mut etapes = vec![
            Etape::nouvelle("a", "A", Etat::Ok, "fait"),
            Etape::nouvelle("b", "B", Etat::Erreur, "cassé").avec(Geste::Reparer),
            Etape::nouvelle("c", "C", Etat::Erreur, "aussi").avec(Geste::Demarrer),
            Etape::nouvelle("d", "D", Etat::Ok, "fait avant").avec(Geste::TableauDeBord),
        ];
        un_seul_blocage(&mut etapes);
        let gestes: Vec<_> = etapes.iter().filter_map(|e| e.geste).collect();
        assert_eq!(gestes, [Geste::Reparer]);
        assert_eq!(etapes[2].etat, Etat::Attente);
        assert_eq!(etapes[3].etat, Etat::Attente);
    }
}
