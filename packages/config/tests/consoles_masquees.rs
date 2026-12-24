//! Aucun programme lancé par Locaryn ou par un morph n'ouvre de fenêtre noire.
//!
//! Lecture des sources, pas exécution : le défaut ne se voit que sous Windows,
//! une demi-seconde, et se relève à la main avec
//! `scripts/windows/traquer-consoles.ps1`. Deux erreurs l'ont produit :
//!
//! - un lancement sans drapeau ;
//! - `DETACHED_PROCESS` (0x8) à côté de `CREATE_NO_WINDOW`. Windows ignore
//!   alors le second : l'enfant n'a aucune console, et chaque programme qu'il
//!   lance à son tour ouvre la sienne.
//!
//! Une fenêtre voulue (ouvrir un terminal pour la personne) se déclare dans la
//! fonction par un commentaire contenant `console voulue` ou `terminal visible`.

use std::path::{Path, PathBuf};

/// Ce qui masque la console d'une commande, ou la confie à qui le fait.
const MASQUES: &[&str] = &[
    "hide_console(",
    "hide_std_console(",
    "hide_tokio_console(",
    "sans_console(",
    "sans_console_tokio(",
    "masquer_console(",
    "quiet(",
    "creation_flags(",
    "diffuser_processus(",
    "lancer(",
    "detacher(",
];

/// Programmes sans console sous Windows, ou qui n'y existent pas.
const SANS_OBJET: &[&str] = &[
    "explorer", "open", "xdg-open", "kill", "pkill", "sh", "/bin/sh", "ps",
];

/// Ce qui déclare une fenêtre voulue, dans la fonction ou juste au-dessus.
const EXCEPTIONS: &[&str] = &["console voulue", "terminal visible"];

fn est_voulue(texte: &str) -> bool {
    EXCEPTIONS.iter().any(|e| texte.contains(e))
}

fn racine() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .expect("racine du dépôt")
}

fn parcourir(dossier: &Path, extensions: &[&str], trouves: &mut Vec<PathBuf>) {
    const IGNORES: &[&str] = &["target", "node_modules", "dist", "gen", "tests", ".git"];
    let Ok(entrees) = std::fs::read_dir(dossier) else {
        return;
    };
    for entree in entrees.flatten() {
        let chemin = entree.path();
        let nom = entree.file_name().to_string_lossy().to_string();
        if chemin.is_dir() {
            if !IGNORES.contains(&nom.as_str()) {
                parcourir(&chemin, extensions, trouves);
            }
        } else if extensions
            .iter()
            .any(|e| chemin.extension().is_some_and(|x| x == *e))
        {
            trouves.push(chemin);
        }
    }
}

/// Le socle, et les morphs présents sur ce poste (`plugins/` n'en a aucun sur
/// une copie fraîche du dépôt).
fn sources(extensions: &[&str]) -> Vec<(PathBuf, String)> {
    let mut fichiers = Vec::new();
    for dossier in ["apps", "packages", "services", "plugins"] {
        parcourir(&racine().join(dossier), extensions, &mut fichiers);
    }
    fichiers
        .into_iter()
        .map(|f| {
            let texte = std::fs::read_to_string(&f).unwrap_or_else(|e| panic!("{f:?} : {e}"));
            (f, texte.replace("\r\n", "\n"))
        })
        .collect()
}

fn retrait(ligne: &str) -> usize {
    ligne.len() - ligne.trim_start().len()
}

fn ouvre_une_fonction(ligne: &str) -> bool {
    let l = ligne.trim_start();
    let l = l.strip_prefix("pub(crate) ").unwrap_or(l);
    let l = l.strip_prefix("pub ").unwrap_or(l);
    let l = l.strip_prefix("async ").unwrap_or(l);
    l.starts_with("fn ")
}

/// Ce qui réserve la suite aux autres systèmes.
const AILLEURS: &[&str] = &[
    "#[cfg(unix)]",
    "#[cfg(not(windows))]",
    "#[cfg(target_os = \"macos\")]",
    "#[cfg(target_os = \"linux\")]",
    "#[cfg(all(unix",
    "#[cfg(not(any(target_os = \"windows\"",
];

