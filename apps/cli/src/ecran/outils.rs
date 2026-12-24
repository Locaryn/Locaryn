//! Un appel d'outil en une ligne fine — le verbe, la cible, le résultat — et
//! dessous sa sortie : en direct pendant qu'il tourne, abrégée ensuite.
//!
//! Les verbes sont ceux des autres interfaces (`packages-ui/core/outils.ts`).

use super::direct::{fin_de, Direct};
use super::style::{accent, alerte, doux, erreur, simple, style_accent, style_doux, style_erreur};
use super::texte::{
    couper_ligne, duree, envelopper, largeur, paragraphe, pluriel, propre, tronquer,
    tronquer_chemin,
};
use ratatui::text::{Line, Span};
use serde_json::Value;
use std::time::{Duration, Instant};

/// Colonne où commencent les cibles : les verbes s'alignent.
const COLONNE_CIBLE: usize = 12;
const RETRAIT: usize = 4;
/// Lignes de sortie montrées : en cours, après un succès, après un échec.
pub const EN_DIRECT: usize = 6;
const APRES_SUCCES: usize = 3;
const APRES_ECHEC: usize = 10;
const DIFF_MAX: usize = 14;
/// Un résultat plus long qu'un instant mérite sa durée.
const DUREE_A_DIRE: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Etat {
    EnCours,
    Fait,
    Rate,
    /// La personne n'a pas donné son accord : rien n'a tourné.
    Refuse,
}

/// Une commande que le modèle a laissée ouverte : elle attend ou tourne encore.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Ouverte {
    Attend,
    Tourne,
}

#[derive(Debug)]
pub struct Outil {
    pub id: String,
    pub nom: String,
    pub args: Value,
    pub etat: Etat,
    pub sortie: String,
    pub direct: Direct,
    debut: Instant,
    duree: Option<Duration>,
}

/// Le nom de l'outil sans celui du connecteur qui l'apporte.
pub fn nom_court(nom: &str) -> &str {
    nom.rsplit("__").next().unwrap_or(nom)
}

fn est_commande(nom: &str) -> bool {
    let court = nom_court(nom);
    court == "run_command"
        || ["run", "exec", "start"]
            .iter()
            .any(|f| court == *f || court.ends_with(&format!("_{f}")))
}

fn est_web(nom: &str) -> bool {
    const SIGNES: &[&str] = &[
        "web_search",
        "search_web",
        "image_search",
        "brave",
        "duckduckgo",
        "yandex",
        "serper",
        "serpapi",
        "tavily",
        "searx",
    ];
    let court = nom_court(nom).to_lowercase();
    court != "search" && SIGNES.iter().any(|s| court.contains(s))
}

/// Le verbe, pendant ou après.
pub fn verbe(nom: &str, fini: bool) -> &'static str {
    let court = nom_court(nom);
    let (pendant, apres) = match court {
        "read_file" => ("Lit", "Lu"),
        "write_file" => ("Rédige", "Rédigé"),
        "edit_file" => ("Modifie", "Modifié"),
        "search" => ("Cherche", "Cherché"),
        "list_dir" => ("Parcourt", "Parcouru"),
        "web_fetch" => ("Consulte", "Consulté"),
        "image_download" => ("Récupère", "Récupéré"),
        "ask_user" | "ask_secret" => ("Demande", "Demandé"),
        "command_session" => ("Suit", "Suivi"),
        super::equipe::OUTIL => ("Confie", "Confié"),
        _ if court.starts_with("generate_") || court.starts_with("create_") => ("Crée", "Créé"),
        _ if est_web(nom) => ("Cherche", "Cherché"),
        _ if est_commande(nom) => ("Exécute", "Exécuté"),
        _ => ("Utilise", "Utilisé"),
    };
    if fini {
        apres
    } else {
        pendant
    }
}

fn champ<'a>(args: &'a Value, cles: &[&str]) -> Option<&'a str> {
    cles.iter()
        .filter_map(|c| args[*c].as_str())
        .map(str::trim)
        .find(|v| !v.is_empty())
}

