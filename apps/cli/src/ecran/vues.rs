//! Les vues plein écran : le détail des outils, ce qui tourne, une commande
//! ouverte, une autre conversation, l'aide. Échap ramène toujours à la sienne.

use super::fil::{Fil, Trace};
use super::journal::Journal;
use super::outils::{self, Outil};
use super::saisie::Saisie;
use super::style::{accent, alerte, doux, gras, simple, style_accent, style_doux};
use super::texte::{
    couper_ligne, duree, envelopper, largeur, ligne_partagee, paragraphe, propre, tronquer,
};
use super::touches::Geste;
use super::zone::Curseur;
use locaryn_sdk::conversation::CommandeOuverte;
use ratatui::text::{Line, Span};
use std::time::Duration;

/// Une chose qui tourne, telle que la liste la montre.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Activite {
    pub cle: Cle,
    pub titre: String,
    pub etat: String,
    pub depuis: Option<Duration>,
    /// Elle attend la personne.
    pub attend: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Cle {
    /// Un outil de la réponse en cours.
    Outil(String),
    Commande(String),
    Conversation(String),
    /// Rien à ouvrir : un téléchargement, une réponse.
    Simple,
}

/// Une autre conversation, suivie en direct.
pub struct Suivie {
    pub session: String,
    pub titre: String,
    pub fil: Fil,
    pub journal: Journal,
    pub lignes: Vec<Line<'static>>,
    pub finie: bool,
}

pub enum Vue {
    Aide {
        haut: usize,
    },
    /// `rang` compte depuis le plus récent.
    Details {
        rang: usize,
        haut: usize,
    },
    EnCours {
        choix: usize,
    },
    Commande {
        session: String,
        /// La ligne lancée par le modèle.
        titre: String,
        etat: Option<CommandeOuverte>,
        saisie: Saisie,
        lue: bool,
    },
    Conversation(Box<Suivie>),
}

/// Ce qu'une touche demande à l'application.
pub enum Demande {
    Rien,
    Fermer,
    Ouvrir(usize),
    EnvoyerTexte(String),
    EnvoyerTouche(&'static str),
    ArreterLaCommande,
}

/// Ce que les vues lisent de l'application.
pub struct Contenu<'a> {
    pub traces: &'a [Trace],
    pub outils: &'a [Outil],
    pub activites: &'a [Activite],
    pub point: &'static str,
}

impl Contenu<'_> {
    fn nombre(&self) -> usize {
        self.traces.len() + self.outils.len()
    }
}

/// Une page : son titre, son corps, son pied, à la taille de l'écran.
struct Page {
    titre: Line<'static>,
    corps: Vec<Line<'static>>,
    pied: &'static str,
}

impl Vue {
    pub fn details() -> Self {
        Self::Details { rang: 0, haut: 0 }
    }

    pub fn commande(session: &str, titre: String) -> Self {
        Self::Commande {
            session: session.to_string(),
            titre,
            etat: None,
            saisie: Saisie::default(),
            lue: false,
        }
    }

    pub fn geste(&mut self, g: Geste, c: &Contenu<'_>, rangs: usize) -> Demande {
        let page = rangs.saturating_sub(5).max(1);
        if matches!(g, Geste::Echap | Geste::Interrompre) {
            return Demande::Fermer;
        }
        match self {
            Self::Aide { haut } => defiler(haut, g, page),
            Self::Details { rang, haut } => match g {
                Geste::Gauche => aller(rang, haut, 1, c.nombre()),
                Geste::Droite => aller(rang, haut, -1, c.nombre()),
                Geste::Details => return Demande::Fermer,
                autre => defiler(haut, autre, page),
            },
            Self::EnCours { choix } => match g {
                Geste::EnCours => return Demande::Fermer,
                Geste::Haut => *choix = choix.saturating_sub(1),
                Geste::Bas => *choix = (*choix + 1).min(c.activites.len().saturating_sub(1)),
                Geste::Valider => return Demande::Ouvrir(*choix),
                _ => {}
            },
            Self::Commande { etat, saisie, .. } => return geste_de_commande(etat, saisie, g),
            Self::Conversation(_) => {}
        }
        Demande::Rien
    }

