import { type ActionImage, type ImageOuverte, Visionneuse, copierImage } from "@locaryn/ui-chat";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import type { MediaResult } from "../../lib/core";
import { useCoucheRetour } from "../../lib/navigation";
import { adresseMedia, enregistrerImage } from "../../lib/presse-papiers";

type FenetreProps = { fermer: () => void; sort: boolean; contenu: ReactNode };

/** Le plein écran autour de l'image. Le retour d'Android la replie. */
function Fenetre({ fermer, sort, contenu }: FenetreProps) {
  useCoucheRetour(!sort, fermer);
  return createPortal(
    <div
      className={`locaryn-vision-voile${sort ? " is-sortie" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Image en grand"
      onKeyDown={(e) => {
        if (e.key === "Escape") fermer();
      }}
    >
      {contenu}
    </div>,
    document.body,
  );
}

function actionsDe(image: MediaResult): ActionImage[] {
  return [
    {
      icone: "download",
      texte: "Enregistrer",
      faire: () => enregistrerImage(image),
      echec: "Enregistrement impossible",
    },
    {
      icone: "copy",
      texte: "Copier",
      faire: () => copierImage(adresseMedia(image)).then(() => "Image copiée"),
      echec: "Copie impossible",
    },
  ];
}

/** Une image de la conversation en plein écran : l'enregistrer, la copier. */
export function ImageEnGrand({ images, ...ouverte }: ImageOuverte & { images: MediaResult[] }) {
  return (
    <Visionneuse
      {...ouverte}
      images={images.map(adresseMedia)}
      actions={(i) => actionsDe(images[i])}
      fenetre={({ fermer, sort, contenu }) => (
        <Fenetre fermer={() => fermer()} sort={sort} contenu={contenu} />
      )}
    />
  );
}
