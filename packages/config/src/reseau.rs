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

/// Une adresse `http://` qui sort de cette machine : ni mot de passe ni jeton
/// n'y passent, n'importe qui sur le réseau les lirait.
pub fn en_clair_sur_le_reseau(adresse: &str) -> bool {
    let adresse = adresse.trim();
    let Some(reste) = adresse
        .get(..7)
        .filter(|debut| debut.eq_ignore_ascii_case("http://"))
        .and_then(|_| adresse.get(7..))
    else {
        return false;
    };
    // Ce qui suit un « @ » est l'hôte ; ce qui le précède, un leurre possible
    // (`http://127.0.0.1@ailleurs`).
    let autorite = reste.split(['/', '?', '#']).next().unwrap_or_default();
    let hote = autorite.rsplit('@').next().unwrap_or_default();
    let hote = match hote.strip_prefix('[') {
        Some(ipv6) => ipv6.split(']').next().unwrap_or_default(),
        None => hote.split(':').next().unwrap_or_default(),
    };
    !BOUCLE_LOCALE.iter().any(|b| b.eq_ignore_ascii_case(hote))
}

/// Rien n'écoute à cette adresse `http://127.0.0.1:port` : on le sait en
/// 150 ms. Windows retente deux secondes une connexion locale refusée ; un
/// premier message passait par quatre sondes de suite, huit secondes d'attente
/// avant même de charger le modèle. Bloquant : hors du fil asynchrone.
pub fn rien_n_ecoute(adresse: &str) -> bool {
    let Some(port) = adresse
        .trim()
        .strip_prefix("http://127.0.0.1:")
        .and_then(|reste| reste.split(['/', '?', '#']).next())
        .and_then(|port| port.parse::<u16>().ok())
    else {
        return false;
    };
    let locale = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    std::net::TcpStream::connect_timeout(&locale, std::time::Duration::from_millis(150)).is_err()
}

#[cfg(test)]
mod tests {
    use super::{completer, en_clair_sur_le_reseau, rien_n_ecoute};

    #[test]
    fn un_port_ferme_se_sait_vite_et_un_port_ouvert_repond() {
        let ecoute = std::net::TcpListener::bind("127.0.0.1:0").expect("un port libre");
        let port = ecoute.local_addr().expect("son adresse").port();
        let adresse = format!("http://127.0.0.1:{port}/v1/models");
        assert!(!rien_n_ecoute(&adresse));
        drop(ecoute);
        let debut = std::time::Instant::now();
        assert!(rien_n_ecoute(&adresse));
        assert!(debut.elapsed() < std::time::Duration::from_millis(600));
        assert!(!rien_n_ecoute("https://exemple.fr:443"), "jamais au loin");
    }

    #[test]
    fn un_mot_de_passe_ne_part_pas_en_clair_hors_de_la_machine() {
        for local in [
            "http://127.0.0.1:7474",
            "HTTP://localhost/",
            "http://[::1]:7474/v1",
            "https://192.168.1.20:7474",
        ] {
            assert!(!en_clair_sur_le_reseau(local), "{local}");
        }
        for dehors in [
            "http://192.168.1.20:7474",
            "Http://pc.local",
            "http://[fe80::1]:7474",
            "http://127.0.0.1@ailleurs.exemple",
            "http://127.0.0.1.ailleurs.exemple",
        ] {
            assert!(en_clair_sur_le_reseau(dehors), "{dehors}");
        }
    }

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
