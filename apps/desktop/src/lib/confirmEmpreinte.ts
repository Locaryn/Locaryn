/**
 * Confirmer l'empreinte d'un serveur au premier contact.
 *
 * Le service refuse d'envoyer un mot de passe à un serveur saisi à la main
 * tant que la personne n'a pas comparé son empreinte avec celle de l'écran
 * Serveur de l'hôte. Il le dit par une erreur qui commence par
 * [`PREFIXE_EMPREINTE`] ; `demanderConfirmation` ouvre la fenêtre
 * (`ConfirmEmpreinte`, montée à la racine) et rend la réponse.
 */

export const PREFIXE_EMPREINTE = "EMPREINTE_A_CONFIRMER:";

type Demande = { empreinte: string; repondre: (ok: boolean) => void };
type Ecouteur = (d: Demande | null) => void;

let ecouteur: Ecouteur | null = null;

export function ecouterDemandes(f: Ecouteur | null) {
  ecouteur = f;
}

export function demanderConfirmation(empreinte: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (!ecouteur) {
      resolve(false);
      return;
    }
    const e = ecouteur;
    e({
      empreinte,
      repondre: (ok) => {
        e(null);
        resolve(ok);
      },
    });
  });
}

/** L'empreinte que l'erreur demande de confirmer, sinon `null`. */
export function empreinteDemandee(erreur: unknown): string | null {
  const t = String(erreur);
  const i = t.indexOf(PREFIXE_EMPREINTE);
  return i >= 0 ? t.slice(i + PREFIXE_EMPREINTE.length).trim() : null;
}
