import { ImagesDuMessage as Vignettes } from "@locaryn/ui-chat";
import type { ComponentProps } from "react";
import { ImageEnGrand } from "./ImageEnGrand";

export { SuiviDeForge } from "@locaryn/ui-chat";

type Props = Omit<ComponentProps<typeof Vignettes>, "enGrand"> & {
  /** Leurs fichiers sur le disque, quand on les connaît. */
  chemins?: Array<string | undefined>;
};

/** Les vignettes d'un message, ouvertes dans la visionneuse du bureau. */
export function ImagesDuMessage({ chemins, ...reste }: Props) {
  return (
    <Vignettes
      {...reste}
      enGrand={(image) => <ImageEnGrand images={reste.images} chemins={chemins} {...image} />}
    />
  );
}
