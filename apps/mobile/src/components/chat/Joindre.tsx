import {
  Icon,
  type IconName,
  LoSpinner,
  type PieceJointe,
  afficherMessage,
  lirePiece,
  texteErreur,
} from "@locaryn/ui-core";
import { useRef, useState } from "react";
import { api } from "../../lib/core";
import { Feuille } from "../Feuille";

/** Un document que le téléphone ne sait pas lire : le serveur en tire le texte. */
const extraire = (nom: string, donnees: string) =>
  api.extractDocument(nom, donnees).then((d) => d.texte);

type Source = { icone: IconName; nom: string; accept?: string; camera?: boolean };

const SOURCES: Source[] = [
  { icone: "device-mobile", nom: "Appareil photo", accept: "image/*", camera: true },
  { icone: "image", nom: "Photos", accept: "image/*" },
  { icone: "file-text", nom: "Fichiers" },
];

type Props = {
  onFermer: () => void;
  onJoindre: (pieces: PieceJointe[]) => void;
};

/** « + » : une photo prise sur le moment, une image de la galerie, un fichier. */
export function Joindre({ onFermer, onJoindre }: Props) {
  const champ = useRef<HTMLInputElement>(null);
  /** Un PDF part au serveur, qui en tire le texte : ça prend un instant. */
  const [lecture, setLecture] = useState<string | null>(null);

  function choisir({ accept, camera }: Source) {
    const el = champ.current;
    if (!el) return;
    el.accept = accept ?? "";
    el.multiple = !camera;
    if (camera) el.setAttribute("capture", "environment");
    else el.removeAttribute("capture");
    el.value = "";
    el.click();
  }

  async function lire(fichiers: File[]) {
    const pieces: PieceJointe[] = [];
    for (const f of fichiers) {
      setLecture(f.name);
      try {
        pieces.push(await lirePiece(f, extraire));
      } catch (e) {
        afficherMessage(texteErreur(e), "error");
      }
    }
    setLecture(null);
    if (pieces.length > 0) onJoindre(pieces);
    if (fichiers.length > 0) onFermer();
  }

  return (
    <Feuille titre="Joindre" onFermer={onFermer}>
      <div className="lm-sources">
        {SOURCES.map((s) => (
          <button
            key={s.nom}
            type="button"
            className="lm-source"
            disabled={lecture !== null}
            onClick={() => choisir(s)}
          >
            <Icon name={s.icone} size={24} />
            {s.nom}
          </button>
        ))}
      </div>
      {lecture && (
        <p className="lm-attente" role="status">
          <LoSpinner size="sm" />
          Lecture de {lecture}
        </p>
      )}
      <input
        ref={champ}
        type="file"
        hidden
        aria-label="Fichiers à joindre"
        onChange={(e) => void lire([...(e.target.files ?? [])])}
      />
    </Feuille>
  );
}
