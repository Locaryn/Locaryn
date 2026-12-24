//! Les fichiers qui portent un secret : jeton de session, secret de l'hôte,
//! clé privée. Lisibles du seul compte de la personne (et du système).
//!
//! Sous Windows, compter sur les droits hérités ne suffit pas : le dossier de
//! données peut vivre hors du profil (un autre disque), où tout compte de la
//! machine lit les fichiers. Et les marquer « lecture seule » ne protégeait
//! de rien, sinon de nous : la connexion suivante échouait en réécrivant son
//! propre jeton (« accès refusé »).

use std::io;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

/// Un numéro par écriture : deux écritures simultanées du même fichier
/// partageaient leur provisoire, et l'une posait celui que l'autre venait de
/// vider.
static NUMERO: AtomicU64 = AtomicU64::new(0);

/// Écrire (ou remplacer) un fichier que seul son propriétaire peut lire.
///
/// Le contenu passe par un fichier voisin, protégé avant de recevoir quoi que
/// ce soit, puis prend sa place d'un coup : aucun lecteur ne voit un secret
/// vide, à moitié écrit, ou un instant ouvert à tous.
pub fn ecrire(chemin: &Path, contenu: impl AsRef<[u8]>) -> io::Result<()> {
    if let Some(dossier) = chemin.parent() {
        std::fs::create_dir_all(dossier)?;
    }
    let mut nom = chemin.file_name().unwrap_or_default().to_os_string();
    let numero = NUMERO.fetch_add(1, Ordering::Relaxed);
    nom.push(format!(".{}-{numero}.tmp", std::process::id()));
    let provisoire = chemin.with_file_name(nom);
    let pose = std::fs::write(&provisoire, b"")
        .and_then(|()| restreindre(&provisoire))
        .and_then(|()| std::fs::write(&provisoire, contenu))
        .and_then(|()| lever_lecture_seule(chemin))
        .and_then(|()| std::fs::rename(&provisoire, chemin));
    if pose.is_err() {
        if let Err(e) = std::fs::remove_file(&provisoire) {
            tracing::debug!(erreur = %e, "fichier provisoire déjà parti");
        }
    }
    pose
}

/// Rendre un fichier existant à son seul propriétaire.
pub fn restreindre(chemin: &Path) -> io::Result<()> {
    imp::restreindre(chemin)
}

/// Un fichier laissé en lecture seule par une version antérieure ne se
/// remplace pas sous Windows.
fn lever_lecture_seule(chemin: &Path) -> io::Result<()> {
    let mut droits = match std::fs::metadata(chemin) {
        Ok(m) => m.permissions(),
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(e),
    };
    if cfg!(windows) && droits.readonly() {
        #[allow(clippy::permissions_set_readonly_false)]
        droits.set_readonly(false);
        std::fs::set_permissions(chemin, droits)?;
    }
    Ok(())
}

#[cfg(unix)]
mod imp {
    use std::os::unix::fs::PermissionsExt;

    pub fn restreindre(chemin: &std::path::Path) -> std::io::Result<()> {
        std::fs::set_permissions(chemin, std::fs::Permissions::from_mode(0o600))
    }
}

#[cfg(windows)]
mod imp {
    use std::io;
    use std::os::windows::ffi::OsStrExt as _;
    use std::path::Path;
    use std::ptr::{null, null_mut};
    use windows_sys::core::PWSTR;
    use windows_sys::Win32::Foundation::{CloseHandle, LocalFree, ERROR_SUCCESS, HANDLE};
    use windows_sys::Win32::Security::Authorization::{
        ConvertSidToStringSidW, ConvertStringSecurityDescriptorToSecurityDescriptorW,
        SetNamedSecurityInfoW, SDDL_REVISION_1, SE_FILE_OBJECT,
    };
    use windows_sys::Win32::Security::{
        GetSecurityDescriptorDacl, GetTokenInformation, TokenUser, ACL, DACL_SECURITY_INFORMATION,
        PROTECTED_DACL_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR, TOKEN_QUERY, TOKEN_USER,
    };
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    fn verdict(ok: i32) -> io::Result<()> {
        if ok == 0 {
            Err(io::Error::last_os_error())
        } else {
            Ok(())
        }
    }