    /// La vue à la taille de l'écran, sa dernière ligne toujours en bas.
    pub fn lignes(
        &self,
        c: &Contenu<'_>,
        colonnes: usize,
        rangs: usize,
    ) -> (Vec<Line<'static>>, Curseur) {
        let place = rangs.saturating_sub(4).max(1);
        let mut curseur = None;
        let page = match self {
            Self::Aide { haut } => Page {
                titre: Line::from(gras("Aide")),
                corps: fenetre(super::commandes::aide(colonnes), *haut, place),
                pied: "↑ ↓ défiler · Échap revenir",
            },
            Self::Details { rang, haut } => page_de_detail(c, *rang, *haut, colonnes, place),
            Self::EnCours { choix } => page_en_cours(c, *choix, colonnes),
            Self::Commande {
                titre,
                etat,
                saisie,
                lue,
                ..
            } => {
                let quoi = gras(tronquer(titre, colonnes.saturating_sub(34)));
                let (page, ici) = match etat {
                    Some(e) => page_de_commande(quoi, e, saisie, colonnes, place),
                    None => (page_sans_commande(quoi, *lue, colonnes), None),
                };
                curseur = ici.map(|(r, col)| (r + 2, col));
                page
            }
            Self::Conversation(s) => page_de_conversation(s, c.point, colonnes, place),
        };
        (assembler(page, colonnes, place), curseur)
    }
}

fn assembler(page: Page, colonnes: usize, place: usize) -> Vec<Line<'static>> {
    let mut titre = vec![simple("  ")];
    titre.extend(page.titre.spans);
    let mut lignes = vec![couper_ligne(titre, colonnes), Line::default()];
    lignes.extend(page.corps.into_iter().take(place));
    lignes.resize(place + 2, Line::default());
    lignes.push(Line::default());
    lignes.push(couper_ligne(
        vec![doux(format!("  {}", page.pied))],
        colonnes,
    ));
    lignes
}

fn defiler(haut: &mut usize, g: Geste, page: usize) {
    *haut = match g {
        Geste::Haut => haut.saturating_sub(1),
        Geste::Bas => *haut + 1,
        Geste::PageHaut => haut.saturating_sub(page),
        Geste::PageBas => *haut + page,
        Geste::Debut => 0,
        Geste::Fin => usize::MAX / 2,
        _ => *haut,
    };
}

fn aller(rang: &mut usize, haut: &mut usize, sens: isize, nombre: usize) {
    *rang = rang
        .saturating_add_signed(sens)
        .min(nombre.saturating_sub(1));
    *haut = 0;
}

/// La portion visible, sans dépasser la fin.
fn fenetre(mut lignes: Vec<Line<'static>>, haut: usize, place: usize) -> Vec<Line<'static>> {
    let haut = haut.min(lignes.len().saturating_sub(place));
    lignes.drain(..haut);
    lignes
}

fn page_de_detail(
    c: &Contenu<'_>,
    rang: usize,
    haut: usize,
    colonnes: usize,
    place: usize,
) -> Page {
    let nombre = c.nombre();
    let pied = "← → passer de l'un à l'autre · ↑ ↓ défiler · Échap revenir";
    let Some(ici) = nombre.checked_sub(rang + 1) else {
        let note = "Aucun outil utilisé et aucune réflexion pour l'instant.";
        return Page {
            titre: Line::from(gras("Détails")),
            corps: paragraphe(note, colonnes, 2, style_doux()),
            pied,
        };
    };
    let compte = doux(format!("  {} sur {nombre}", ici + 1));
    let outil = match c.traces.get(ici) {
        Some(Trace::Reflexion(r)) => {
            let texte = propre(r.texte.trim());
            return Page {
                titre: Line::from(vec![
                    gras("Réflexion"),
                    doux(format!("  {}", duree(r.duree))),
                    compte,
                ]),
                corps: fenetre(paragraphe(&texte, colonnes, 2, style_doux()), haut, place),
                pied,
            };
        }
        Some(Trace::Outil(o)) => o.as_ref(),
        None => &c.outils[ici - c.traces.len()],
    };
    let mut titre = outil.titre(colonnes.saturating_sub(14), c.point).spans;
    titre.push(compte);
    Page {
        titre: Line::from(titre),
        corps: fenetre(outils::detail(outil, colonnes), haut, place),
        pied,
    }
}

fn page_en_cours(c: &Contenu<'_>, choix: usize, colonnes: usize) -> Page {
    let mut corps: Vec<Line<'static>> = c
        .activites
        .iter()
        .enumerate()
        .map(|(i, a)| ligne_d_activite(a, i == choix, colonnes))
        .collect();
    if corps.is_empty() {
        let note = "Rien ne tourne en ce moment. Les commandes, les téléchargements et les \
                    réponses des autres conversations apparaîtront ici.";
        corps = paragraphe(note, colonnes, 2, style_doux());
    }
    Page {
        titre: Line::from(gras("En cours")),
        corps,
        pied: "↑ ↓ choisir · Entrée ouvrir · Échap revenir",
    }
}

fn ligne_d_activite(a: &Activite, choisie: bool, colonnes: usize) -> Line<'static> {
    // Titre, état et temps se lisent toujours : le plus long cède la place.
    const TEMPS: usize = 12;
    let place = colonnes.saturating_sub(4 + 2 + TEMPS);
    let pour_l_etat = place - largeur(&a.titre).min(place / 2);
    let etat = tronquer(&a.etat, pour_l_etat);
    let titre = tronquer(&a.titre, place - largeur(&etat));
    let (signe, titre) = match choisie {
        true => (accent("  › "), Span::styled(titre, style_accent())),
        false => (simple("    "), simple(titre)),
    };
    let etat = match a.attend {
        true => alerte(format!("  {etat}")),
        false => doux(format!("  {etat}")),
    };
    let temps = a.depuis.map(|d| doux(duree(d)));
    ligne_partagee(
        vec![signe, titre, etat],
        temps.into_iter().collect(),
        colonnes,
    )
}

