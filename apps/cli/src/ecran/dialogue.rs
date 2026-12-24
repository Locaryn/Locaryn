//! Ce qui attend la personne : accorder un appel d'outil, ou répondre à une
//! question du modèle. Des choix numérotés, au clavier.

use super::outils::{cible, lignes_de_diff, nom_court, Ecart, Outil};
use super::saisie::Saisie;
use super::style::{accent, alerte, doux, gras, simple, style_accent, style_doux};
use super::texte::{envelopper, ligne_partagee, paragraphe, propre, tronquer_chemin};
use super::touches::Geste;
use super::zone::Curseur;
use locaryn_sdk::conversation::Question;
use ratatui::text::{Line, Span};
use serde_json::Value;

/// Lignes d'aperçu d'un appel avant de renvoyer au détail.
const APERCU_MAX: usize = 12;

/// Les réponses possibles à une demande d'accord, et ce que vaut chacune pour
/// le service : la portée « session » dure autant que lui, toutes
/// conversations confondues.
const PORTEES: [(&str, &str); 4] = [
    ("once", "Autoriser une fois"),
    (
        "session",
        "Toujours autoriser cet outil, jusqu'à l'arrêt de Locaryn",
    ),
    ("project", "Toujours autoriser cet outil dans ce projet"),
    ("always", "Toujours autoriser cet outil, partout"),
];

#[derive(Debug, Clone)]
pub struct Accord {
    pub call_id: String,
    pub tool: String,
    pub args: Value,
    pub reason: String,
    pub is_remote: bool,
    pub installation: bool,
    /// Le sous-agent qui demande ; `None` : la conversation elle-même.
    pub de: Option<String>,
}

/// Ce que la personne a décidé.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Decision {
    Accorder {
        portee: &'static str,
    },
    Refuser,
    Choisir {
        choix: Option<String>,
        texte: Option<String>,
    },
    Passer,
    /// Montrer l'appel en entier.
    Detailler,
}

pub enum Objet {
    Accord(Accord),
    Question(Question),
}

pub struct Dialogue {
    pub objet: Objet,
    choix: usize,
    /// Le champ de réponse libre.
    libre: Saisie,
}

impl Dialogue {
    pub fn accord(a: Accord) -> Self {
        Self {
            objet: Objet::Accord(a),
            choix: 0,
            libre: Saisie::default(),
        }
    }

    pub fn question(q: Question) -> Self {
        let mut libre = Saisie::default();
        libre.masquee = q.secret;
        Self {
            objet: Objet::Question(q),
            choix: 0,
            libre,
        }
    }

    fn nombre(&self) -> usize {
        match &self.objet {
            Objet::Accord(_) => PORTEES.len() + 1,
            Objet::Question(q) => q.choices.len() + usize::from(q.free_text.is_some()),
        }
    }

    /// Le curseur est dans le champ libre.
    fn ecrit(&self) -> bool {
        match &self.objet {
            Objet::Accord(_) => false,
            Objet::Question(q) => q.free_text.is_some() && self.choix == q.choices.len(),
        }
    }

    /// Une touche ; `Some` quand la personne a tranché.
    pub fn geste(&mut self, g: Geste, colonnes: usize) -> Option<Decision> {
        if g == Geste::Details {
            return matches!(self.objet, Objet::Accord(_)).then_some(Decision::Detailler);
        }
        if self.ecrit() {
            return self.geste_ecrit(g, colonnes);
        }
        match g {
            Geste::Haut => self.deplacer(-1),
            Geste::Bas | Geste::Completer => self.deplacer(1),
            Geste::Valider => return self.valider(),
            Geste::Echap => return Some(self.refus()),
            Geste::Lettre(c) => return self.lettre(c, colonnes),
            _ => {}
        }
        None
    }

    fn geste_ecrit(&mut self, g: Geste, colonnes: usize) -> Option<Decision> {
        match g {
            Geste::Valider => return self.valider(),
            Geste::Echap => return Some(self.refus()),
            // Dans une seule ligne, les flèches rejoignent les choix.
            Geste::Haut if self.nombre() > 1 => self.deplacer(-1),
            Geste::Completer => self.deplacer(1),
            autre => {
                self.libre.geste(autre, colonnes);
            }
        }
        None
    }

