import { coreMode } from "./core";

/**
 * Le lecteur de codes de l'application.
 *
 * Android nous confie les liens `locaryn://` quand l'appareil photo propose de
 * les ouvrir, mais beaucoup d'appareils photo ne montrent que les liens web et
 * restent muets sur les autres. Ce chemin-ci marche toujours.
 */

/** Refermer une caméra déjà refermée échoue sans conséquence. */
const cameraDejaFermee = (e: unknown) => console.warn("caméra déjà refermée :", e);

/** Le renoncement en cours : appelé par `annulerScan` pour régler la promesse
 *  du scan immédiatement, sans attendre que le greffon rende la main. */
let renoncer: (() => void) | null = null;

/**
 * Refermer la caméra depuis l'extérieur — le bouton « Annuler » de l'écran.
 *
 * Le greffon n'expose pas d'autre sortie que l'annulation : `scan()` rendra
 * `null`, et l'appelant traitera cela comme un renoncement.
 *
 * Refermer l'écran ne dépend pas du greffon : `renoncer` règle la promesse du
 * scan tout de suite, et `mod.cancel()` referme la caméra par-dessus. Sans
 * cela, un greffon qui ne rendrait jamais la main laisserait le cadre de visée
 * à l'écran jusqu'au délai de sécurité.
 */
export async function annulerScan(): Promise<void> {
  renoncer?.();
  renoncer = null;
  if (coreMode !== "tauri") return;
  const mod = await import("@tauri-apps/plugin-barcode-scanner");
  await mod.cancel().catch(cameraDejaFermee);
}

/**
 * Lire un QR code. Rend son contenu, ou `null` si la personne a renoncé.
 *
 * `pendant` est appelé une fois la caméra ouverte et une fois refermée : c'est
 * ce qui permet à l'écran d'afficher le cadre de visée. Sans lui, la page
 * devenait transparente pour laisser voir la caméra et plus rien n'était
 * dessiné — un écran vide, sans repère et sans moyen d'en sortir autrement
 * que par le bouton retour.
 */
export async function scan(pendant?: (ouvert: boolean) => void): Promise<string | null> {
  if (coreMode !== "tauri") {
    // Un code factice : les écrans d'après se travaillent dans un navigateur.
    // La vérification qu'il nourrit est en Rust, et testée là-bas.
    // `?code=…` en fournit un autre, par exemple la configuration d'un serveur.
    const fourni = new URLSearchParams(window.location.search).get("code");
    return fourni ?? "locaryn://travel?demo=1";
  }
  const mod = await import("@tauri-apps/plugin-barcode-scanner");

  // Sans cette demande, le scanner s'ouvrait et se refermait dans la même
  // milliseconde sur un téléphone qui n'avait jamais accordé l'appareil photo :
  // aucune permission demandée, aucun message, rien à l'écran. C'était le seul
  // chemin d'entrée de l'application.
  let state = await mod.checkPermissions();
  if (state !== "granted") {
    state = await mod.requestPermissions();
  }
  if (state !== "granted") {
    throw new Error(
      "Locaryn n'a pas accès à l'appareil photo. Autorisez-le dans les réglages " +
        "d'Android, ou tapez l'adresse du serveur.",
    );
  }

  // L'aperçu de la caméra est dessiné par le système *derrière* la vue web :
  // la page doit devenir transparente, sinon on ne voit rien. Le fond de la
  // vue web elle-même est rendu transparent côté Android — le CSS seul n'y
  // suffit pas, la vue peint son propre fond opaque par-dessus la caméra. La
  // classe va aussi sur `<html>` : c'est lui qui porte le fond opaque de
  // l'application, et tant qu'il reste peint, la caméra reste invisible.
  document.body.classList.add("lo-scanning");
  document.documentElement.classList.add("lo-scanning");
  pendant?.(true);
  try {
    // Sur un appareil sans le module de lecture de codes déjà en cache — vu
    // en test, sur un émulateur à la connexion lente — la caméra reste
    // ouverte indéfiniment pendant que le greffon retente son chargement en
    // boucle, et ces tentatives peuvent occuper le processeur au point que
    // même le bouton Annuler et le retour matériel cessent de répondre. Un
    // délai borné rend la main à la personne dans tous les cas plutôt que de
    // la laisser bloquée sans échappatoire.
    const resultat = await Promise.race([
      // `windowed: true` : la caméra est dessinée *derrière* la vue web,
      // rendue transparente, et le cadre de visée reste visible. Avec
      // `false`, le greffon pose l'aperçu par-dessus la page : plus de cadre,
      // plus de consigne, plus de bouton Annuler.
      mod.scan({ windowed: true, formats: [mod.Format.QRCode] }),
      delaiEcoule(),
      attendreRenoncement(),
    ]);
    if (resultat === EXPIRE) {
      throw new Error("Délai de scan dépassé. Réessayez ou tapez l'adresse du serveur.");
    }
    return resultat?.content ?? null;
  } catch (e) {
    if (e instanceof Error && e.message.includes("Délai de scan")) throw e;
    // La permission est accordée : ce qui reste, c'est le retour arrière. La
    // personne sait ce qu'elle vient de faire, inutile de le lui dire.
    return null;
  } finally {
    document.body.classList.remove("lo-scanning");
    document.documentElement.classList.remove("lo-scanning");
    renoncer = null;
    pendant?.(false);
    await mod.cancel().catch(cameraDejaFermee);
  }
}

/** La promesse que `annulerScan` règle d'un appel : le scan rend alors `null`. */
function attendreRenoncement(): Promise<null> {
  return new Promise((resolve) => {
    renoncer = () => resolve(null);
  });
}

const EXPIRE = Symbol("scan expiré");

function delaiEcoule(): Promise<typeof EXPIRE> {
  return new Promise((resolve) => window.setTimeout(() => resolve(EXPIRE), 60_000));
}
