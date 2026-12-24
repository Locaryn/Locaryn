//! Mesurer et effacer les données de Locaryn, application fermée.
//!
//! Deux appelants : le désinstalleur Windows, dont la page de choix affiche
//! les tailles puis efface ce qui est coché, et l'écran Stockage, qui ne peut
//! pas effacer la base qu'il tient ouverte. Tous deux passent par
//! `locaryn.exe`, installé à côté de l'application.
//!
//! - `__arreter <dossier>` : arrêter les programmes installés dans ce dossier,
//!   avant de les remplacer ou de les retirer ;
//! - `__donnees-inventaire <fichier.ini>` : une section par catégorie ;
//! - `__donnees-effacer <catégories,…> [--attendre <pid>] [--relancer <exe>]`.

use locaryn_config::donnees::{self, Categorie};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

/// Temps laissé à la mesure : la page du désinstalleur attend derrière.
const DELAI_MESURE: Duration = Duration::from_secs(6);
/// Temps laissé à l'application pour se fermer.
const DELAI_FERMETURE: Duration = Duration::from_secs(30);
/// Temps laissé aux fichiers encore tenus par un processus qui se termine.
const PATIENCE: Duration = Duration::from_secs(8);

/// Traite ces commandes. `None` si ce n'en est pas une.
pub fn depuis_les_arguments() -> Option<i32> {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let resultat = match arguments.first()?.as_str() {
        "__arreter" => arreter(arguments.get(1).map(Path::new)),
        "__donnees-inventaire" => inventaire(arguments.get(1).map(Path::new)),
        "__donnees-effacer" => effacer(&arguments[1..]),
        _ => return None,
    };
    Some(match resultat {
        Ok(()) => 0,
        Err(e) => {
            eprintln!("locaryn: {e}");
            1
        }
    })
}

fn arreter(dossier: Option<&Path>) -> Result<(), String> {
    let dossier = dossier.ok_or("dossier manquant")?;
    locaryn_mcp::arbre::arreter_installation(dossier);
    Ok(())
}

// ----------------------------------------------------------------------------
// Inventaire
// ----------------------------------------------------------------------------

fn inventaire(sortie: Option<&Path>) -> Result<(), String> {
    let sortie = sortie.ok_or("fichier de sortie manquant")?;
    let elements = donnees::inventaire();
    let echeance = Instant::now() + DELAI_MESURE;
    let mesures: Vec<(Categorie, u64, bool)> = std::thread::scope(|portee| {
        let fils: Vec<_> = Categorie::TOUTES
            .into_iter()
            .map(|c| {
                let elements = &elements;
                portee.spawn(move || {
                    let (octets, complet) = donnees::taille(c, elements, echeance);
                    (c, octets, complet)
                })
            })
            .collect();
        fils.into_iter().filter_map(|f| f.join().ok()).collect()
    });

    let mut texte = String::new();
    for (categorie, octets, complet) in mesures {
        let present = elements.iter().any(|e| e.categorie == categorie);
        let dossier = elements
            .iter()
            .find(|e| e.categorie == categorie)
            .map(|e| e.chemin.display().to_string())
            .unwrap_or_default();
        texte.push_str(&format!(
            "[{}]\r\npresent={}\r\ntaille={}\r\ndossier={dossier}\r\n",
            categorie.cle(),
            u8::from(present),
            taille_lisible(octets, complet),
        ));
    }
    // NSIS lit les accents d'un .ini en UTF-16 avec marque d'ordre.
    let mut brut = vec![0xFF, 0xFE];
    brut.extend(texte.encode_utf16().flat_map(u16::to_le_bytes));
    std::fs::write(sortie, brut).map_err(|e| format!("{} : {e}", sortie.display()))
}

