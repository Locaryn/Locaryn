//! L'adresse par laquelle un appareil du même réseau joint cette machine.
//!
//! Le procédé d'avant — l'adresse de la route vers Internet — tombe sur le
//! VPN dès qu'un VPN plein tunnel est actif : le QR donnait `172.16.0.42`
//! (OpenVPN), et un téléphone sur le Wi-Fi de la maison n'y arrivait jamais.
//! Les cartes de Hyper-V, WSL ou VMware ont le même défaut. On choisit donc
//! parmi les cartes de la machine celle du vrai réseau local : adresse
//! privée, passerelle, Wi-Fi ou Ethernet, et rien de virtuel.

use std::net::Ipv4Addr;
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Ce qui compte d'une carte réseau pour ce choix.
#[derive(Debug, Clone)]
pub struct Carte {
    /// Nom, nom lisible et description, mis bout à bout.
    pub noms: String,
    pub ip: Ipv4Addr,
    /// Longueur du masque : 24 sur une box domestique.
    pub masque: u8,
    /// Une passerelle par défaut : la carte mène quelque part.
    pub passerelle: bool,
    /// Wi-Fi ou Ethernet, d'après le système.
    pub wifi_ou_ethernet: bool,
}

/// Mots qui trahissent un tunnel : jamais le réseau local.
const TUNNELS: &[&str] = &[
    "vpn",
    "openvpn",
    "tap-",
    "tap ",
    "tun",
    "wireguard",
    "wintun",
    "tailscale",
    "zerotier",
    "hamachi",
    "bluetooth",
    "loopback",
    "utun",
];

/// Commutateurs et ponts des machines virtuelles et des conteneurs. Sans
/// passerelle, ils ne mènent qu'à elles ; avec une passerelle, c'est par eux
/// que passe le vrai réseau (commutateur Hyper-V externe, pont Linux, ou carte
/// d'une machine virtuelle elle-même).
const PONTS: &[&str] = &[
    "vethernet",
    "hyper-v",
    "wsl",
    "vmware",
    "vmnet",
    "virtualbox",
    "vboxnet",
    "docker",
    "bridge",
    "br-",
    "virbr",
    "lxdbr",
    "podman",
    "cni",
];

fn virtuelle(c: &Carte) -> bool {
    let n = c.noms.to_lowercase();
    TUNNELS.iter().any(|m| n.contains(m)) || (!c.passerelle && PONTS.iter().any(|m| n.contains(m)))
}

/// La note d'une carte, ou `None` si elle ne convient pas du tout.
fn note(c: &Carte) -> Option<u32> {
    if !c.ip.is_private() || c.ip.is_loopback() || c.ip.is_link_local() || virtuelle(c) {
        return None;
    }
    let mut n = 0;
    if c.passerelle {
        n += 8;
    }
    if c.wifi_ou_ethernet {
        n += 4;
    }
    // À égalité, les plages des box domestiques d'abord.
    n += match c.ip.octets() {
        [192, 168, ..] => 2,
        [10, ..] => 1,
        _ => 0,
    };
    Some(n)
}

/// L'adresse à donner aux autres appareils, parmi ces cartes et la route vers
/// Internet.
///
/// Une carte du réseau local avec sa passerelle passe devant tout : la route,
/// elle, suit le VPN quand il y en a un. Sans elle, la route l'emporte sur une
/// carte qui ne mène nulle part — un serveur loué n'a qu'une adresse publique,
/// à côté des ponts de ses conteneurs.
fn choisir(cartes: &[Carte], route: Option<Ipv4Addr>) -> Option<Ipv4Addr> {
    let locales = reseau_local(cartes);
    let meilleure = locales.first();
    meilleure
        .filter(|c| c.passerelle)
        .map(|c| c.ip)
        .or(route)
        .or(meilleure.map(|c| c.ip))
}

/// Les cartes du vrai réseau local, la meilleure d'abord.
pub fn reseau_local(cartes: &[Carte]) -> Vec<Carte> {
    let mut gardees: Vec<(u32, Carte)> = cartes
        .iter()
        .filter_map(|c| note(c).map(|n| (n, c.clone())))
        .collect();
    gardees.sort_by_key(|(n, _)| std::cmp::Reverse(*n));
    gardees.into_iter().map(|(_, c)| c).collect()
}

/// Les cartes actives de cette machine.
pub fn cartes() -> Vec<Carte> {
    netdev::get_interfaces()
        .into_iter()
        .filter(|i| i.is_up())
        .flat_map(|i| {
            let noms = format!(
                "{} {} {}",
                i.name,
                i.friendly_name.clone().unwrap_or_default(),
                i.description.clone().unwrap_or_default()
            );
            let passerelle = i.gateway.is_some();
            let wifi_ou_ethernet = matches!(
                i.if_type,
                netdev::interface::InterfaceType::Ethernet
                    | netdev::interface::InterfaceType::Wireless80211
            );
            i.ipv4
                .iter()
                .map(|net| Carte {
                    noms: noms.clone(),
                    ip: net.addr(),
                    masque: net.prefix_len(),
                    passerelle,
                    wifi_ou_ethernet,
                })
                .collect::<Vec<_>>()
        })
        .collect()
}

/// L'adresse de la route vers Internet. Rien ne part : « connecter » une prise
/// UDP demande seulement au système quelle carte il prendrait.
pub fn adresse_de_la_route() -> Option<Ipv4Addr> {
    let prise = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
    prise.connect("8.8.8.8:80").ok()?;
    match prise.local_addr().ok()?.ip() {
        std::net::IpAddr::V4(ip) => Some(ip),
        std::net::IpAddr::V6(_) => None,
    }
}