    fn lettre(&mut self, c: char, colonnes: usize) -> Option<Decision> {
        let chiffre = c.to_digit(10).and_then(|n| (n as usize).checked_sub(1));
        if let Some(rang) = chiffre.filter(|r| *r < self.nombre()) {
            self.choix = rang;
            return if self.ecrit() { None } else { self.valider() };
        }
        // Toute autre lettre commence une réponse libre.
        if let Objet::Question(q) = &self.objet {
            if q.free_text.is_some() && !c.is_whitespace() {
                self.choix = q.choices.len();
                self.libre.geste(Geste::Lettre(c), colonnes);
            }
        }
        None
    }

    pub fn coller(&mut self, texte: &str) {
        if self.ecrit() {
            self.libre.coller(texte);
        }
    }

    fn deplacer(&mut self, sens: isize) {
        let n = self.nombre().max(1) as isize;
        self.choix = (self.choix as isize + sens).rem_euclid(n) as usize;
    }

    fn refus(&self) -> Decision {
        match self.objet {
            Objet::Accord(_) => Decision::Refuser,
            Objet::Question(_) => Decision::Passer,
        }
    }

    fn valider(&mut self) -> Option<Decision> {
        let ecrit = self.ecrit();
        match &self.objet {
            Objet::Accord(_) => Some(match PORTEES.get(self.choix) {
                Some((portee, _)) => Decision::Accorder { portee },
                None => Decision::Refuser,
            }),
            Objet::Question(_) if ecrit => {
                let texte = self.libre.contenu();
                (!texte.trim().is_empty()).then_some(Decision::Choisir {
                    choix: None,
                    texte: Some(texte),
                })
            }
            Objet::Question(q) => q.choices.get(self.choix).map(|c| Decision::Choisir {
                choix: Some(c.id.clone()),
                texte: None,
            }),
        }
    }

    pub fn lignes(&self, colonnes: usize) -> (Vec<Line<'static>>, Curseur) {
        match &self.objet {
            Objet::Accord(a) => (self.lignes_accord(a, colonnes), None),
            Objet::Question(q) => self.lignes_question(q, colonnes),
        }
    }

