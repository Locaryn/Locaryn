//! Les touches nommées, traduites en ce qu'un terminal envoie au programme.

/// Les octets d'une touche. `application` : le programme a demandé les flèches
/// sous leur autre forme (ncurses).
pub(crate) fn octets(nom: &str, application: bool) -> Option<Vec<u8>> {
    let nom = nom.trim().to_lowercase().replace([' ', '-', '_'], "+");
    if let Some(lettre) = nom.strip_prefix("ctrl+").or(nom.strip_prefix("control+")) {
        return controle(lettre);
    }
    let fleche = |l: char| {
        let intro = if application { 'O' } else { '[' };
        Some(format!("\u{1b}{intro}{l}").into_bytes())
    };
    let fixe: &[u8] = match nom.as_str() {
        "up" | "haut" => return fleche('A'),
        "down" | "bas" => return fleche('B'),
        "right" | "droite" => return fleche('C'),
        "left" | "gauche" => return fleche('D'),
        "home" => return fleche('H'),
        "end" => return fleche('F'),
        "enter" | "return" | "entrée" | "entree" => b"\r",
        "tab" => b"\t",
        "shift+tab" => b"\x1b[Z",
        "space" | "espace" => b" ",
        "esc" | "escape" | "échap" | "echap" => b"\x1b",
        "backspace" => b"\x7f",
        "delete" | "suppr" => b"\x1b[3~",
        "pageup" | "page+up" => b"\x1b[5~",
        "pagedown" | "page+down" => b"\x1b[6~",
        // Une lettre seule (« y », « q ») se tape telle quelle.
        autre if autre.chars().count() == 1 => return Some(autre.as_bytes().to_vec()),
        _ => return None,
    };
    Some(fixe.to_vec())
}

fn controle(lettre: &str) -> Option<Vec<u8>> {
    match lettre.as_bytes() {
        [l] if l.is_ascii_lowercase() => Some(vec![l & 0x1f]),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::octets;

    #[test]
    fn les_touches_deviennent_des_sequences() {
        assert_eq!(octets("Down", false).as_deref(), Some(&b"\x1b[B"[..]));
        assert_eq!(octets("down", true).as_deref(), Some(&b"\x1bOB"[..]));
        assert_eq!(octets("enter", false).as_deref(), Some(&b"\r"[..]));
        assert_eq!(octets("Page Up", false).as_deref(), Some(&b"\x1b[5~"[..]));
        assert_eq!(octets("y", false).as_deref(), Some(&b"y"[..]));
        for c in ["ctrl+c", "Ctrl-C", "ctrl_c", "control c"] {
            assert_eq!(octets(c, false).as_deref(), Some(&b"\x03"[..]), "{c}");
        }
        assert!(octets("f42", false).is_none());
    }
}
