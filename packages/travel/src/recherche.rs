//! Trouver les serveurs Locaryn du même réseau, sans rien taper.
//!
//! On demande à chaque adresse des réseaux **où l'appareil se trouve** si le
//! port du service y répond. La version d'avant essayait douze réseaux devinés,
//! trois mille adresses : plus de deux minutes d'attente, pour des réseaux que
//! l'appareil n'atteint de toute façon pas.
//!
//! Aucun secret ne part d'ici : on lit seulement `/v1/info`, qui est public.
//! Le certificat n'est donc pas vérifié à cette étape ; il l'est à la connexion.

use std::net::{Ipv4Addr, SocketAddr};
use std::time::Duration;

use futures::StreamExt;
use serde::{Deserialize, Serialize};

use crate::adresse_locale::{self, Carte};

/// Le port d'un service installé sans réglage particulier.
pub const PORT_HABITUEL: u16 = 7474;

/// Connexions ouvertes en même temps : un réseau domestique d'un seul coup.
/// macOS n'accorde que 256 fichiers ouverts à une application graphique, on y
/// reste loin de la limite.
const DE_FRONT: usize = if cfg!(target_os = "macos") { 128 } else { 256 };

/// Le temps laissé à une machine pour accepter la connexion. Un premier paquet
/// perdu n'est réémis qu'au bout d'une seconde : en deçà, un PC en Wi-Fi
/// économe serait manqué une fois sur quelques-unes.
const DELAI_CONNEXION: Duration = Duration::from_secs(2);
/// Le temps laissé au service pour se présenter, une fois la connexion ouverte.
const DELAI_REPONSE: Duration = Duration::from_secs(4);

/// Au-delà, les réseaux restants sont presque toujours virtuels.
const RESEAUX_MAX: usize = 4;
/// Masque le plus large balayé en entier (1 022 adresses). Au-delà, seules les
/// 254 voisines de l'appareil sont essayées.
const MASQUE_LARGE: u8 = 22;

/// Un serveur qui a répondu.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ServeurTrouve {
    /// Le nom de la machine, quand le service le donne.
    pub name: Option<String>,
    pub url: String,
    pub ip: String,
    pub port: u16,
    pub version: Option<String>,
}

/// Les serveurs du réseau de cet appareil.
///
/// `ports` s'ajoute au port habituel : ceux des serveurs déjà connus, ou celui
/// que la personne a réglé. `ici` est le port du service de cette machine :
/// inutile de se proposer soi-même.
pub async fn chercher(ports: &[u16], ici: Option<u16>) -> Vec<ServeurTrouve> {
    let cartes = tokio::task::spawn_blocking(cartes_a_explorer)
        .await
        .unwrap_or_else(|e| {
            tracing::warn!(error = %e, "cartes réseau illisibles");
            Vec::new()
        });
    presenter(ouvertes(&cibles(&cartes, ports, ici), DELAI_CONNEXION).await).await
}

/// Le port d'une adresse de serveur, s'il y est écrit.
pub fn port_de(url: &str) -> Option<u16> {
    reqwest::Url::parse(url).ok()?.port()
}

/// Les cartes du réseau local ; à défaut, celle de la route vers Internet
/// (Android peut refuser la liste des cartes).
fn cartes_a_explorer() -> Vec<Carte> {
    let mut cartes = adresse_locale::reseau_local(&adresse_locale::cartes());
    if cartes.is_empty() {
        cartes.extend(
            adresse_locale::adresse_de_la_route()
                .filter(Ipv4Addr::is_private)
                .map(|ip| Carte {
                    noms: String::new(),
                    ip,
                    masque: 24,
                    passerelle: true,
                    wifi_ou_ethernet: false,
                }),
        );
    }
    cartes
}

/// Les adresses utilisables du réseau d'une carte.
fn voisines(carte: &Carte) -> impl Iterator<Item = Ipv4Addr> {
    let masque = if (MASQUE_LARGE..=30).contains(&carte.masque) {
        carte.masque
    } else {
        24
    };
    let taille = 1u32 << (32 - masque);
    let debut = u32::from(carte.ip) & !(taille - 1);
    (debut + 1..debut + taille - 1).map(Ipv4Addr::from)
}

/// Tout ce qu'il faut essayer, sans doublon, le réseau principal d'abord.
fn cibles(cartes: &[Carte], ports: &[u16], ici: Option<u16>) -> Vec<SocketAddr> {
    let mut tous_ports = vec![PORT_HABITUEL];
    for p in ports {
        if !tous_ports.contains(p) {
            tous_ports.push(*p);
        }
    }
    let mut vues = std::collections::HashSet::new();
    let mut liste = Vec::new();
    for carte in cartes.iter().take(RESEAUX_MAX) {
        for ip in voisines(carte) {
            let nous = cartes.iter().any(|c| c.ip == ip);
            for port in &tous_ports {
                if !(nous && ici == Some(*port)) && vues.insert((ip, *port)) {
                    liste.push(SocketAddr::from((ip, *port)));
                }
            }
        }
    }
    liste
}

/// Celles qui acceptent la connexion dans le délai.
async fn ouvertes(cibles: &[SocketAddr], delai: Duration) -> Vec<SocketAddr> {
    futures::stream::iter(cibles.iter().copied())
        .map(|adresse| async move {
            let essai = tokio::net::TcpStream::connect(adresse);
            matches!(tokio::time::timeout(delai, essai).await, Ok(Ok(_))).then_some(adresse)
        })
        .buffer_unordered(DE_FRONT)
        .filter_map(std::future::ready)
        .collect()
        .await
}