/// La dernière adresse choisie, la route qu'il y avait alors, et l'heure.
type Choix = (Ipv4Addr, Option<Ipv4Addr>, Instant);
static DERNIER_CHOIX: Mutex<Option<Choix>> = Mutex::new(None);
/// Combien de temps un choix tient quand la route n'a pas bougé.
const DUREE_DU_CHOIX: Duration = Duration::from_secs(30);

/// L'adresse à donner aux autres appareils (voir [`choisir`]).
///
/// Lister les cartes interroge leurs passerelles, et une passerelle muette
/// retient l'appel quelques secondes sous Windows. Les écrans la demandent en
/// boucle : le choix est donc gardé un moment, et refait dès que la route
/// change. À appeler hors d'un fil asynchrone.
pub fn adresse_a_donner() -> String {
    let route = adresse_de_la_route();
    // Un verrou empoisonné ne garde rien de faux : au pire, un choix à refaire.
    let garde = *DERNIER_CHOIX.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((ip, pour, quand)) = garde {
        if pour == route && quand.elapsed() < DUREE_DU_CHOIX {
            return ip.to_string();
        }
    }
    let ip = choisir(&cartes(), route).unwrap_or(Ipv4Addr::LOCALHOST);
    *DERNIER_CHOIX.lock().unwrap_or_else(|e| e.into_inner()) = Some((ip, route, Instant::now()));
    ip.to_string()
}

/// Le nom de cette machine, pour la reconnaître depuis un autre appareil.
///
/// Un service lancé par systemd ou launchd n'hérite pas de `HOSTNAME` : on
/// demande alors au système.
pub fn nom_machine() -> Option<String> {
    let nom = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| gethostname::gethostname().to_string_lossy().into_owned());
    Some(nom.trim().to_string()).filter(|n| !n.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn carte(noms: &str, ip: [u8; 4], passerelle: bool, wifi: bool) -> Carte {
        Carte {
            noms: noms.into(),
            ip: Ipv4Addr::from(ip),
            masque: 24,
            passerelle,
            wifi_ou_ethernet: wifi,
        }
    }

    /// Le cas du 12/11 : OpenVPN tient la route, le Wi-Fi doit gagner.
    #[test]
    fn le_wifi_passe_devant_le_vpn_et_les_cartes_virtuelles() {
        let cartes = [
            carte("OpenVPN Connect DCO Adapter", [172, 16, 0, 42], true, false),
            carte(
                "vEthernet (WSL (Hyper-V firewall))",
                [172, 24, 192, 1],
                false,
                true,
            ),
            carte(
                "VMware Network Adapter VMnet8",
                [192, 168, 233, 1],
                false,
                true,
            ),
            carte("Wi-Fi MediaTek Wi-Fi 6", [192, 168, 0, 32], true, true),
        ];
        let vpn = Some(Ipv4Addr::new(172, 16, 0, 42));
        assert_eq!(choisir(&cartes, vpn), Some(Ipv4Addr::new(192, 168, 0, 32)));
    }

    #[test]
    fn une_carte_avec_passerelle_passe_devant_une_carte_sans() {
        let cartes = [
            carte("Ethernet 2", [10, 0, 0, 5], false, true),
            carte("Ethernet", [10, 1, 0, 7], true, true),
        ];
        assert_eq!(choisir(&cartes, None), Some(Ipv4Addr::new(10, 1, 0, 7)));
    }

    #[test]
    fn rien_de_convenable_ne_rend_rien() {
        let cartes = [
            carte("Loopback", [127, 0, 0, 1], false, false),
            carte("Wi-Fi", [8, 8, 8, 8], true, true),
            carte("tailscale0", [100, 64, 0, 1], true, false),
        ];
        assert_eq!(choisir(&cartes, None), None);
    }

    /// Un serveur loué : son adresse est publique, et Docker a posé ses ponts.
    #[test]
    fn un_pont_docker_ne_prend_pas_la_place_de_l_adresse_publique() {
        let cartes = [
            carte("eth0", [203, 0, 113, 7], true, true),
            carte("br-3f2a9c1d", [172, 18, 0, 1], false, true),
            carte("virbr0", [192, 168, 122, 1], false, true),
        ];
        let publique = Some(Ipv4Addr::new(203, 0, 113, 7));
        assert_eq!(choisir(&cartes, publique), publique);
        assert!(reseau_local(&cartes).is_empty());
    }

    /// Commutateur Hyper-V externe : l'adresse du réseau est sur la carte
    /// virtuelle, et le point d'accès de Windows ne doit pas la doubler.
    #[test]
    fn un_commutateur_externe_reste_le_reseau_local() {
        let cartes = [
            carte("Microsoft Wi-Fi Direct", [192, 168, 137, 1], false, true),
            carte("vEthernet (Externe)", [192, 168, 1, 20], true, true),
        ];
        assert_eq!(choisir(&cartes, None), Some(Ipv4Addr::new(192, 168, 1, 20)));
    }

    #[test]
    fn un_reseau_sans_internet_donne_quand_meme_son_adresse() {
        let cartes = [carte("Ethernet", [192, 168, 50, 4], false, true)];
        assert_eq!(choisir(&cartes, None), Some(Ipv4Addr::new(192, 168, 50, 4)));
    }
}
