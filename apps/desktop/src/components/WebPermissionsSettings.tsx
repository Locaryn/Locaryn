import { useCallback, useEffect, useState } from "react";
import { type PermissionWebRetenue, core } from "../lib/core";
import { EtatPoint, GroupeReglages, LigneReglage } from "./reglages/Reglage";

/** Les noms des autorisations, tels que la fenêtre de demande les dit. */
const NOMS: Record<string, string> = {
  microphone: "Micro",
  camera: "Caméra",
  geolocation: "Position",
  notifications: "Notifications",
  clipboard: "Presse-papiers",
  sensors: "Capteurs",
  downloads: "Téléchargements multiples",
  files: "Fichiers",
  fonts: "Polices",
  midi: "Appareils MIDI",
  windows: "Placement des fenêtres",
};

/** Les réponses retenues aux demandes des pages (micro, caméra…). */
export function WebPermissionsSettings() {
  const [liste, setListe] = useState<PermissionWebRetenue[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const relire = useCallback(() => {
    core
      .permissionsWebRetenues()
      .then((l) => {
        setListe(l);
        setErreur(null);
      })
      .catch((e: unknown) => setErreur(String(e)));
  }, []);

  useEffect(() => {
    relire();
  }, [relire]);

  async function oublier(origin?: string, kind?: string) {
    try {
      await core.permissionsWebOublier(origin, kind);
    } catch (e: unknown) {
      setErreur(String(e));
    }
    relire();
  }

  const vide = liste !== null && liste.length === 0;
  return (
    <GroupeReglages
      titre="Micro, caméra et autres accès"
      aide={
        vide
          ? "Aucune réponse retenue pour l'instant."
          : "Vos réponses retenues. En oublier une fait reposer la question."
      }
      action={
        liste !== null &&
        liste.length > 0 && (
          <button type="button" className="locaryn-btn-ghost" onClick={() => void oublier()}>
            Tout oublier
          </button>
        )
      }
    >
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      {(liste ?? []).map((d) => (
        <LigneReglage
          key={`${d.origin}|${d.kind}`}
          nom={NOMS[d.kind] ?? d.kind}
          aide={<span data-no-translate>{d.origin || "Locaryn"}</span>}
        >
          <EtatPoint ton={d.allow ? "actif" : "repos"}>{d.allow ? "Autorisé" : "Refusé"}</EtatPoint>
          <button
            type="button"
            className="locaryn-btn-ghost"
            onClick={() => void oublier(d.origin, d.kind)}
          >
            Oublier
          </button>
        </LigneReglage>
      ))}
    </GroupeReglages>
  );
}
