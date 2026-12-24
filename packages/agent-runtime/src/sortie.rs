//! Lecture du texte écrit par un programme, dont l'encodage n'est pas garanti.
//!
//! Sous Windows, `cmd` et ses commandes répondent dans la page de code de la
//! console (850 en français), pas en UTF-8 : « Le chemin d'accès spécifié est
//! introuvable » arrivait au modèle avec des caractères de remplacement.

/// Le texte d'une sortie. Chaque ligne est jugée seule : une même commande
/// enchaîne souvent un programme en UTF-8 et un message du système.
pub(crate) fn texte(octets: &[u8]) -> String {
    octets
        .split_inclusive(|o| *o == b'\n')
        .map(ligne)
        .collect::<String>()
}

/// La sortie au fil de l'eau : rend ce qui se lit déjà, et garde dans `attente`
/// la fin d'un caractère coupé entre deux lectures.
pub(crate) fn au_fil(attente: &mut Vec<u8>) -> String {
    let complet = match std::str::from_utf8(attente) {
        Err(e) if e.error_len().is_none() => e.valid_up_to(),
        _ => attente.len(),
    };
    let reste = attente.split_off(complet);
    texte(&std::mem::replace(attente, reste))
}

fn ligne(octets: &[u8]) -> String {
    match std::str::from_utf8(octets) {
        Ok(lue) => lue.to_string(),
        Err(_) => {
            page_de_code(octets).unwrap_or_else(|| String::from_utf8_lossy(octets).into_owned())
        }
    }
}

/// Les octets lus dans la page de code de la console ; `None` si Windows
/// refuse la conversion.
#[cfg(windows)]
fn page_de_code(octets: &[u8]) -> Option<String> {
    use windows_sys::Win32::Globalization::{MultiByteToWideChar, CP_OEMCP};
    let longueur = i32::try_from(octets.len()).ok()?;
    // SAFETY: le pointeur et la longueur décrivent `octets` ; une taille de
    // sortie nulle demande seulement le nombre d'unités nécessaires.
    let taille = unsafe {
        MultiByteToWideChar(
            CP_OEMCP,
            0,
            octets.as_ptr(),
            longueur,
            std::ptr::null_mut(),
            0,
        )
    };
    let mut large = vec![0u16; usize::try_from(taille).ok().filter(|t| *t > 0)?];
    // SAFETY: `large` a exactement la taille annoncée à l'appel précédent.
    let ecrits = unsafe {
        MultiByteToWideChar(
            CP_OEMCP,
            0,
            octets.as_ptr(),
            longueur,
            large.as_mut_ptr(),
            taille,
        )
    };
    let ecrits = usize::try_from(ecrits).ok().filter(|e| *e > 0)?;
    Some(String::from_utf16_lossy(&large[..ecrits]))
}

#[cfg(not(windows))]
fn page_de_code(_octets: &[u8]) -> Option<String> {
    None
}

#[cfg(test)]
mod tests {
    use super::{au_fil, texte};

    #[test]
    fn un_caractere_coupe_attend_la_lecture_suivante() {
        let mut attente = b"caf\xC3".to_vec();
        assert_eq!(au_fil(&mut attente), "caf");
        attente.extend_from_slice(b"\xA9 ok");
        assert_eq!(au_fil(&mut attente), "é ok");
        assert!(attente.is_empty());
    }

    #[test]
    fn l_utf8_ne_change_pas() {
        assert_eq!(texte("été\r\nréussi ✓".as_bytes()), "été\r\nréussi ✓");
    }

    #[cfg(windows)]
    #[test]
    fn une_ligne_du_systeme_garde_ses_lettres_autour_d_une_ligne_utf8() {
        let mut octets = "déjà lu\n".as_bytes().to_vec();
        octets.extend(b"chemin d'acc\x8as introuvable\n");
        let lu = texte(&octets);
        assert!(lu.starts_with("déjà lu\nchemin d'acc"), "{lu}");
        assert!(!lu.contains('\u{FFFD}'), "{lu}");
    }
}