    fn lignes_accord(&self, a: &Accord, colonnes: usize) -> Vec<Line<'static>> {
        let ailleurs = match (a.is_remote, a.installation) {
            (true, _) => vec![alerte("agit sur une autre machine")],
            (_, true) => vec![alerte("installe quelque chose")],
            _ => Vec::new(),
        };
        let mut titre = vec![simple("  "), gras(format!("{} ?", intitule(&a.tool)))];
        if let Some(de) = &a.de {
            titre.push(doux(format!("  pour le sous-agent {de}")));
        }
        let mut lignes = vec![ligne_partagee(titre, ailleurs, colonnes)];
        lignes.extend(apercu(a, colonnes));
        lignes.push(Line::default());
        for (i, (_, libelle)) in PORTEES.iter().enumerate() {
            lignes.push(self.ligne_de_choix(i, libelle, None));
        }
        lignes.push(self.ligne_de_choix(PORTEES.len(), "Refuser", None));
        lignes.push(aide("Entrée valide · Échap refuse · Ctrl+O montre tout"));
        lignes
    }

    fn lignes_question(&self, q: &Question, colonnes: usize) -> (Vec<Line<'static>>, Curseur) {
        let marge = [simple("  ")];
        let titre = [gras(propre(&q.title))];
        let mut lignes = envelopper(&titre, colonnes, marge.to_vec(), &marge);
        if let Some(detail) = q.detail.as_deref().filter(|d| !d.trim().is_empty()) {
            lignes.extend(paragraphe(&propre(detail), colonnes, 2, style_doux()));
        }
        lignes.push(Line::default());
        for (i, c) in q.choices.iter().enumerate() {
            lignes.push(self.ligne_de_choix(i, &propre(&c.label), c.hint.as_deref()));
        }
        let mut curseur = None;
        if let Some(invite) = &q.free_text {
            let depuis = lignes.len();
            let (champ, place) = self.champ_libre(q, invite, colonnes);
            curseur = place.map(|(r, c)| (r + depuis, c));
            lignes.extend(champ);
        }
        lignes.push(aide(match (q.secret, q.choices.is_empty()) {
            (true, _) => "Entrée envoie au programme · le modèle ne le verra pas · Échap passe",
            (_, true) => "Entrée répond · Échap laisse le modèle décider",
            _ => "Entrée répond · un chiffre choisit · Échap laisse le modèle décider",
        }));
        (lignes, curseur)
    }

    /// Le champ libre : son numéro, puis ce qui s'y écrit.
    fn champ_libre(
        &self,
        q: &Question,
        invite: &str,
        colonnes: usize,
    ) -> (Vec<Line<'static>>, Curseur) {
        let rang = q.choices.len();
        if !self.ecrit() {
            return (vec![self.ligne_de_choix(rang, &propre(invite), None)], None);
        }
        let tete = match rang {
            0 => vec![accent("  › ")],
            _ => vec![accent(format!("  › {}  ", rang + 1))],
        };
        let retrait: usize = tete.iter().map(Span::width).sum();
        let rendu = self.libre.rendu(colonnes.saturating_sub(retrait), 5);
        let lignes = rendu.lignes.into_iter().enumerate().map(|(i, l)| {
            let mut spans = if i == 0 {
                tete.clone()
            } else {
                vec![simple(" ".repeat(retrait))]
            };
            if self.libre.vide() {
                spans.push(doux(propre(invite)));
            }
            spans.extend(l.spans);
            Line::from(spans)
        });
        let (r, c) = rendu.curseur;
        (lignes.collect(), Some((r, c + retrait)))
    }

    fn ligne_de_choix(&self, rang: usize, libelle: &str, precision: Option<&str>) -> Line<'static> {
        let numero = rang + 1;
        let mut ligne = if rang == self.choix {
            vec![
                accent(format!("  › {numero}  ")),
                Span::styled(libelle.to_string(), style_accent()),
            ]
        } else {
            vec![doux(format!("    {numero}  ")), simple(libelle.to_string())]
        };
        if let Some(p) = precision.filter(|p| !p.trim().is_empty()) {
            ligne.push(doux(format!("  {}", propre(p))));
        }
        Line::from(ligne)
    }
}

fn aide(t: &str) -> Line<'static> {
    Line::from(doux(format!("  {t}")))
}

/// Ce que l'outil veut faire, en clair.
pub fn intitule(outil: &str) -> String {
    match nom_court(outil) {
        "run_command" => "Exécuter cette commande".into(),
        "command_session" => "Répondre à cette commande".into(),
        "read_file" => "Lire ce fichier".into(),
        "write_file" => "Écrire ce fichier".into(),
        "edit_file" => "Modifier ce fichier".into(),
        "search" => "Chercher dans les fichiers".into(),
        "web_search" | "image_search" => "Chercher sur le web".into(),
        "web_fetch" => "Consulter cette page".into(),
        "image_download" => "Télécharger cette image".into(),
        autre => format!("Utiliser l'outil {autre}"),
    }
}

/// Ce que l'appel fera, assez pour décider.
fn apercu(a: &Accord, colonnes: usize) -> Vec<Line<'static>> {
    let texte = |cle: &str| propre(a.args[cle].as_str().unwrap_or(""));
    let chemin = || {
        Line::from(simple(format!(
            "    {}",
            tronquer_chemin(&texte("path"), colonnes - 5)
        )))
    };
    match nom_court(&a.tool) {
        "edit_file" => {
            let outil = Outil::nouveau(String::new(), a.tool.clone(), a.args.clone());
            let mut lignes = vec![chemin()];
            lignes.extend(outil.diff(colonnes, APERCU_MAX));
            lignes
        }
        "write_file" => {
            let ajouts: Vec<Ecart> = texte("content")
                .lines()
                .map(|l| Ecart::Ajoute(l.to_string()))
                .collect();
            let mut lignes = vec![chemin()];
            lignes.extend(lignes_de_diff(&ajouts, colonnes, APERCU_MAX));
            lignes
        }
        "run_command" => borner(paragraphe(&texte("command"), colonnes, 4, style_accent())),
        _ => {
            let mut lignes = paragraphe(&cible(&a.tool, &a.args), colonnes, 4, style_accent());
            let raison = a.reason.lines().next().unwrap_or("").trim();
            if a.tool.contains("__") && !raison.is_empty() {
                lignes.extend(paragraphe(&propre(raison), colonnes, 4, style_doux()));
            }
            borner(lignes)
        }
    }
}