/// Les fonctions d'un fichier formaté par rustfmt, hors modules de tests et
/// fonctions d'un autre système : leur première ligne (à partir de 1) et leur texte.
fn fonctions(texte: &str) -> Vec<(usize, String)> {
    let lignes: Vec<&str> = texte.lines().collect();
    let mut sorties = Vec::new();
    let mut i = 0;
    while i < lignes.len() {
        let l = lignes[i];
        let de_test = l.trim_start().starts_with("#[cfg(") && l.contains("test");
        let module = lignes[i + 1..]
            .iter()
            .find(|s| !s.trim_start().starts_with("#["))
            .is_some_and(|s| s.trim_start().starts_with("mod "));
        if (de_test && module) || ouvre_une_fonction(l) {
            let fin = format!("{}}}", " ".repeat(retrait(l)));
            let bout = lignes[i..]
                .iter()
                .position(|s| *s == fin)
                .map_or(lignes.len() - 1, |n| i + n);
            let ailleurs = lignes[..i]
                .iter()
                .rev()
                .take_while(|s| s.trim_start().starts_with("#["))
                .any(|s| AILLEURS.iter().any(|a| s.trim_start().starts_with(a)));
            if !de_test && !ailleurs {
                sorties.push((i + 1, lignes[i..=bout].join("\n")));
            }
            i = bout;
        }
        i += 1;
    }
    sorties
}

/// Le code d'une fonction sans ses branches réservées aux autres systèmes :
/// `else` d'un `if cfg!(windows)`, blocs `#[cfg(unix)]`, `#[cfg(not(windows))]`…
fn code_windows(fonction: &str) -> Vec<&str> {
    let mut gardees = Vec::new();
    // Retrait du bloc ignoré, et celui du dernier `if cfg!(windows)` ouvert.
    let mut ignore: Option<usize> = None;
    let mut si_windows: Option<usize> = None;
    let mut attribut = false;
    for ligne in fonction.lines() {
        let l = ligne.trim_start();
        let r = retrait(ligne);
        if let Some(bloc) = ignore {
            if r != bloc || !l.starts_with('}') {
                continue;
            }
            ignore = None;
        }
        if attribut {
            attribut = false;
            if l.ends_with('{') {
                ignore = Some(r);
            }
            continue;
        }
        attribut = AILLEURS.iter().any(|a| l.starts_with(a));
        let autre_systeme = l.contains("cfg!(target_os = \"linux\")")
            || l.contains("cfg!(target_os = \"macos\")")
            || (l == "} else {" && si_windows == Some(r));
        if autre_systeme && l.ends_with('{') {
            ignore = Some(r);
        } else if l.contains("if cfg!(windows)") || l.contains("if cfg!(target_os = \"windows\")") {
            si_windows = Some(r);
        }
        if !l.starts_with("//") {
            gardees.push(ligne);
        }
    }
    gardees
}

fn est_du_code(ligne: &str) -> bool {
    !ligne.trim_start().starts_with("//")
}

/// Un lancement qui demande un drapeau : pas un programme de [`SANS_OBJET`].
fn est_un_lancement(ligne: &str) -> bool {
    let Some((_, suite)) = ligne.split_once("Command::new(") else {
        return false;
    };
    let programme = suite.trim_start_matches('"').split('"').next();
    !(suite.starts_with('"') && programme.is_some_and(|p| SANS_OBJET.contains(&p)))
}

/// Le fichier importe-t-il la `Command` de clap ? Elle décrit une ligne de
/// commande et ne lance rien ; celle de `std` y est alors écrite en entier.
fn command_de_clap(texte: &str) -> bool {
    texte.split("use clap::").skip(1).any(|suite| {
        let import = suite.split(';').next().unwrap_or_default();
        import
            .split(|c: char| !c.is_alphanumeric())
            .any(|mot| mot == "Command")
    })
}

/// Combien de lancements d'une fonction restent sans masque.
fn lancements_nus(fonction: &str) -> usize {
    if est_voulue(fonction) {
        return 0;
    }
    let lignes = code_windows(fonction);
    // La première est la signature : `fn hide_console(` ne masque rien.
    let code = lignes.get(1..).unwrap_or_default();
    // Les branches d'un `match` s'excluent : elles comptent pour un lancement.
    let branche = |l: &str| l.contains("=> ") && est_un_lancement(l);
    let lances = code
        .iter()
        .enumerate()
        .filter(|(i, l)| {
            let deja_compte = *i > 0 && branche(code[i - 1]) && branche(l);
            est_un_lancement(l) && !deja_compte
        })
        .count();
    let masques = code
        .iter()
        .filter(|l| MASQUES.iter().any(|m| l.contains(m)))
        .count();
    lances.saturating_sub(masques)
}

/// Un drapeau écrit en clair qui contient `DETACHED_PROCESS`.
fn drapeau_detache(ligne: &str) -> bool {
    ligne.split("0x").skip(1).any(|suite| {
        let chiffres: String = suite
            .chars()
            .take_while(|c| c.is_ascii_hexdigit() || *c == '_')
            .filter(|c| *c != '_')
            .collect();
        // Rien d'autre que des drapeaux de création : une constante de hachage
        // n'en est pas un.
        const DRAPEAUX: u32 = 0x0900_0608;
        u32::from_str_radix(&chiffres, 16)
            .is_ok_and(|v| v & !DRAPEAUX == 0 && v & 0x0800_0000 != 0 && v & 0x8 != 0)
    })
}

