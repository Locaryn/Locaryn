import { useProfile } from "../lib/profile";
import { EjectDelaySetting } from "./EjectDelaySetting";
import { ImageModelSetting } from "./ImageModelSetting";
import { MicroModelSetting } from "./MicroModelSetting";
import { SystemPromptSetting } from "./SystemPromptSetting";
import { TtsModelSetting } from "./TtsModelSetting";
import { RepliReglages } from "./reglages/Reglage";
import { CAPACITES_IMAGE, CAPACITES_VOIX } from "./reglages/rubriques";

/** Comment le modèle répond, et lequel sert hors de la conversation. */
export function ModelPreferencesSettings({
  activeCapabilities = [],
}: {
  activeCapabilities?: string[];
}) {
  const simple = useProfile().mode === "simple";
  const voix = CAPACITES_VOIX.some((c) => activeCapabilities.includes(c));
  const images = CAPACITES_IMAGE.some((c) => activeCapabilities.includes(c));
  const modeles = (
    <>
      <MicroModelSetting />
      {voix && <TtsModelSetting />}
      {images && <ImageModelSetting />}
    </>
  );
  return (
    <>
      <SystemPromptSetting />
      <EjectDelaySetting />
      {simple ? (
        <RepliReglages titre="Autres modèles" aide="Titres des conversations, voix et images.">
          {modeles}
        </RepliReglages>
      ) : (
        modeles
      )}
    </>
  );
}
