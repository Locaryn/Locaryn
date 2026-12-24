//! Le proxy de la machine ne concerne pas la machine elle-même.
//!
//! Une variable `HTTP_PROXY` posée par une entreprise, un VPN ou un outil de
//! développement faisait passer par le proxy jusqu'aux adresses de la boucle
//! locale : la passerelle d'un morph répondait, et l'application ne la
//! joignait jamais — sans autre message que « injoignable ».

/// Les hôtes de la boucle locale, jamais joints à travers un proxy.
const BOUCLE_LOCALE: [&str; 3] = ["127.0.0.1", "localhost", "::1"];

/// Compléter une liste `NO_PROXY` avec la boucle locale. `None` : elle y est
/// déjà, ou la liste exclut tout (`*`).
fn completer(actuelle: &str) -> Option<String> {
    let mut hotes: Vec<&str> = actuelle
        .split(',')
        .map(str::trim)
        .filter(|h| !h.is_empty())
        .collect();
    if hotes.contains(&"*") {
        return None;
    }
    let manquants: Vec<&str> = BOUCLE_LOCALE
        .into_iter()
        .filter(|b| !hotes.iter().any(|h| h.eq_ignore_ascii_case(b)))
        .collect();
    if manquants.is_empty() {
        return None;
    }
    hotes.extend(manquants);
    Some(hotes.join(","))
}

/// Écarter la boucle locale du proxy, pour ce processus et ceux qu'il lance.
///
/// À appeler au tout début du programme, avant de créer un client HTTP ou un
/// fil d'exécution : l'environnement n'est relu par personne ensuite.
pub fn ecarter_la_boucle_locale_du_proxy() {
    let actuelle = std::env::var("NO_PROXY")
        .or_else(|_| std::env::var("no_proxy"))
        .unwrap_or_default();
    if let Some(complete) = completer(&actuelle) {
        std::env::set_var("NO_PROXY", &complete);
        // Sous Unix, les deux orthographes sont deux variables, et la
        // minuscule prime chez certains programmes.
        if cfg!(not(windows)) {
            std::env::set_var("no_proxy", &complete);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::completer;

    #[test]
    fn la_boucle_locale_s_ajoute_sans_perdre_le_reste() {
        assert_eq!(completer("").as_deref(), Some("127.0.0.1,localhost,::1"));
        assert_eq!(
            completer("intranet.exemple, LOCALHOST").as_deref(),
            Some("intranet.exemple,LOCALHOST,127.0.0.1,::1")
        );
    }

    #[test]
    fn une_liste_deja_complete_ne_change_pas() {
        assert_eq!(completer("::1,localhost,127.0.0.1"), None);
        assert_eq!(completer("*"), None);
    }
}