fn taille_lisible(octets: u64, complet: bool) -> String {
    const MO: f64 = 1_048_576.0;
    let mo = octets as f64 / MO;
    let valeur = if mo >= 1024.0 {
        format!("{:.1} Go", mo / 1024.0).replace('.', ",")
    } else if mo >= 1.0 {
        format!("{mo:.0} Mo")
    } else {
        "moins de 1 Mo".to_string()
    };
    if complet {
        valeur
    } else {
        format!("plus de {valeur}")
    }
}

// ----------------------------------------------------------------------------
// Effacement
// ----------------------------------------------------------------------------

#[derive(Debug, Default, PartialEq)]
struct Demande {
    categories: Vec<Categorie>,
    attendre: Option<u32>,
    relancer: Option<PathBuf>,
}

fn lire_demande(arguments: &[String]) -> Result<Demande, String> {
    let mut suite = arguments.iter();
    let liste = suite.next().ok_or("catégories manquantes")?;
    let mut demande = Demande::default();
    for cle in liste.split(',').filter(|c| !c.trim().is_empty()) {
        // Un nom inconnu arrête tout : mieux vaut ne rien effacer que deviner.
        let c = Categorie::depuis_cle(cle).ok_or(format!("catégorie inconnue : {cle}"))?;
        demande.categories.push(c);
    }
    while let Some(option) = suite.next() {
        let valeur = suite.next().ok_or(format!("{option} sans valeur"))?;
        match option.as_str() {
            "--attendre" => {
                demande.attendre = Some(valeur.parse().map_err(|_| "pid illisible")?);
            }
            "--relancer" => demande.relancer = Some(PathBuf::from(valeur)),
            autre => return Err(format!("option inconnue : {autre}")),
        }
    }
    Ok(demande)
}

fn effacer(arguments: &[String]) -> Result<(), String> {
    let demande = lire_demande(arguments)?;
    if let Some(pid) = demande.attendre {
        attendre_la_fin(pid)?;
    }
    // Moteurs, passerelles et serveurs de morphs peuvent survivre à
    // l'application et tenir leurs fichiers ouverts.
    for element in donnees::inventaire() {
        if demande.categories.contains(&element.categorie) {
            locaryn_mcp::arbre::liberer_dossier(&element.chemin);
        }
    }
    let bilan = donnees::effacer(&demande.categories, PATIENCE);
    let mut echecs = bilan.echecs;
    if demande.categories.contains(&Categorie::Reglages) {
        if let Err(e) = identifiants::effacer() {
            echecs.push(e);
        }
    }
    journaliser(&bilan.effaces, &echecs);
    if let Some(exe) = demande.relancer {
        let mut commande = std::process::Command::new(&exe);
        locaryn_config::hide_console(&mut commande);
        commande
            .spawn()
            .map_err(|e| format!("relance de {} : {e}", exe.display()))?;
    }
    if echecs.is_empty() {
        Ok(())
    } else {
        Err(format!("non effacé :\n{}", echecs.join("\n")))
    }
}