/// Sur quoi porte l'appel, sur une ligne.
pub fn cible(nom: &str, args: &Value) -> String {
    const CLES: &[&str] = &[
        "path", "query", "pattern", "url", "prompt", "question", "text", "name",
    ];
    let court = nom_court(nom);
    let objet = if court == "command_session" {
        envoi_de_session(args)
    } else if court == super::equipe::OUTIL {
        noms_des_taches(args)
    } else if est_commande(nom) {
        champ(args, &["command"]).unwrap_or_default().to_string()
    } else {
        champ(args, CLES).unwrap_or_default().to_string()
    };
    let nomme = verbe(nom, true) == "Utilisé";
    let cible = match (nomme, objet.is_empty()) {
        (true, true) | (false, true) => court.to_string(),
        (true, false) => format!("{court} · {objet}"),
        (false, false) => objet,
    };
    propre(&cible)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Le nom d'un argument, tel que la personne le lit.
fn nom_du_champ(cle: &str) -> &str {
    match cle {
        "path" => "fichier",
        "command" => "commande",
        "content" => "contenu",
        "pattern" | "query" => "recherche",
        "url" => "adresse",
        "text" => "texte",
        "taches" => "tâches",
        "options" | "choices" => "choix",
        autre => autre,
    }
}

/// Un argument en clair : une liste d'objets se lit ligne par ligne.
fn lire_l_argument(valeur: &Value) -> String {
    match valeur {
        Value::String(s) => propre(s),
        Value::Array(l) => l
            .iter()
            .map(|v| format!("\n- {}", lire_l_argument(v)))
            .collect(),
        Value::Object(o) => o
            .values()
            .map(lire_l_argument)
            .collect::<Vec<_>>()
            .join(" · "),
        autre => autre.to_string(),
    }
}

/// Les noms donnés aux sous-agents, ou à défaut leur nombre.
fn noms_des_taches(args: &Value) -> String {
    let taches = args["taches"].as_array().map_or(&[][..], Vec::as_slice);
    let noms: Vec<&str> = taches.iter().filter_map(|t| champ(t, &["nom"])).collect();
    match noms.len() == taches.len() && !noms.is_empty() {
        true => noms.join(", "),
        false => super::texte::pluriel(taches.len(), "tâche"),
    }
}

fn envoi_de_session(args: &Value) -> String {
    let session = args["session"].as_str().unwrap_or("?");
    if args["stop"] == true {
        return format!("la commande {session} : arrêt");
    }
    if let Some(texte) = champ(args, &["text"]) {
        return format!("la commande {session} : « {texte} »");
    }
    let touches: Vec<&str> = args["keys"]
        .as_array()
        .map(|t| t.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    match touches.is_empty() {
        true => format!("la commande {session}"),
        false => format!("la commande {session} : {}", touches.join(" ")),
    }
}

/// Le compte rendu d'une commande : son état, et ce qu'elle a affiché.
#[derive(Debug, PartialEq, Eq)]
pub struct Commande {
    pub code: Option<i32>,
    pub ouverte: Option<(Ouverte, String)>,
    pub texte: String,
}

/// Lire `[exit 0]`, `[waiting for input, session c1]` ou `[running, …]`.
pub fn lire_commande(sortie: &str) -> Option<Commande> {
    let (entete, suite) = sortie.split_once('\n').unwrap_or((sortie, ""));
    let entete = entete.strip_prefix('[')?.strip_suffix(']')?;
    let session = || {
        let apres = entete.split("session ").nth(1)?;
        apres.split(',').next().map(str::to_string)
    };
    let (code, ouverte) = if let Some(code) = entete.strip_prefix("exit ") {
        (code.parse().ok(), None)
    } else if entete.starts_with("waiting") {
        (None, Some((Ouverte::Attend, session()?)))
    } else if entete.starts_with("running") {
        (None, Some((Ouverte::Tourne, session()?)))
    } else {
        return None;
    };
    // Les consignes ajoutées pour le modèle ne concernent pas la personne.
    let texte = ["--- progress ---", "--- next ---"]
        .iter()
        .fold(suite, |t, marque| t.split(marque).next().unwrap_or(t));
    Some(Commande {
        code,
        ouverte,
        texte: propre(texte).trim_end().to_string(),
    })
}

fn lignes_non_vides(t: &str) -> usize {
    t.lines().filter(|l| !l.trim().is_empty()).count()
}

impl Outil {
    pub fn nouveau(id: String, nom: String, args: Value) -> Self {
        Self {
            id,
            nom,
            args,
            etat: Etat::EnCours,
            sortie: String::new(),
            direct: Direct::default(),
            debut: Instant::now(),
            duree: None,
        }
    }

    pub fn finir(&mut self, ok: bool, sortie: String) {
        self.etat = match ok {
            true => Etat::Fait,
            false if est_un_refus(&sortie) => Etat::Refuse,
            false => Etat::Rate,
        };
        self.duree = Some(self.debut.elapsed());
        self.sortie = sortie;
    }

    /// Le temps passé, en direct ou au total.
    pub fn temps(&self) -> Duration {
        self.duree.unwrap_or_else(|| self.debut.elapsed())
    }

    /// Il commence maintenant : l'attente d'un accord n'est pas du travail.
    pub fn commencer(&mut self) {
        self.debut = Instant::now();
    }

    pub fn commande(&self) -> Option<Commande> {
        let concerne = est_commande(&self.nom) || nom_court(&self.nom) == "command_session";
        concerne.then(|| lire_commande(&self.sortie)).flatten()
    }

    /// Ce que l'appel a donné, en deux mots.
    pub fn resultat(&self) -> String {
        let n = |cle: &str| lignes_non_vides(self.args[cle].as_str().unwrap_or(""));
        if let Some(c) = self.commande() {
            return match (c.code, c.ouverte) {
                (_, Some((Ouverte::Attend, _))) => "attend une réponse".into(),
                (_, Some((Ouverte::Tourne, _))) => "continue en arrière-plan".into(),
                (Some(0) | None, None) => String::new(),
                (Some(code), None) => format!("échec, code {code}"),
            };
        }
        match self.etat {
            Etat::EnCours => return String::new(),
            Etat::Rate => return "échec".into(),
            Etat::Refuse => return "refusé".into(),
            Etat::Fait => {}
        }
        match nom_court(&self.nom) {
            "read_file" => pluriel(lignes_non_vides(&self.sortie), "ligne"),
            "write_file" => pluriel(n("content"), "ligne"),
            "edit_file" => {
                let ecarts = self.ecarts();
                let compte = |f: fn(&Ecart) -> bool| ecarts.iter().filter(|e| f(e)).count();
                let plus = compte(|e| matches!(e, Ecart::Ajoute(_)));
                let moins = compte(|e| matches!(e, Ecart::Retire(_)));
                format!("+{plus} −{moins}")
            }
            "search" | "list_dir" => pluriel(lignes_non_vides(&self.sortie), "résultat"),
            _ => {
                let t = propre(self.sortie.trim());
                let court = largeur(&t) <= 40 && !t.contains(['\n', '{', '[']);
                if court {
                    t
                } else {
                    String::new()
                }
            }
        }
    }

    /// La ligne de l'appel.
    pub fn titre(&self, colonnes: usize, point: &'static str) -> Line<'static> {
        let point = match self.etat {
            Etat::Rate => erreur("× "),
            Etat::Refuse => alerte("× "),
            Etat::Fait => accent("• "),
            Etat::EnCours => accent(format!("{point} ")),
        };
        let fini = matches!(self.etat, Etat::Fait | Etat::Rate);
        let verbe = verbe(&self.nom, fini);
        let blanc = " ".repeat(COLONNE_CIBLE.saturating_sub(2 + largeur(verbe)));
        let mut suite = Vec::new();
        let resultat = self.resultat();
        if !resultat.is_empty() {
            let style = match self.etat {
                Etat::Rate => style_erreur(),
                _ => style_doux(),
            };
            suite.push(doux("  "));
            suite.push(Span::styled(resultat, style));
        }
        if self.etat == Etat::EnCours || self.temps() >= DUREE_A_DIRE {
            suite.push(doux(format!("  {}", duree(self.temps()))));
        }
        let place = colonnes
            .saturating_sub(COLONNE_CIBLE + suite.iter().map(Span::width).sum::<usize>())
            .max(10);
        let mut ligne = vec![
            point,
            simple(verbe),
            simple(blanc),
            simple(self.cible(place)),
        ];
        ligne.extend(suite);
        couper_ligne(ligne, colonnes)
    }

    fn cible(&self, place: usize) -> String {
        let cible = cible(&self.nom, &self.args);
        if self.args["path"].is_string() {
            tronquer_chemin(&cible, place)
        } else {
            tronquer(&cible, place)
        }
    }

    /// L'appel en cours : sa ligne, et la fin de sa sortie en direct.
    pub fn en_cours(
        &self,
        colonnes: usize,
        point: &'static str,
        rangs: usize,
    ) -> Vec<Line<'static>> {
        let mut lignes = vec![self.titre(colonnes, point)];
        let (fin, avant) = self.direct.fin(rangs);
        lignes.extend(extrait(&fin, avant, colonnes, false));
        lignes
    }

    /// L'appel fini, tel qu'il reste dans l'historique.
    pub fn fini(&self, colonnes: usize) -> Vec<Line<'static>> {
        let mut lignes = vec![self.titre(colonnes, "•")];
        if nom_court(&self.nom) == "edit_file" && self.etat == Etat::Fait {
            lignes.extend(self.diff(colonnes, DIFF_MAX));
            return lignes;
        }
        let garder = match self.etat {
            Etat::Rate => APRES_ECHEC,
            _ if self.commande().is_some() => APRES_SUCCES,
            _ => 0,
        };
        let (fin, avant) = fin_de(&self.texte(), garder);
        if self.etat == Etat::Rate && self.commande().is_none() {
            // Une explication se lit en entier, une sortie de programme non.
            let replier = |l: &String| paragraphe(l, colonnes, RETRAIT, style_doux());
            lignes.extend(fin.iter().flat_map(replier));
            return lignes;
        }
        lignes.extend(extrait(&fin, avant, colonnes, garder > 0));
        lignes
    }

    /// La sortie sans son enveloppe.
    pub fn texte(&self) -> String {
        match self.commande() {
            Some(c) => c.texte,
            None => propre(&self.sortie),
        }
    }

    /// Ce que la modification a retiré puis ajouté.
    pub fn diff(&self, colonnes: usize, max: usize) -> Vec<Line<'static>> {
        lignes_de_diff(&self.ecarts(), colonnes, max)
    }

    fn ecarts(&self) -> Vec<Ecart> {
        let champ = |cle: &str| propre(self.args[cle].as_str().unwrap_or(""));
        differences(&champ("old_string"), &champ("new_string"))
    }
}

