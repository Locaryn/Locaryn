import { type ActionImage, type ImageOuverte, Visionneuse, copierImage } from "@locaryn/ui-chat";
import { Fenetre } from "./Fenetre";

/** L'image est déjà dans la page : le navigateur sait la télécharger. */
async function enregistrer(src: string, rang: number): Promise<string> {
  const lien = document.createElement("a");
  lien.href = src;
  lien.download = `image-${rang + 1}.png`;
  lien.click();
  return "Téléchargement lancé";
}

/** Une image de la conversation, agrandie depuis sa vignette. */
export function EnGrand({ images, ...ouverte }: ImageOuverte & { images: string[] }) {
  const actions = (rang: number): ActionImage[] => [
    {
      icone: "copy",
      texte: "Copier",
      faire: () => copierImage(images[rang]).then(() => "Image copiée"),
      echec: "Copie impossible",
    },
    {
      icone: "download",
      texte: "Enregistrer",
      faire: () => enregistrer(images[rang], rang),
      echec: "Enregistrement impossible",
    },
  ];
  return (
    <Visionneuse
      {...ouverte}
      images={images}
      actions={actions}
      fenetre={({ fermer, sort, contenu }) => (
        <Fenetre
          label="Image en grand"
          className={`web-vision locaryn-vision-voile${sort ? " is-sortie" : ""}`}
          onFermer={() => fermer()}
        >
          <div className="locaryn-vision">{contenu}</div>
        </Fenetre>
      )}
    />
  );
}