fn geste_de_commande(etat: &Option<CommandeOuverte>, saisie: &mut Saisie, g: Geste) -> Demande {
    let menu = etat.as_ref().is_some_and(|e| e.menu);
    saisie.masquee = etat.as_ref().is_some_and(|e| e.secret);
    match g {
        Geste::EnCours => return Demande::Fermer,
        Geste::EffacerFin => return Demande::ArreterLaCommande,
        // Dans un menu, les touches vont au programme.
        Geste::Haut if menu => return Demande::EnvoyerTouche("up"),
        Geste::Bas if menu => return Demande::EnvoyerTouche("down"),
        Geste::Gauche if menu => return Demande::EnvoyerTouche("left"),
        Geste::Droite if menu => return Demande::EnvoyerTouche("right"),
        Geste::Lettre(' ') if menu => return Demande::EnvoyerTouche("space"),
        Geste::Completer => return Demande::EnvoyerTouche("tab"),
        Geste::Valider if saisie.vide() => return Demande::EnvoyerTouche("enter"),
        Geste::Valider => return Demande::EnvoyerTexte(saisie.prendre()),
        autre => {
            saisie.geste(autre, 60);
        }
    }
    Demande::Rien
}

fn page_sans_commande(quoi: Span<'static>, lue: bool, colonnes: usize) -> Page {
    let note = match lue {
        true => "Cette commande est terminée.",
        false => "Lecture…",
    };
    Page {
        titre: Line::from(quoi),
        corps: paragraphe(note, colonnes, 2, style_doux()),
        pied: "Échap revenir",
    }
}

fn page_de_commande(
    quoi: Span<'static>,
    e: &CommandeOuverte,
    saisie: &Saisie,
    colonnes: usize,
    place: usize,
) -> (Page, Curseur) {
    let dit = match (e.state.as_str(), e.code) {
        ("waiting", _) => alerte("  attend une réponse"),
        ("exited", Some(0) | None) => doux("  terminée"),
        ("exited", Some(code)) => alerte(format!("  terminée, code {code}")),
        _ => doux("  en cours"),
    };
    let temps = doux(format!("  {}", duree(Duration::from_secs(e.seconds))));
    let rendu = saisie.rendu(colonnes.saturating_sub(4), 3);
    let marge = [simple("  ")];
    let mut corps: Vec<Line<'static>> = propre(&e.output)
        .lines()
        .flat_map(|l| envelopper(&[simple(l.to_string())], colonnes, marge.to_vec(), &marge))
        .collect();
    let vue = place.saturating_sub(rendu.lignes.len() + 1);
    corps = corps.split_off(corps.len().saturating_sub(vue));
    let titre = Line::from(vec![quoi, dit, temps]);
    if e.state == "exited" {
        let pied = "Échap revenir";
        return (Page { titre, corps, pied }, None);
    }
    corps.push(Line::default());
    let rang = corps.len() + rendu.curseur.0;
    for (i, l) in rendu.lignes.into_iter().enumerate() {
        let mut spans = vec![accent(if i == 0 { "  › " } else { "    " })];
        spans.extend(l.spans);
        corps.push(Line::from(spans));
    }
    let page = Page {
        titre,
        corps,
        pied: match e.menu {
            true => "Flèches et Entrée vont au programme · Ctrl+K l'arrête · Échap revenir",
            false => "Entrée répond au programme · Ctrl+K l'arrête · Échap revenir",
        },
    };
    (page, Some((rang, rendu.curseur.1 + 4)))
}

