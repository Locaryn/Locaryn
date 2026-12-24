import { LigneLien, texteErreur } from "@locaryn/ui-core";
import { useEffect, useState } from "react";
import { type ServeurConnu, api } from "../../lib/core";
import { Echec } from "../Lignes";

type Props = {
  disabled: boolean;
  onChoisir: (cle: string) => Promise<void>;
};

/** Les serveurs que ce téléphone a déjà rejoints : y revenir en un geste,
 *  sans retrouver leur code ni leur adresse. */
export function ServeursConnus({ disabled, onChoisir }: Props) {
  const [serveurs, setServeurs] = useState<ServeurConnu[]>([]);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    api
      .knownServers()
      .then(setServeurs)
      .catch((e) => setErreur(texteErreur(e)));
  }, []);

  async function choisir(cle: string) {
    setChoisi(cle);
    setErreur(null);
    await onChoisir(cle).catch((e) => setErreur(texteErreur(e)));
    setChoisi(null);
  }

  if (serveurs.length === 0 && !erreur) return null;
  return (
    <section aria-label="Serveurs déjà connus">
      {serveurs.map((s) => (
        <LigneLien
          key={s.key_id}
          nom={s.name}
          aide={s.address === s.name ? undefined : s.address}
          valeur={s.active ? "Dernier utilisé" : undefined}
          disabled={disabled || choisi !== null}
          onClick={() => void choisir(s.key_id)}
        />
      ))}
      {erreur && <Echec texte={erreur} />}
    </section>
  );
}
