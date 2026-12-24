//! La mise en route d'une passerelle, avec ses obstacles : une clé gardée
//! qu'elle refuse, un port déjà pris, un compte dont la clé est morte.
//!
//! La passerelle est jouée par un petit serveur du test, et ses commandes par
//! celles du système : ni Node, ni réseau.

use locaryn_auth::{Keychain, KeychainError};
use locaryn_cloud_providers as cloud;
use locaryn_cloud_providers::diagnostic::{Diagnostic, Etape, Etat, Geste};
use locaryn_cloud_providers::{DeclaredProvider, Host};
use locaryn_shared_types::{ExtensionEcosystem, ExtensionKind, ExtensionScope, Permission};
use locaryn_storage::repos::{NewExtension, Storage};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::sync::Mutex;

#[derive(Default)]
struct TrousseauDEssai(Mutex<HashMap<String, String>>);

impl Keychain for TrousseauDEssai {
    fn put(&self, key: &str, value: &str) -> Result<(), KeychainError> {
        self.0
            .lock()
            .expect("verrou")
            .insert(key.into(), value.into());
        Ok(())
    }
    fn get(&self, key: &str) -> Result<String, KeychainError> {
        self.0
            .lock()
            .expect("verrou")
            .get(key)
            .cloned()
            .ok_or_else(|| KeychainError::NotFound(key.to_string()))
    }
    fn delete(&self, key: &str) -> Result<(), KeychainError> {
        self.0.lock().expect("verrou").remove(key);
        Ok(())
    }
}

struct Machine {
    storage: Storage,
    data_dir: std::path::PathBuf,
    http: reqwest::Client,
    keychain: TrousseauDEssai,
}

impl Machine {
    /// Une extension active, avec la permission « shell », qui déclare une
    /// passerelle sur ce port. Ses commandes affichent un fichier préparé.
    async fn nouvelle(nom: &str, port: u16) -> (Self, DeclaredProvider) {
        let racine = std::env::temp_dir().join(format!("locaryn-mise-en-route-{nom}"));
        let _ = std::fs::remove_dir_all(&racine);
        let (paquet, data_dir) = (racine.join("morph"), racine.join("data"));
        std::fs::create_dir_all(&paquet).expect("paquet");
        std::fs::create_dir_all(&data_dir).expect("données");
        std::fs::write(paquet.join("cle.json"), r#"{"key":"cle-neuve"}"#).expect("clé");
        std::fs::write(
            paquet.join("modeles.json"),
            r#"{"models":[{"id":"f/a","free":true}],"pending":0,"connections":[
               {"id":"1","label":"Bon","state":"ok","detail":"1 modèle","models":1},
               {"id":"2","label":"Mauvais","state":"error","detail":"Mauvais refuse cette clé.","models":0}]}"#
                .replace('\n', " "),
        )
        .expect("modèles");
        let afficher = |fichier: &str| -> Vec<String> {
            let chemin = paquet.join(fichier).display().to_string();
            if cfg!(windows) {
                vec!["cmd".into(), "/C".into(), "type".into(), chemin]
            } else {
                vec!["cat".into(), chemin]
            }
        };
        let manifeste = serde_json::json!({
            "apiVersion": "0.1", "name": "morph-essai", "version": "1.0.0",
            "cloud_provider": {
                "id": format!("essai-{nom}"), "label": "Essai",
                "api_url": format!("http://127.0.0.1:{port}"),
                "local": {
                    "start": ["essai", "serve"],
                    "provision_key": { "command": afficher("cle.json"), "field": "key" },
                    "available_models": {
                        "command": afficher("modeles.json"),
                        "list": "models", "id_field": "id", "checked": true
                    }
                }
            }
        });
        std::fs::write(paquet.join("morph.json"), manifeste.to_string()).expect("manifeste");

        let pool = locaryn_storage::open(std::path::Path::new(":memory:"))
            .await
            .expect("base");
        let storage = Storage::new(pool);
        let ligne = storage
            .extensions
            .upsert(NewExtension {
                name: "morph-essai".into(),
                version: "1.0.0".into(),
                api_version: "0.1".into(),
                kind: ExtensionKind::Plugin,
                scope: ExtensionScope::User,
                ecosystem: ExtensionEcosystem::Locaryn,
                source: None,
                manifest_path: paquet.join("morph.json").display().to_string(),
                requested: vec![Permission::Shell],
            })
            .await
            .expect("extension");
        storage
            .extensions
            .set_enabled(ligne.id, true)
            .await
            .expect("activée");
        storage
            .extensions
            .set_granted(ligne.id, &[Permission::Shell])
            .await
            .expect("autorisée");
        let machine = Self {
            storage,
            data_dir,
            http: reqwest::Client::builder()
                .no_proxy()
                .build()
                .expect("client"),
            keychain: TrousseauDEssai::default(),
        };
        let p = cloud::declared(&machine.host())
            .await
            .into_iter()
            .next()
            .expect("un fournisseur");
        (machine, p)
    }

    fn host(&self) -> Host<'_> {
        Host {
            storage: &self.storage,
            data_dir: &self.data_dir,
            http: &self.http,
            keychain: &self.keychain,
        }
    }
}