    /// Le SID du compte qui fait tourner ce programme (`S-1-5-21-…`).
    fn sid_du_compte() -> io::Result<String> {
        let mut jeton: HANDLE = null_mut();
        // SAFETY : `jeton` reçoit un handle fermé plus bas, quoi qu'il arrive.
        verdict(unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut jeton) })?;
        let mut taille = 0u32;
        // SAFETY : premier appel sans tampon, pour la taille ; le second
        // reçoit un tampon de cette taille, aligné sur 8 octets.
        let lu = unsafe {
            GetTokenInformation(jeton, TokenUser, null_mut(), 0, &mut taille);
            let mut tampon = vec![0u64; (taille as usize).div_ceil(8).max(1)];
            verdict(GetTokenInformation(
                jeton,
                TokenUser,
                tampon.as_mut_ptr().cast(),
                taille,
                &mut taille,
            ))
            .map(|()| tampon)
        };
        // SAFETY : handle ouvert ci-dessus, fermé une seule fois.
        unsafe { CloseHandle(jeton) };
        let tampon = lu?;
        let mut texte: PWSTR = null_mut();
        // SAFETY : le tampon contient un TOKEN_USER rempli par Windows ; la
        // chaîne rendue est libérée après lecture.
        unsafe {
            let utilisateur = &*tampon.as_ptr().cast::<TOKEN_USER>();
            verdict(ConvertSidToStringSidW(utilisateur.User.Sid, &mut texte))?;
            let mut n = 0;
            while *texte.add(n) != 0 {
                n += 1;
            }
            let sid = String::from_utf16_lossy(std::slice::from_raw_parts(texte, n));
            LocalFree(texte.cast());
            Ok(sid)
        }
    }

    /// Le compte, le système et les administrateurs ; plus rien d'hérité.
    pub fn restreindre(chemin: &Path) -> io::Result<()> {
        let regles = format!("D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FA;;;{})", sid_du_compte()?);
        let regles: Vec<u16> = regles.encode_utf16().chain([0]).collect();
        let nom: Vec<u16> = chemin.as_os_str().encode_wide().chain([0]).collect();
        let mut descripteur: PSECURITY_DESCRIPTOR = null_mut();
        let mut dacl: *mut ACL = null_mut();
        let (mut presente, mut par_defaut) = (0, 0);
        // SAFETY : chaînes terminées par zéro ; `dacl` pointe dans le
        // descripteur, libéré après usage.
        unsafe {
            verdict(ConvertStringSecurityDescriptorToSecurityDescriptorW(
                regles.as_ptr(),
                SDDL_REVISION_1,
                &mut descripteur,
                null_mut(),
            ))?;
            let pose = verdict(GetSecurityDescriptorDacl(
                descripteur,
                &mut presente,
                &mut dacl,
                &mut par_defaut,
            ))
            .and_then(|()| {
                match SetNamedSecurityInfoW(
                    nom.as_ptr(),
                    SE_FILE_OBJECT,
                    DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
                    null_mut(),
                    null_mut(),
                    dacl,
                    null(),
                ) {
                    ERROR_SUCCESS => Ok(()),
                    code => Err(io::Error::from_raw_os_error(code as i32)),
                }
            });
            LocalFree(descripteur);
            pose
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dossier(nom: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("locaryn-prive-{nom}-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// Une seconde connexion réécrit le jeton de la première : c'est ce que
    /// la « lecture seule » empêchait sous Windows.
    #[test]
    fn un_secret_se_reecrit_meme_laisse_en_lecture_seule() {
        let d = dossier("reecrit");
        let f = d.join("jeton");
        std::fs::write(&f, "ancien").unwrap();
        let mut droits = std::fs::metadata(&f).unwrap().permissions();
        droits.set_readonly(true);
        std::fs::set_permissions(&f, droits).unwrap();
        ecrire(&f, "un").unwrap();
        ecrire(&f, "deux").unwrap();
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "deux");
        let restes = std::fs::read_dir(&d).unwrap().count();
        assert_eq!(restes, 1, "aucun fichier provisoire ne reste");
        std::fs::remove_dir_all(&d).unwrap();
    }

    /// Deux écritures à la fois : le fichier porte l'une ou l'autre, entière.
    #[test]
    fn des_ecritures_simultanees_ne_vident_pas_le_fichier() {
        let d = dossier("simultanees");
        let f = d.join("coffre.json");
        let contenu = |n: u8| char::from(b'a' + n).to_string().repeat(4096);
        std::thread::scope(|s| {
            for n in 0..4 {
                let f = &f;
                s.spawn(move || (0..50).for_each(|_| ecrire(f, contenu(n)).unwrap()));
            }
        });
        let lu = std::fs::read_to_string(&f).unwrap();
        assert!((0..4).any(|n| lu == contenu(n)), "{} octets", lu.len());
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 1);
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn sous_windows_rien_n_est_herite_du_dossier() {
        let d = dossier("acl");
        let f = d.join("host.token");
        ecrire(&f, "secret").unwrap();
        let sortie = crate::hide_console(std::process::Command::new("icacls").arg(&f))
            .output()
            .unwrap();
        let texte = String::from_utf8_lossy(&sortie.stdout).to_string();
        assert!(!texte.contains("(I)"), "un droit hérité reste : {texte}");
        assert_eq!(texte.matches("(F)").count(), 3, "{texte}");
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "secret");
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn sous_unix_le_proprietaire_seul_lit() {
        use std::os::unix::fs::PermissionsExt as _;
        let d = dossier("mode");
        let f = d.join("host.token");
        ecrire(&f, "secret").unwrap();
        let mode = std::fs::metadata(&f).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
        std::fs::remove_dir_all(&d).unwrap();
    }
}