fn page_de_conversation(s: &Suivie, point: &'static str, colonnes: usize, place: usize) -> Page {
    let mut corps = s.lignes.clone();
    if !s.finie {
        corps.extend(s.fil.direct(colonnes, place, point));
        let temps = duree(s.fil.debut.elapsed());
        corps.push(Line::from(vec![
            accent(format!("{point} ")),
            doux(format!("{}  {temps}", s.fil.activite())),
        ]));
    }
    let trop = corps.len().saturating_sub(place);
    let etat = if s.finie {
        "  terminée"
    } else {
        "  en direct"
    };
    Page {
        titre: Line::from(vec![gras(s.titre.clone()), doux(etat)]),
        corps: corps.split_off(trop),
        pied: "Échap revenir à votre conversation",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ecran::essai::a_l_ecran;
    use serde_json::json;

    fn contenu<'a>(traces: &'a [Trace], activites: &'a [Activite]) -> Contenu<'a> {
        Contenu {
            traces,
            outils: &[],
            activites,
            point: "•",
        }
    }

    fn ecran(v: &Vue, c: &Contenu<'_>, l: u16, h: u16) -> Vec<String> {
        a_l_ecran(v.lignes(c, usize::from(l) - 1, usize::from(h)).0, l, h)
    }

    fn outil(sortie: &str) -> Trace {
        let args = json!({"command":"npm test"});
        let mut o = Outil::nouveau("1".into(), "run_command".into(), args);
        o.finir(true, format!("[exit 0]\n{sortie}"));
        Trace::Outil(Box::new(o))
    }

    #[test]
    fn le_detail_defile_et_passe_d_un_outil_a_l_autre() {
        let longue: String = (1..=100).map(|i| format!("ligne {i}\n")).collect();
        let traces = [outil("première"), outil(&longue)];
        let c = contenu(&traces, &[]);
        let mut v = Vue::details();
        let e = ecran(&v, &c, 60, 14);
        assert!(
            e[0].contains("npm test") && e[0].contains("2 sur 2"),
            "{e:#?}"
        );
        v.geste(Geste::Fin, &c, 14);
        assert!(ecran(&v, &c, 60, 14)
            .iter()
            .any(|l| l.contains("ligne 100")));
        v.geste(Geste::Gauche, &c, 14);
        assert!(ecran(&v, &c, 60, 14).iter().any(|l| l.contains("première")));
    }

    #[test]
    fn ce_qui_tourne_se_choisit_et_s_ouvre() {
        let a = |t: &str, attend| Activite {
            cle: Cle::Simple,
            titre: t.into(),
            etat: if attend {
                "attend une réponse"
            } else {
                "en cours"
            }
            .into(),
            depuis: Some(Duration::from_secs(64)),
            attend,
        };
        let activites = [a("npm init", true), a("cargo build", false)];
        let c = contenu(&[], &activites);
        let mut v = Vue::EnCours { choix: 0 };
        v.geste(Geste::Bas, &c, 20);
        let e = ecran(&v, &c, 60, 12);
        assert_eq!(
            e[2].trim_end(),
            "    npm init  attend une réponse                 1 min 04 s"
        );
        assert!(e[3].starts_with("  › cargo build"));
        assert!(matches!(
            v.geste(Geste::Valider, &c, 20),
            Demande::Ouvrir(1)
        ));
        assert!(matches!(v.geste(Geste::Echap, &c, 20), Demande::Fermer));
    }

    #[test]
    fn une_commande_recoit_du_texte_ou_des_fleches() {
        let etat = |menu| {
            Some(CommandeOuverte {
                session: "c1".into(),
                state: "waiting".into(),
                code: None,
                seconds: 3,
                question: None,
                secret: false,
                menu,
                output: "Nom du paquet ?".into(),
            })
        };
        let c = contenu(&[], &[]);
        let mut v = Vue::Commande {
            session: "c1".into(),
            titre: "npm init".into(),
            etat: etat(false),
            saisie: Saisie::default(),
            lue: true,
        };
        v.geste(Geste::Lettre('a'), &c, 20);
        assert!(ecran(&v, &c, 60, 12)
            .iter()
            .any(|l| l.trim_end() == "  › a"));
        assert!(matches!(v.geste(Geste::Valider, &c, 20), Demande::EnvoyerTexte(t) if t == "a"));
        if let Vue::Commande { etat: e, .. } = &mut v {
            *e = etat(true);
        }
        assert!(matches!(
            v.geste(Geste::Bas, &c, 20),
            Demande::EnvoyerTouche("down")
        ));
    }
}
