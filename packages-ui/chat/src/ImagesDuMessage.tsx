import { LoProgress } from "@locaryn/ui-core";
import { type ReactNode, useRef, useState } from "react";

/** Un média en cours de fabrication : sa place, ses proportions, l'étape. */
export type MediaForge = {
  callId: string;
  /** `image`, `audio`, `video`. */
  kind: string;
  total: number;
  width: number | null;
  height: number | null;
  etape: string | null;
  /** Le rendu n'a pas abouti : ce qu'on en dit à la place des tuiles. */
  failed: string | null;
};

/** Ce qu'il faut à la visionneuse : l'image touchée, et d'où elle part. */
export type ImageOuverte = {
  depart: number;
  /** La vignette de chaque image dans la conversation. */
  vignette: (i: number) => HTMLElement | null;
  onFermer: () => void;
};

interface Props {
  images: string[];
  /** La visionneuse, propre à chaque client (enregistrer n'y est pas pareil). */
  enGrand: (image: ImageOuverte) => ReactNode;
  /** Des images sont en cours de création : leur place est déjà prise. */
  forge?: MediaForge;
  /** Ces images viennent d'être créées : elles apparaissent en douceur. */
  neuves?: boolean;
  /** Ce que dit chaque vignette à un lecteur d'écran. */
  nom: string;
}

/** La place d'une image en création, à ses proportions. */
function PlaceDeLImage({ forge }: { forge: MediaForge }) {
  return (
    <div
      className="locaryn-forge"
      role="img"
      aria-label="Image en cours de création"
      style={{ aspectRatio: `${forge.width ?? 1} / ${forge.height ?? 1}` }}
    />
  );
}

/** Où en est la création : le fil et l'étape, ou ce qui l'a arrêtée. */
export function SuiviDeForge({ forge }: { forge: MediaForge }) {
  if (forge.failed) return <div className="locaryn-forge-suivi is-failed">{forge.failed}</div>;
  const quoi = forge.kind === "audio" ? "Création de la voix" : "Création de l'image";
  return (
    <div className="locaryn-forge-suivi" role="status">
      <LoProgress value={null} label={quoi} />
      <span className="lo-lum">{forge.etape ?? quoi}</span>
    </div>
  );
}

/**
 * Les images d'un message, en vignettes : chacune s'ouvre en grand depuis sa
 * place, d'un clic ou au clavier.
 */
export function ImagesDuMessage({ images, enGrand, forge, neuves, nom }: Props) {
  const grille = useRef<HTMLDivElement>(null);
  const [ouverte, setOuverte] = useState<number | null>(null);
  const vignette = (i: number) =>
    grille.current?.querySelectorAll<HTMLElement>(".locaryn-msg-vignette")[i] ?? null;
  const creees = neuves || forge !== undefined;
  const total = forge?.total ?? images.length;
  const proportions =
    forge?.width && forge.height ? { aspectRatio: `${forge.width} / ${forge.height}` } : undefined;

  return (
    <>
      <div
        ref={grille}
        className={`locaryn-msg-images${creees ? " locaryn-msg-images--generated" : ""}`}
        data-count={total}
      >
        {images.map((src, i) => (
          <button
            // L'indice : deux images peuvent être identiques.
            key={`${i}:${src}`}
            type="button"
            className={`locaryn-msg-vignette${neuves ? " is-neuve" : ""}`}
            aria-label={`${nom} ${i + 1}`}
            title="Voir en grand"
            style={proportions}
            onClick={() => setOuverte(i)}
          >
            <img src={src} alt="" />
          </button>
        ))}
        {forge &&
          !forge.failed &&
          Array.from({ length: Math.max(0, total - images.length) }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: une place n'a pas d'autre identité que son rang, et elle disparaît quand son image arrive.
            <PlaceDeLImage key={`forge-${i}`} forge={forge} />
          ))}
      </div>
      {ouverte !== null && enGrand({ depart: ouverte, vignette, onFermer: () => setOuverte(null) })}
    </>
  );
}