/// Le service rend au modèle un appel refusé avec cette phrase.
fn est_un_refus(sortie: &str) -> bool {
    let premiere = sortie.lines().next().unwrap_or("");
    premiere.starts_with("Tool '") && premiere.contains("' was denied")
}

/// La fin d'une sortie, grisée, avec ce qui n'est pas montré.
fn extrait(fin: &[String], avant: usize, colonnes: usize, dire: bool) -> Vec<Line<'static>> {
    let marge = " ".repeat(RETRAIT);
    let mut lignes = Vec::new();
    if avant > 0 && dire {
        let reste = format!(
            "{marge}… {} au-dessus, Ctrl+O pour tout voir",
            pluriel(avant, "ligne")
        );
        lignes.push(couper_ligne(vec![doux(reste)], colonnes));
    }
    for l in fin {
        lignes.push(couper_ligne(
            vec![simple(marge.clone()), doux(l.clone())],
            colonnes,
        ));
    }
    lignes
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Ecart {
    Pareil(String),
    Retire(String),
    Ajoute(String),
}

/// Les lignes changées, entourées d'une ligne de contexte.
pub fn differences(avant: &str, apres: &str) -> Vec<Ecart> {
    let (a, b): (Vec<&str>, Vec<&str>) = (avant.lines().collect(), apres.lines().collect());
    let tete = a.iter().zip(&b).take_while(|(x, y)| x == y).count();
    let reste = a.len().min(b.len()) - tete;
    let pied = a
        .iter()
        .rev()
        .zip(b.iter().rev())
        .take(reste)
        .take_while(|(x, y)| x == y)
        .count();
    let mut ecarts = Vec::new();
    if tete > 0 {
        ecarts.push(Ecart::Pareil(a[tete - 1].to_string()));
    }
    ecarts.extend(
        a[tete..a.len() - pied]
            .iter()
            .map(|l| Ecart::Retire(l.to_string())),
    );
    ecarts.extend(
        b[tete..b.len() - pied]
            .iter()
            .map(|l| Ecart::Ajoute(l.to_string())),
    );
    if pied > 0 {
        ecarts.push(Ecart::Pareil(a[a.len() - pied].to_string()));
    }
    ecarts
}

