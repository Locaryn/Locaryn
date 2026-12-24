import { type ActionImage, type ImageOuverte, Visionneuse, copierImage } from "@locaryn/ui-chat";
import { demanderRetouche, enregistrerImage, fichierDeImage } from "../../lib/imageActions";
import { ModalShell } from "../ModalShell";

interface Props extends ImageOuverte {
  images: string[];
  /** Leurs fichiers sur le disque, quand on les connaît. */
  chemins?: Array<string | undefined>;
}

/** La visionneuse du bureau : elle sait retoucher, et enregistrer où l'on veut. */
export function ImageEnGrand({ images, chemins, ...ouverte }: Props) {
  function actions(index: number, fermer: (ensuite?: () => void) => void): ActionImage[] {
    const src = images[index];
    const fichier = fichierDeImage(src, chemins?.[index]);
    const retoucher = async () => {
      if (fichier) fermer(() => demanderRetouche(fichier));
      return "";
    };
    const liste: ActionImage[] = [
      { icone: "edit", texte: "Retoucher", faire: retoucher, echec: "Retouche impossible" },
      {
        icone: "copy",
        texte: "Copier",
        faire: () => copierImage(src).then(() => "Image copiée"),
        echec: "Copie impossible",
      },
      {
        icone: "download",
        texte: "Enregistrer",
        faire: () => enregistrerImage(src, fichier).then((ok) => (ok ? "Image enregistrée" : "")),
        echec: "Enregistrement impossible",
      },
    ];
    return fichier ? liste : liste.slice(1);
  }

  return (
    <Visionneuse
      {...ouverte}
      images={images}
      actions={actions}
      fenetre={({ fermer, sort, contenu }) => (
        <ModalShell
          onClose={() => fermer()}
          label="Image en grand"
          className="locaryn-vision"
          overlayClassName={`locaryn-vision-voile${sort ? " is-sortie" : ""}`}
        >
          {contenu}
        </ModalShell>
      )}
    />
  );
}