fn borner(mut lignes: Vec<Line<'static>>) -> Vec<Line<'static>> {
    if lignes.len() > APERCU_MAX {
        lignes.truncate(APERCU_MAX);
        lignes.push(aide("  … la suite avec Ctrl+O"));
    }
    lignes
}

#[cfg(test)]
mod tests {
    use super::*;
    use locaryn_sdk::conversation::Choix;
    use serde_json::json;

    fn accord(tool: &str, args: Value) -> Dialogue {
        Dialogue::accord(Accord {
            call_id: "1".into(),
            tool: tool.into(),
            args,
            reason: String::new(),
            is_remote: false,
            installation: false,
            de: None,
        })
    }

    fn question(choix: &[&str], libre: Option<&str>, secret: bool) -> Dialogue {
        Dialogue::question(Question {
            id: "q".into(),
            session_id: None,
            title: "Quel format ?".into(),
            detail: None,
            choices: choix
                .iter()
                .map(|c| Choix {
                    id: format!("id-{c}"),
                    label: c.to_string(),
                    hint: None,
                })
                .collect(),
            free_text: libre.map(str::to_string),
            secret,
        })
    }

    fn vu(d: &Dialogue) -> Vec<String> {
        d.lignes(60)
            .0
            .iter()
            .map(|l| l.to_string().trim_end().to_string())
            .collect()
    }

    #[test]
    fn un_chiffre_accorde_avec_sa_portee() {
        let mut d = accord("run_command", json!({"command":"rm -rf build"}));
        let l = vu(&d);
        assert_eq!(l[0], "  Exécuter cette commande ?");
        assert_eq!(l[1], "    rm -rf build");
        assert_eq!(
            d.geste(Geste::Lettre('3'), 60),
            Some(Decision::Accorder { portee: "project" })
        );
        assert_eq!(d.geste(Geste::Lettre('5'), 60), Some(Decision::Refuser));
        assert_eq!(d.geste(Geste::Lettre('9'), 60), None);
        assert_eq!(d.geste(Geste::Echap, 60), Some(Decision::Refuser));
    }

    #[test]
    fn un_accord_de_modification_montre_le_diff() {
        let args = json!({"path":"a.rs","old_string":"un","new_string":"deux"});
        let l = vu(&accord("edit_file", args));
        assert_eq!(l[1..4], ["    a.rs", "    − un", "    + deux"]);
    }

    #[test]
    fn une_question_se_repond_par_un_choix_ou_par_un_texte() {
        let mut d = question(&["JSON", "CSV"], Some("Autre format"), false);
        assert_eq!(vu(&d)[4], "    3  Autre format");
        d.geste(Geste::Bas, 60);
        let choix = Some(Decision::Choisir {
            choix: Some("id-CSV".into()),
            texte: None,
        });
        assert_eq!(d.geste(Geste::Valider, 60), choix);
        for c in "xml".chars() {
            assert_eq!(d.geste(Geste::Lettre(c), 60), None);
        }
        assert_eq!(d.lignes(60).1, Some((4, 10)));
        let libre = Some(Decision::Choisir {
            choix: None,
            texte: Some("xml".into()),
        });
        assert_eq!(d.geste(Geste::Valider, 60), libre);
    }

    #[test]
    fn un_mot_de_passe_reste_cache_et_un_champ_vide_n_envoie_rien() {
        let mut d = question(&[], Some("Mot de passe"), true);
        assert_eq!(d.geste(Geste::Valider, 60), None);
        for c in "s3cret".chars() {
            d.geste(Geste::Lettre(c), 60);
        }
        assert!(vu(&d).iter().any(|l| l.contains("••••••")));
        assert!(!vu(&d).iter().any(|l| l.contains("s3cret")));
        assert_eq!(d.geste(Geste::Echap, 60), Some(Decision::Passer));
    }
}