pub fn lignes_de_diff(ecarts: &[Ecart], colonnes: usize, max: usize) -> Vec<Line<'static>> {
    let mut lignes: Vec<Line<'static>> = ecarts
        .iter()
        .take(max)
        .map(|e| {
            let (signe, texte, style) = match e {
                Ecart::Pareil(t) => ("  ", t, style_doux()),
                Ecart::Retire(t) => ("− ", t, style_erreur()),
                Ecart::Ajoute(t) => ("+ ", t, style_accent()),
            };
            let marge = " ".repeat(RETRAIT);
            couper_ligne(
                vec![
                    simple(marge),
                    Span::styled(format!("{signe}{texte}"), style),
                ],
                colonnes,
            )
        })
        .collect();
    if ecarts.len() > max {
        let reste = pluriel(ecarts.len() - max, "ligne");
        lignes.push(Line::from(doux(format!(
            "    … {reste} de plus, Ctrl+O pour tout voir"
        ))));
    }
    lignes
}

/// Tout ce qu'on sait d'un appel, pour la vue détaillée.
pub fn detail(outil: &Outil, colonnes: usize) -> Vec<Line<'static>> {
    let mut lignes = Vec::new();
    let marge = [simple("  ")];
    if let Some(arguments) = outil.args.as_object() {
        for (cle, valeur) in arguments {
            let montre_par_le_diff = nom_court(&outil.nom) == "edit_file"
                && ["old_string", "new_string"].contains(&cle.as_str());
            if montre_par_le_diff {
                continue;
            }
            let texte = [
                doux(format!("{}  ", nom_du_champ(cle))),
                simple(lire_l_argument(valeur)),
            ];
            lignes.extend(envelopper(&texte, colonnes, marge.to_vec(), &marge));
        }
    }
    if nom_court(&outil.nom) == "edit_file" {
        lignes.extend(outil.diff(colonnes, usize::MAX));
    }
    lignes.push(Line::default());
    let sortie = match outil.etat {
        Etat::EnCours => outil.direct.texte(),
        _ => outil.texte(),
    };
    if sortie.trim().is_empty() {
        let mot = if outil.etat == Etat::EnCours {
            "Rien encore."
        } else {
            "Aucune sortie."
        };
        lignes.push(Line::from(doux(format!("  {mot}"))));
    }
    for l in sortie.lines() {
        lignes.extend(envelopper(
            &[simple(l.to_string())],
            colonnes,
            marge.to_vec(),
            &marge,
        ));
    }
    lignes
}