/// Demander à chacune qui elle est, et ne garder que les services Locaryn.
async fn presenter(adresses: Vec<SocketAddr>) -> Vec<ServeurTrouve> {
    let client = match reqwest::Client::builder()
        .timeout(DELAI_REPONSE)
        .danger_accept_invalid_certs(true)
        .danger_accept_invalid_hostnames(true)
        // Un proxy système n'a pas à voir passer le réseau local.
        .no_proxy()
        .build()
    {
        Ok(client) => client,
        Err(e) => {
            tracing::warn!(error = %e, "recherche de serveurs impossible");
            return Vec::new();
        }
    };
    let mut trouves: Vec<ServeurTrouve> = futures::stream::iter(adresses)
        .map(|a| se_presenter(&client, a))
        .buffer_unordered(DE_FRONT)
        .filter_map(std::future::ready)
        .collect()
        .await;
    trouves.sort_by(|a, b| (&a.name, &a.url).cmp(&(&b.name, &b.url)));
    trouves
}

async fn se_presenter(client: &reqwest::Client, adresse: SocketAddr) -> Option<ServeurTrouve> {
    let url = format!("https://{adresse}");
    let info = match client.get(format!("{url}/v1/info")).send().await {
        Ok(reponse) => reponse.json::<serde_json::Value>().await.ok()?,
        Err(e) => {
            tracing::debug!(%adresse, error = %e, "port ouvert, mais pas un service Locaryn");
            return None;
        }
    };
    if info["name"].as_str() != Some("locaryn-daemon") {
        return None;
    }
    let texte = |cle: &str| {
        info[cle]
            .as_str()
            .map(str::trim)
            .filter(|t| !t.is_empty())
            .map(str::to_string)
    };
    Some(ServeurTrouve {
        name: texte("machine"),
        url,
        ip: adresse.ip().to_string(),
        port: adresse.port(),
        version: texte("version"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn carte(ip: [u8; 4], masque: u8) -> Carte {
        Carte {
            noms: "Wi-Fi".into(),
            ip: Ipv4Addr::from(ip),
            masque,
            passerelle: true,
            wifi_ou_ethernet: true,
        }
    }

    #[test]
    fn seul_le_reseau_de_l_appareil_est_balaye() {
        let liste = cibles(&[carte([192, 168, 1, 97], 24)], &[], None);
        assert_eq!(liste.len(), 254);
        assert!(liste.contains(&SocketAddr::from(([192, 168, 1, 254], 7474))));
        assert!(!liste.contains(&SocketAddr::from(([192, 168, 0, 10], 7474))));
    }

    #[test]
    fn un_reseau_d_entreprise_reste_borne() {
        assert_eq!(voisines(&carte([10, 4, 6, 9], 22)).count(), 1022);
        // Un /16 ferait 65 534 adresses : on s'en tient aux voisines.
        assert_eq!(voisines(&carte([10, 4, 6, 9], 16)).count(), 254);
        assert_eq!(voisines(&carte([10, 4, 6, 9], 32)).count(), 254);
    }

    #[test]
    fn un_port_deja_connu_s_ajoute_sans_doublon() {
        let liste = cibles(&[carte([192, 168, 1, 97], 24)], &[7474, 17620], None);
        assert_eq!(liste.len(), 254 * 2);
    }

    #[test]
    fn le_port_se_lit_dans_l_adresse_d_un_serveur_connu() {
        assert_eq!(port_de("https://192.168.1.10:17620"), Some(17620));
        assert_eq!(port_de("https://exemple.test"), None);
        assert_eq!(port_de("pas une adresse"), None);
    }

    #[test]
    fn deux_cartes_du_meme_reseau_ne_comptent_qu_une_fois() {
        let cartes = [carte([192, 168, 1, 97], 24), carte([192, 168, 1, 40], 24)];
        assert_eq!(cibles(&cartes, &[], None).len(), 254);
    }

    #[test]
    fn le_service_d_ici_ne_se_propose_pas_lui_meme() {
        let cartes = [carte([192, 168, 1, 97], 24)];
        let nous = SocketAddr::from(([192, 168, 1, 97], 7474));
        assert!(!cibles(&cartes, &[], Some(7474)).contains(&nous));
        // Un autre service de cette machine, sur un autre port, reste visible.
        assert!(cibles(&cartes, &[], Some(17474)).contains(&nous));
    }

    #[tokio::test]
    async fn un_port_ferme_ne_repond_pas_et_un_port_ouvert_oui() {
        let ecoute = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("port libre");
        let ouvert = ecoute.local_addr().expect("adresse");
        let ferme = SocketAddr::from(([127, 0, 0, 1], 1));
        let vues = ouvertes(&[ferme, ouvert], Duration::from_millis(500)).await;
        assert_eq!(vues, vec![ouvert]);
    }

    /// Un programme qui n'est pas Locaryn tient le port : il n'est pas proposé.
    #[tokio::test]
    async fn un_autre_programme_sur_le_port_n_est_pas_propose() {
        let ecoute = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("port libre");
        let adresse = ecoute.local_addr().expect("adresse");
        let tache = tokio::spawn(async move {
            if let Ok((prise, _)) = ecoute.accept().await {
                drop(prise);
            }
        });
        assert!(presenter(vec![adresse]).await.is_empty());
        tache.await.expect("faux programme");
    }
}