/// Attendre que l'application soit partie ; toujours là au bout du délai, on
/// renonce : effacer une base ouverte ne ferait que la moitié du travail.
fn attendre_la_fin(pid: u32) -> Result<(), String> {
    let fin = Instant::now() + DELAI_FERMETURE;
    while locaryn_mcp::arbre::photographier()
        .processes()
        .keys()
        .any(|p| p.as_u32() == pid)
    {
        if Instant::now() >= fin {
            return Err("l'application ne s'est pas fermée, rien n'a été effacé".into());
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    Ok(())
}

/// Le compte rendu, hors des dossiers effacés : personne ne voit la sortie
/// d'une commande lancée par un installeur.
fn journaliser(effaces: &[PathBuf], echecs: &[String]) {
    let chemin = std::env::temp_dir().join("locaryn-effacement.log");
    let ecrit = std::fs::File::create(&chemin).and_then(|mut f| {
        for e in effaces {
            writeln!(f, "effacé : {}", e.display())?;
        }
        for e in echecs {
            writeln!(f, "resté : {e}")?;
        }
        Ok(())
    });
    if let Err(e) = ecrit {
        eprintln!(
            "locaryn: compte rendu non écrit ({}) : {e}",
            chemin.display()
        );
    }
}

/// Les jetons que l'application range dans le gestionnaire d'identifiants de
/// Windows, sous le service « locaryn ».
#[cfg(windows)]
mod identifiants {
    use windows_sys::Win32::Foundation::{GetLastError, ERROR_NOT_FOUND};
    use windows_sys::Win32::Security::Credentials::{
        CredDeleteW, CredEnumerateW, CredFree, CREDENTIALW,
    };

    /// `keyring` nomme ses entrées `<clé>.<service>`.
    const SUFFIXE: &str = ".locaryn";

    pub fn effacer() -> Result<(), String> {
        if locaryn_config::profil_d_essai().is_some() {
            return Ok(());
        }
        let mut nombre = 0u32;
        let mut liste: *mut *mut CREDENTIALW = std::ptr::null_mut();
        // SAFETY : pointeurs vers des variables locales, filtre nul permis.
        let ok = unsafe { CredEnumerateW(std::ptr::null(), 0, &mut nombre, &mut liste) };
        if ok == 0 {
            // SAFETY : lecture du code d'erreur du fil courant.
            let code = unsafe { GetLastError() };
            return if code == ERROR_NOT_FOUND {
                Ok(())
            } else {
                Err(format!("identifiants Windows illisibles (code {code})"))
            };
        }
        let mut echecs = 0;
        for i in 0..nombre as usize {
            // SAFETY : `liste` porte `nombre` pointeurs valides jusqu'à CredFree.
            unsafe {
                let fiche = &**liste.add(i);
                if nom(fiche.TargetName).ends_with(SUFFIXE)
                    && CredDeleteW(fiche.TargetName, fiche.Type, 0) == 0
                {
                    echecs += 1;
                }
            }
        }
        // SAFETY : bloc rendu par CredEnumerateW, libéré une seule fois.
        unsafe { CredFree(liste as *const _) };
        if echecs == 0 {
            Ok(())
        } else {
            Err(format!("{echecs} identifiant(s) Windows non effacé(s)"))
        }
    }

    /// SAFETY : `p` est nul ou désigne une chaîne UTF-16 terminée par un zéro.
    unsafe fn nom(p: *const u16) -> String {
        if p.is_null() {
            return String::new();
        }
        let mut n = 0;
        while *p.add(n) != 0 {
            n += 1;
        }
        String::from_utf16_lossy(std::slice::from_raw_parts(p, n))
    }
}

#[cfg(not(windows))]
mod identifiants {
    /// Ailleurs, les jetons partent avec le trousseau de la session.
    pub fn effacer() -> Result<(), String> {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(liste: &[&str]) -> Vec<String> {
        liste.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn la_demande_se_lit_en_entier() {
        let d = lire_demande(&args(&[
            "reglages,modeles",
            "--attendre",
            "42",
            "--relancer",
            "C:\\L\\a.exe",
        ]))
        .unwrap();
        assert_eq!(d.categories, [Categorie::Reglages, Categorie::Modeles]);
        assert_eq!(d.attendre, Some(42));
        assert_eq!(d.relancer, Some(PathBuf::from("C:\\L\\a.exe")));
    }

    #[test]
    fn un_nom_inconnu_arrete_tout() {
        assert!(lire_demande(&args(&["reglages,tout"])).is_err());
        assert!(lire_demande(&args(&["reglages", "--forcer", "1"])).is_err());
        assert!(lire_demande(&[]).is_err());
    }

    #[test]
    fn les_tailles_se_lisent() {
        assert_eq!(taille_lisible(10, true), "moins de 1 Mo");
        assert_eq!(taille_lisible(5 * 1_048_576, true), "5 Mo");
        assert_eq!(taille_lisible(1_610_612_736, false), "plus de 1,5 Go");
    }
}