/// Un avertissement du service, sur autant de lignes qu'il faut.
pub fn avis(texte: &str, grave: bool, colonnes: usize) -> Vec<Line<'static>> {
    let signe = if grave { erreur("× ") } else { alerte("! ") };
    envelopper(
        &[simple(propre(texte.trim()))],
        colonnes,
        vec![signe],
        &[simple("  ")],
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn fini(nom: &str, args: Value, ok: bool, sortie: &str) -> Vec<String> {
        let mut o = Outil::nouveau("1".into(), nom.into(), args);
        o.finir(ok, sortie.into());
        o.fini(60).iter().map(|l| l.to_string()).collect()
    }

    #[test]
    fn un_outil_tient_en_une_ligne_alignee() {
        assert_eq!(
            fini("read_file", json!({"path":"src/a.rs"}), true, "a\nb\n"),
            ["• Lu        src/a.rs  2 lignes"]
        );
        assert_eq!(
            fini(
                "connecteur__ouvrir_page",
                json!({"url":"http://a.fr"}),
                true,
                "{}"
            ),
            ["• Utilisé   ouvrir_page · http://a.fr"]
        );
    }

    #[test]
    fn une_commande_ratee_montre_son_erreur_et_son_code() {
        let l = fini(
            "run_command",
            json!({"command":"cargo\n  build"}),
            false,
            "[exit 101]\n\u{1b}[31merror\u{1b}[0m: raté\n--- next ---\npour le modèle",
        );
        assert_eq!(
            l,
            [
                "× Exécuté   cargo build  échec, code 101",
                "    error: raté"
            ]
        );
    }

    #[test]
    fn un_appel_refuse_ne_passe_pas_pour_un_echec() {
        let refus = "Tool 'run_command' was denied by the user. vous avez refusé cet appel.";
        let l = fini("run_command", json!({"command":"rm -rf x"}), false, refus);
        assert_eq!(l, ["× Exécute   rm -rf x  refusé"]);
    }

    #[test]
    fn une_longue_sortie_ne_garde_que_sa_fin() {
        let sortie: String = (1..=50).map(|i| format!("ligne {i}\n")).collect();
        let l = fini(
            "run_command",
            json!({"command":"x"}),
            true,
            &format!("[exit 0]\n{sortie}"),
        );
        assert_eq!(l.len(), 5);
        assert!(l[1].contains("47 lignes au-dessus"));
        assert_eq!(l[4], "    ligne 50");
    }

    #[test]
    fn une_commande_laissee_ouverte_donne_sa_session() {
        let c = lire_commande("[waiting for input, session c3]\nNom ? \n--- next ---\n…");
        let c = c.expect("en-tête reconnu");
        assert_eq!(c.ouverte, Some((Ouverte::Attend, "c3".into())));
        assert_eq!(c.texte, "Nom ?");
        let c = lire_commande("[running, session c12, 60 s]\n").expect("en-tête reconnu");
        assert_eq!(c.ouverte, Some((Ouverte::Tourne, "c12".into())));
        assert_eq!(lire_commande("du texte"), None);
    }

    #[test]
    fn une_modification_montre_ses_lignes_seulement() {
        let l = fini(
            "edit_file",
            json!({"path":"a.rs","old_string":"fn a() {\n  1\n}","new_string":"fn a() {\n  2\n}"}),
            true,
            "ok",
        );
        assert_eq!(
            l,
            [
                "• Modifié   a.rs  +1 −1",
                "      fn a() {",
                "    −   1",
                "    +   2",
                "      }"
            ]
        );
    }

    #[test]
    fn la_sortie_en_direct_montre_ses_dernieres_lignes() {
        let mut o = Outil::nouveau("1".into(), "run_command".into(), json!({"command":"npm i"}));
        o.direct.ecrire("a\nb\nc\n10 %\r90 %");
        let l: Vec<String> = o
            .en_cours(60, "•", 2)
            .iter()
            .map(|l| l.to_string())
            .collect();
        assert_eq!(l, ["• Exécute   npm i  0 s", "    c", "    90 %"]);
    }

    #[test]
    fn rien_ne_depasse_a_quarante_colonnes() {
        let args = json!({"path":"un/chemin/vraiment/tres/long/vers/un/fichier/nomme.rs"});
        let mut o = Outil::nouveau("1".into(), "read_file".into(), args);
        o.finir(true, "x\n".repeat(1200));
        let l = o.titre(40, "•");
        assert!(l.width() <= 40, "{l}");
        assert!(l.to_string().contains("nomme.rs"), "{l}");
    }
}
