import { type ReactNode, useEffect, useState } from "react";
import { ServerAccountCard } from "../components/ServerAccountCard";
import { ExtensionSlot } from "../components/extensions/ExtensionSlot";
import { LigneReglage } from "../components/reglages/Reglage";
import { useMachineAccount } from "../hooks/useMachineAccount";
import { type LocalProfile, core } from "../lib/core";
import { pickImageFile } from "../lib/dialog";
import { toMediaUrl } from "../lib/media";

/** Le profil local, et ses trois écritures : le nom, la photo, son retrait. */
function useProfilLocal() {
  const [profil, setProfil] = useState<LocalProfile | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [enregistre, setEnregistre] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let annule = false;
    core
      .getLocalProfile()
      .then((p) => {
        if (!annule) setProfil(p);
      })
      .catch((e) => {
        if (!annule) setErreur(String(e));
      });
    return () => {
      annule = true;
    };
  }, []);

  async function ecrire(action: () => Promise<LocalProfile>) {
    setOccupe(true);
    setErreur(null);
    try {
      setProfil(await action());
      setEnregistre(true);
      window.setTimeout(() => setEnregistre(false), 1600);
    } catch (e) {
      setErreur(String(e));
    } finally {
      setOccupe(false);
    }
  }

  async function choisirPhoto() {
    const chemin = await pickImageFile();
    if (chemin) await ecrire(() => core.setLocalAvatar(chemin));
  }

  return {
    profil,
    occupe,
    enregistre,
    erreur,
    renommer: (nom: string) => ecrire(() => core.setLocalProfile(nom)),
    choisirPhoto,
    retirerPhoto: () => ecrire(() => core.clearLocalAvatar()),
  };
}

function Portrait({ nom, url }: { nom: string; url: string | null }) {
  return (
    <div className="lo-portrait" role="img" aria-label={`Avatar de ${nom}`}>
      {url ? <img src={url} alt="" /> : nom.slice(0, 1).toUpperCase()}
    </div>
  );
}

/** Le nom, enregistré quand on quitte le champ ou qu'on valide. */
function NomAffiche({
  nom,
  occupe,
  onRenommer,
}: { nom: string; occupe: boolean; onRenommer: (nom: string) => Promise<void> }) {
  const [saisie, setSaisie] = useState(nom);
  useEffect(() => setSaisie(nom), [nom]);
  return (
    <input
      id="account-username"
      className="locaryn-input"
      value={saisie}
      placeholder="Local"
      maxLength={80}
      disabled={occupe}
      onChange={(e) => setSaisie(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={() => {
        if (saisie.trim() !== nom) void onRenommer(saisie);
      }}
    />
  );
}

/**
 * Le profil de la personne.
 *
 * Une installation locale est déjà un compte utilisable : elle n'a besoin
 * d'aucune adresse distante. Relier un serveur reste possible, depuis la
 * rubrique qui s'en occupe pour de vrai.
 */
export function AccountView({ onServeurDistant }: { onServeurDistant: () => void }): ReactNode {
  const compte = useMachineAccount();
  const p = useProfilLocal();
  const nom = compte?.username ?? (p.profil?.display_name.trim() || "Local");
  const url = p.profil?.avatar_path ? toMediaUrl(p.profil.avatar_path) : null;

  return (
    <>
      {compte ? (
        <ServerAccountCard account={compte} />
      ) : (
        <LigneReglage
          nom="Nom affiché"
          pour="account-username"
          aide={p.enregistre ? "Enregistré." : "Gardé sur cet ordinateur."}
        >
          <NomAffiche
            nom={p.profil?.display_name ?? ""}
            occupe={!p.profil || p.occupe}
            onRenommer={p.renommer}
          />
        </LigneReglage>
      )}
      <LigneReglage nom="Photo" avant={<Portrait nom={nom} url={url} />}>
        {url && (
          <button
            type="button"
            className="locaryn-btn-ghost"
            disabled={p.occupe}
            onClick={() => void p.retirerPhoto()}
          >
            Retirer
          </button>
        )}
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={!p.profil || p.occupe}
          onClick={() => void p.choisirPhoto()}
        >
          {url ? "Changer" : "Choisir une image"}
        </button>
      </LigneReglage>
      {!compte && (
        <LigneReglage
          nom="Serveur distant"
          aide="Facultatif. Sans serveur, tout reste sur cet ordinateur."
        >
          <button type="button" className="locaryn-btn-ghost" onClick={onServeurDistant}>
            Relier un serveur
          </button>
        </LigneReglage>
      )}
      {p.erreur && <div className="locaryn-vp-error">{p.erreur}</div>}

      {/* Les comptes de fournisseurs n'existent que si une extension les
          apporte : sans elle, rien ne s'affiche ici. */}
      <ExtensionSlot
        name="account.connections"
        className="locaryn-account-connexions"
        itemClassName="locaryn-account-connexion"
        style={{ display: "flex", flexDirection: "column", alignItems: "stretch", gap: 12 }}
      />
    </>
  );
}
