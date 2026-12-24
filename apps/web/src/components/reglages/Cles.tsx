import { GroupeReglages, LigneReglage, echecVisible } from "@locaryn/ui-core";
import { type FormEvent, useState } from "react";
import { api } from "../../lib/api";
import { useLecture } from "../../lib/lecture";
import { jour } from "../../lib/temps";
import type { TokenInfo } from "../../lib/types";
import { Confirmation } from "../Fenetre";
import { useCopie } from "../Reponse";

const DUREES = [
  { jours: 0, nom: "Sans fin" },
  { jours: 7, nom: "7 jours" },
  { jours: 30, nom: "30 jours" },
  { jours: 90, nom: "90 jours" },
];

function Copier({ texte }: { texte: string }) {
  const { faite, copier } = useCopie(() => texte);
  return (
    <button type="button" className="locaryn-btn-ghost" onClick={copier}>
      {faite ? "Copiée" : "Copier"}
    </button>
  );
}

function Creation({ onCreee }: { onCreee: (cle: string) => Promise<void> }) {
  const [nom, setNom] = useState("");
  const [jours, setJours] = useState(0);
  const [occupe, setOccupe] = useState(false);
  async function creer(e: FormEvent) {
    e.preventDefault();
    setOccupe(true);
    await api.createToken(nom.trim(), jours || null).then(async ({ token }) => {
      setNom("");
      await onCreee(token);
    }, echecVisible("Création de la clé"));
    setOccupe(false);
  }
  return (
    <form className="lo-formulaire" onSubmit={(e) => void creer(e)}>
      <input
        className="locaryn-input"
        aria-label="Nom de la clé"
        placeholder="L'application qui s'en servira"
        value={nom}
        onChange={(e) => setNom(e.target.value)}
      />
      <select
        className="locaryn-select"
        aria-label="Durée"
        value={jours}
        onChange={(e) => setJours(Number(e.target.value))}
      >
        {DUREES.map((d) => (
          <option key={d.jours} value={d.jours}>
            {d.nom}
          </option>
        ))}
      </select>
      <button type="submit" className="locaryn-btn-primary" disabled={occupe || !nom.trim()}>
        Créer une clé
      </button>
    </form>
  );
}

/** Les clés des applications qui utilisent les modèles de cet ordinateur. */
export function Cles() {
  const service = useLecture(api.providerApi);
  const jetons = useLecture(api.listTokens);
  const [neuve, setNeuve] = useState<string | null>(null);
  const [aRevoquer, setARevoquer] = useState<TokenInfo | null>(null);
  const cles = jetons.donnees?.filter((t) => t.kind === "api" && !t.revoked_at);
  const erreur = service.erreur ?? jetons.erreur;

  if (erreur) return <p className="lo-erreur">{erreur}</p>;
  if (service.donnees && !service.donnees.enabled) {
    return (
      <p className="lo-vide">
        L'API des modèles est éteinte. Elle s'active dans l'application, sur l'ordinateur.
      </p>
    );
  }
  return (
    <GroupeReglages aide="Une clé par application (éditeur de code, script). Elle ne donne accès qu'aux modèles.">
      {service.donnees?.network_url && (
        <LigneReglage nom="Adresse, compatible OpenAI" aide={service.donnees.network_url}>
          <Copier texte={service.donnees.network_url} />
        </LigneReglage>
      )}
      {neuve && (
        <LigneReglage nom="Votre nouvelle clé" aide="Visible maintenant seulement." large>
          <code className="lo-code">{neuve}</code>
          <Copier texte={neuve} />
        </LigneReglage>
      )}
      {cles?.map((c) => (
        <LigneReglage
          key={c.id}
          nom={c.label ?? "Sans nom"}
          aide={`…${c.hint} · créée le ${jour(c.created_at)} · ${
            c.expires_at ? `jusqu'au ${jour(c.expires_at)}` : "sans fin"
          }`}
        >
          <button type="button" className="locaryn-btn-ghost" onClick={() => setARevoquer(c)}>
            Révoquer
          </button>
        </LigneReglage>
      ))}
      <Creation
        onCreee={async (cle) => {
          setNeuve(cle);
          await jetons.relire();
        }}
      />
      {aRevoquer && (
        <Confirmation
          titre="Révoquer la clé ?"
          message={`Les applications qui se servent de « ${aRevoquer.label ?? "cette clé"} » perdent leur accès.`}
          action="Révoquer"
          onConfirmer={() =>
            api
              .revokeToken(aRevoquer.id)
              .then(jetons.relire, echecVisible("Révocation de la clé"))
              .then()
          }
          onFermer={() => setARevoquer(null)}
        />
      )}
    </GroupeReglages>
  );
}