/// Une passerelle qui n'ouvre sa liste qu'à la clé `cle-neuve`.
fn servir(ecoute: TcpListener) {
    std::thread::spawn(move || {
        for flux in ecoute.incoming().flatten() {
            let mut lecture = BufReader::new(flux.try_clone().expect("flux"));
            let mut autorise = false;
            let mut ligne = String::new();
            while lecture.read_line(&mut ligne).unwrap_or(0) > 2 {
                autorise |= ligne.to_ascii_lowercase().contains("bearer cle-neuve");
                ligne.clear();
            }
            let (statut, corps) = if autorise {
                ("200 OK", r#"{"data":[{"id":"f/a"},{"id":"f/b"}]}"#)
            } else {
                ("401 Unauthorized", "{}")
            };
            let mut flux = flux;
            // Un client parti avant la réponse n'est pas l'objet du test.
            let _ = write!(
                flux,
                "HTTP/1.1 {statut}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{corps}",
                corps.len()
            );
        }
    });
}

fn etape<'a>(d: &'a Diagnostic, id: &str) -> &'a Etape {
    d.etapes
        .iter()
        .find(|e| e.id == id)
        .unwrap_or_else(|| panic!("étape {id} : {:?}", d.etapes))
}

/// Les données de la passerelle effacées, sa clé gardée ne vaut plus rien :
/// elle est redemandée, et la liste s'ouvre sans que personne n'intervienne.
#[tokio::test]
async fn une_cle_perimee_se_renouvelle_et_l_etat_le_dit() {
    let ecoute = TcpListener::bind("127.0.0.1:0").expect("port");
    let port = ecoute.local_addr().expect("adresse").port();
    servir(ecoute);
    let (machine, p) = Machine::nouvelle("cle", port).await;
    let h = machine.host();
    cloud::set_key(&h, &p.id, "cle-perimee").expect("clé");

    let modeles = cloud::models(&h, &p, true).await.expect("liste");
    assert_eq!(
        cloud::stored_key(&h, &p.id).as_deref(),
        Some("cle-neuve"),
        "la clé refusée est remplacée"
    );
    let gratuit = modeles.iter().find(|m| m.id == "f/a").expect("f/a");
    assert_eq!(gratuit.prompt_price_per_m, Some(0.0), "marqué gratuit");
    assert_eq!(gratuit.available, Some(true));

    let d = cloud::diagnostic::diagnostic(&h, &p).await.expect("local");
    assert!(d.running && !d.busy);
    assert_eq!((d.modeles, d.gratuits), (1, 1), "{:?}", d.etapes);
    assert_eq!(d.comptes.len(), 2);
    // Un compte en défaut se voit et a son geste, sans arrêter les autres.
    let comptes = etape(&d, "comptes");
    assert_eq!(
        (comptes.etat, comptes.geste),
        (Etat::Ok, Some(Geste::TableauDeBord))
    );
    assert!(comptes.detail.contains("refuse cette clé"));
    assert!(!d.rapport.contains("cle-neuve") && !d.rapport.contains("cle-perimee"));
}

/// Un programme figé garde son port même quand sa file est pleine et qu'il
/// refuse toute connexion.
#[tokio::test]
async fn un_port_fige_reste_pris() {
    let ecoute = TcpListener::bind("127.0.0.1:0").expect("port");
    let adresse = ecoute.local_addr().expect("adresse");
    let (_machine, p) = Machine::nouvelle("fige", adresse.port()).await;
    let attente = std::time::Duration::from_millis(200);
    let file: Vec<_> = (0..400)
        .map_while(|_| std::net::TcpStream::connect_timeout(&adresse, attente).ok())
        .collect();
    assert!(!cloud::gateway::port_libre(&p), "{} en file", file.len());
    drop((file, ecoute));
    assert!(cloud::gateway::port_libre(&p));
}