#[test]
fn chaque_programme_lance_cache_sa_console() {
    let mut fautes = Vec::new();
    for (fichier, texte) in sources(&["rs"]) {
        let clap = command_de_clap(&texte);
        for (ligne, fonction) in fonctions(&texte) {
            if clap && !fonction.contains("process::Command::new(") {
                continue;
            }
            if lancements_nus(&fonction) > 0 {
                let nom = fonction.lines().next().unwrap_or_default().trim();
                fautes.push(format!("{}:{ligne} {nom}", fichier.display()));
            }
        }
    }
    assert!(
        fautes.is_empty(),
        "lancements sans console cachée (voir locaryn_config::hide_console) :\n{}",
        fautes.join("\n")
    );
}

#[test]
fn aucun_drapeau_ne_detache_de_la_console() {
    let mut fautes = Vec::new();
    for (fichier, texte) in sources(&["rs", "py"]) {
        for (i, ligne) in texte.lines().enumerate() {
            if est_du_code(ligne) && drapeau_detache(ligne) {
                fautes.push(format!("{}:{} {}", fichier.display(), i + 1, ligne.trim()));
            }
        }
    }
    assert!(
        fautes.is_empty(),
        "DETACHED_PROCESS annule CREATE_NO_WINDOW (voir HIDDEN_PROCESS_GROUP) :\n{}",
        fautes.join("\n")
    );
}

/// Node masque la console d'un enfant avec `windowsHide`, jamais par défaut.
#[test]
fn les_scripts_node_cachent_la_console_de_leurs_enfants() {
    const LANCEURS: &[&str] = &[
        "spawn(",
        "spawnSync(",
        "exec(",
        "execSync(",
        "execFile(",
        "execFileSync(",
    ];
    // Programmes qui n'existent pas sous Windows : leur appel n'a rien à cacher.
    const AILLEURS: &[&str] = &["osascript", "gnome-terminal"];
    let mut fautes = Vec::new();
    for (fichier, texte) in sources(&["mjs", "cjs", "js"]) {
        if !texte.contains("child_process") {
            continue;
        }
        let lignes: Vec<&str> = texte.lines().collect();
        for (i, ligne) in lignes.iter().enumerate() {
            let appelle = LANCEURS.iter().any(|l| {
                ligne
                    .split_once(l)
                    .is_some_and(|(avant, _)| !avant.ends_with(['.', '_']) && est_du_code(ligne))
            });
            if !appelle {
                continue;
            }
            let autour = lignes[i.saturating_sub(10)..lignes.len().min(i + 12)].join("\n");
            let suite = lignes[i..lignes.len().min(i + 12)].join("\n");
            if !suite.contains("windowsHide")
                && !est_voulue(&autour)
                && !AILLEURS.iter().any(|p| ligne.contains(p))
            {
                fautes.push(format!("{}:{} {}", fichier.display(), i + 1, ligne.trim()));
            }
        }
    }
    assert!(
        fautes.is_empty(),
        "lancements Node sans windowsHide :\n{}",
        fautes.join("\n")
    );
}

/// La garde elle-même : elle voit les deux erreurs, et rien d'autre.
#[test]
fn la_garde_reconnait_les_deux_erreurs() {
    let nue = "fn a() {\n    Command::new(\"nvidia-smi\").output();\n}";
    let cachee =
        "fn a() {\n    let mut c = Command::new(\"nvidia-smi\");\n    hide_console(&mut c);\n}";
    let voulue =
        "fn a() {\n    // console voulue : la personne l'a demandée\n    Command::new(\"cmd\");\n}";
    let unix = "fn a() {\n    Command::new(\"kill\").output();\n}";
    assert_eq!(lancements_nus(nue), 1);
    assert_eq!(lancements_nus(cachee), 0);
    assert_eq!(lancements_nus(voulue), 0);
    assert_eq!(lancements_nus(unix), 0);
    let ailleurs = "fn a() {\n    if cfg!(windows) {\n        rien();\n    } else {\n        Command::new(\"lsof\");\n    }\n}";
    assert_eq!(lancements_nus(ailleurs), 0);
    assert!(drapeau_detache("cmd.creation_flags(0x0800_0008);"));
    assert!(!drapeau_detache("cmd.creation_flags(0x0800_0200);"));
    let avec_tests = format!("{cachee}\n#[cfg(test)]\nmod tests {{\n    {nue}\n}}\n");
    assert_eq!(fonctions(&avec_tests).len(), 1);
    assert!(command_de_clap(
        "use clap::error::ErrorKind;\nuse clap::{\n    Arg, Command,\n};\n"
    ));
    assert!(!command_de_clap(
        "use clap::CommandFactory;\nuse std::process::Command;\n"
    ));
}