/// Un autre programme tient le port : l'écran le nomme, on n'y touche pas, et
/// le démarrage redevient possible une fois le port rendu.
#[tokio::test]
async fn un_port_pris_se_dit_et_se_reprend() {
    // Il accepte la connexion et ne répond rien : ce n'est pas la passerelle.
    let ecoute = TcpListener::bind("127.0.0.1:0").expect("port");
    let port = ecoute.local_addr().expect("adresse").port();
    let (machine, p) = Machine::nouvelle("port", port).await;
    let h = machine.host();

    let refus = cloud::start(&h, &p).await.expect_err("port pris");
    assert!(refus.contains(&port.to_string()), "{refus}");
    if cfg!(windows) {
        assert!(refus.contains(&std::process::id().to_string()), "{refus}");
    }
    let d = cloud::diagnostic::diagnostic(&h, &p).await.expect("local");
    let bloquee = d.etapes.iter().find(|e| e.etat == Etat::Erreur);
    assert_eq!(
        bloquee.map(|e| (e.detail.as_str(), e.geste)),
        Some((refus.as_str(), Some(Geste::Demarrer))),
        "l'écran redit la panne, avec de quoi recommencer"
    );
    assert!(!d.reprise, "le port est encore pris");

    drop(ecoute);
    let d = cloud::diagnostic::diagnostic(&h, &p).await.expect("local");
    assert!(d.reprise, "le port est rendu : l'écran relance seul");
}

/// Sans la permission « shell », rien ne peut démarrer : c'est la première
/// chose dite, et le seul geste proposé.
#[tokio::test]
async fn sans_autorisation_c_est_le_premier_geste() {
    let (machine, p) = Machine::nouvelle("permission", 9).await;
    machine
        .storage
        .extensions
        .set_granted(p.extension_id, &[])
        .await
        .expect("retirée");
    let d = cloud::diagnostic::diagnostic(&machine.host(), &p)
        .await
        .expect("local");
    let gestes: Vec<_> = d.etapes.iter().filter_map(|e| e.geste).collect();
    assert_eq!(gestes, [Geste::Autoriser]);
}

/// Une passerelle que la personne lance elle-même (aucune commande déclarée) :
/// l'écran dit quoi faire, sans bouton qui échouerait à coup sûr.
#[tokio::test]
async fn sans_commande_de_demarrage_aucun_bouton() {
    let (machine, mut p) = Machine::nouvelle("a-la-main", 9).await;
    let local = p.manifest.local.as_mut().expect("local");
    local.start.clear();
    local.install_hint = Some("Lancez Essai depuis son menu.".into());
    let d = cloud::diagnostic::diagnostic(&machine.host(), &p)
        .await
        .expect("local");
    assert_eq!(d.etapes[0].detail, "Lancez Essai depuis son menu.");
    assert!(d.etapes.iter().all(|e| e.geste.is_none()));
    assert!(!d.reprise);
}

/// Un proxy déclaré dans l'environnement ne connaît pas notre boucle locale :
/// la passerelle tournait, et Locaryn la disait éteinte.
#[tokio::test]
async fn un_proxy_ne_coupe_pas_de_la_passerelle() {
    let ecoute = TcpListener::bind("127.0.0.1:0").expect("port");
    let port = ecoute.local_addr().expect("adresse").port();
    servir(ecoute);
    let (mut machine, p) = Machine::nouvelle("proxy", port).await;
    let client = || reqwest::Client::builder().build().expect("client");

    // Un proxy mort : tout ce qui y passe échoue.
    std::env::set_var("HTTP_PROXY", "http://127.0.0.1:9");
    machine.http = client();
    let avant = cloud::gateway::status(&machine.host(), &p).await.running;
    locaryn_config::reseau::ecarter_la_boucle_locale_du_proxy();
    machine.http = client();
    let apres = cloud::gateway::status(&machine.host(), &p).await.running;
    std::env::remove_var("HTTP_PROXY");
    assert_eq!((avant, apres), (false, true));
}

/// Poser Node depuis un miroir, comme sur un PC qui n'en a pas.
///
/// ```text
/// NODEJS_ORG_MIRROR=http://127.0.0.1:PORT LOCARYN_STORAGE_ROOT=<dossier d'essai> \
///     cargo test -p locaryn-cloud-providers --test mise_en_route -- --ignored --nocapture
/// ```
#[tokio::test]
#[ignore = "exige un miroir de nodejs.org (NODEJS_ORG_MIRROR) et un dossier d'essai"]
async fn node_se_pose_depuis_un_miroir() {
    use locaryn_cloud_providers::node;
    let http = reqwest::Client::new();
    let plage = ">=22.22.2 <23";
    let avancees = std::sync::atomic::AtomicU64::new(0);
    let n = node::installer(&http, plage, &|recus, _| {
        avancees.store(recus, std::sync::atomic::Ordering::Relaxed);
    })
    .await
    .expect("Node posé");
    println!("{} — {}", n.version, n.programme.display());
    assert!(n.prive && n.programme.is_file() && node::accepte(plage, &n.version));
    assert!(n.programme.starts_with(node::dossier_prive()));
    assert!(node::script_npm(&n).is_some(), "npm est livré avec");
    assert!(avancees.into_inner() > 0);
}
