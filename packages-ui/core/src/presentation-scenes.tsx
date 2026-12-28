/**
 * Les scènes de la présentation : l'interface elle-même, en petit.
 *
 * Chaque scène reprend les formes et les mots de l'application (la bulle, la
 * réflexion, l'îlot de question, une ligne de la liste), pour qu'on reconnaisse
 * ensuite à l'écran ce qu'on vient de voir. Décor seulement : la fenêtre les
 * cache aux lecteurs d'écran, le titre et le texte disent la même chose.
 * Le mouvement et la matière vivent dans `packages-ui/tokens/presentation.css`.
 */

import type { ReactNode } from "react";
import { Icon } from "./icons";

export type PresentationScene =
  | "local"
  | "chat"
  | "folder"
  | "permissions"
  | "extensions"
  | "drag"
  | "phone";

/** Une coche verte qui apparaît quand la ligne est faite. */
function Coche({ rang = 0 }: { rang?: number }) {
  return (
    <span className={`ps-coche ps-r${rang}`}>
      <Icon name="check" size={16} />
    </span>
  );
}

/** Le modèle se charge dans cet ordinateur, puis il est prêt. */
function SceneLocal() {
  return (
    <div className="ps-carte">
      <div className="ps-ligne">
        <i className="ps-point" />
        <span className="ps-nom" data-no-translate>
          Qwen3.5 9B
        </span>
        <span className="ps-etats">
          <span className="ps-avant">Chargement</span>
          <span className="ps-apres">Prêt</span>
        </span>
      </div>
      <div className="ps-piste">
        <i />
      </div>
      <span className="ps-faible">Sur cet ordinateur</span>
    </div>
  );
}

/** Une question, une réflexion qui se replie, une réponse. */
function SceneChat() {
  return (
    <div className="ps-fil">
      <p className="ps-bulle">Que voir en deux jours à Lisbonne ?</p>
      <div className="ps-reflexion">
        <span className="ps-reflexion-tete">
          <Icon name="caret-right" size={14} />
          Réflexion
        </span>
        <div className="ps-reflexion-corps">
          <i />
          <i />
        </div>
      </div>
      <p className="ps-reponse">Commencez par l'Alfama, tôt le matin.</p>
    </div>
  );
}

/** Le choix glisse d'un dossier à l'autre, et s'arrête sur celui de la conversation. */
function SceneFolder() {
  return (
    <div className="ps-liste ps-dossiers">
      <i className="ps-choix" />
      {["photos", "budget", "blog"].map((nom) => (
        <div className="ps-ligne" key={nom}>
          <Icon name="folder-simple" size={18} />
          <span className="ps-nom" data-no-translate>
            {nom}
          </span>
          {nom === "blog" && <Coche />}
        </div>
      ))}
    </div>
  );
}

/** L'îlot demande, et la première réponse est retenue. */
function ScenePermissions() {
  return (
    <div className="ps-carte ps-ilot">
      <span className="ps-nom">Autorisation demandée</span>
      {["Cette fois", "Session", "Toujours"].map((portee, i) => (
        <div className="ps-ligne" key={portee}>
          <span className="ps-rang">{i + 1}</span>
          <span>{portee}</span>
        </div>
      ))}
    </div>
  );
}

/** Trois capacités s'installent l'une après l'autre. */
function SceneExtensions() {
  return (
    <div className="ps-liste ps-filets">
      {["Images", "Voix", "Navigateur"].map((nom, i) => (
        <div className="ps-ligne" key={nom}>
          <span className="ps-nom">{nom}</span>
          <Coche rang={i} />
        </div>
      ))}
    </div>
  );
}

/** Une conversation quitte la liste pour l'archive ; les autres se resserrent. */
function SceneDrag() {
  return (
    <div className="ps-liste ps-glisser">
      <div className="ps-ligne ps-archive">
        <Icon name="archive" size={18} />
        <span>Archiver</span>
      </div>
      <div className="ps-ligne">Voyage à Lisbonne</div>
      <div className="ps-ligne ps-prise">Idées de cadeaux</div>
      <div className="ps-ligne ps-remonte">Recettes de la semaine</div>
    </div>
  );
}

/** Le téléphone lit le code de l'ordinateur, puis retrouve ses conversations. */
function ScenePhone() {
  return (
    <div className="ps-duo">
      <div className="ps-code">
        <Icon name="qr-code" size={96} />
        <i className="ps-lecture" />
      </div>
      <div className="ps-telephone">
        <i />
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}

const SCENES: Record<PresentationScene, () => ReactNode> = {
  local: SceneLocal,
  chat: SceneChat,
  folder: SceneFolder,
  permissions: ScenePermissions,
  extensions: SceneExtensions,
  drag: SceneDrag,
  phone: ScenePhone,
};

export function Scene({ name }: { name: PresentationScene }) {
  const Dessin = SCENES[name];
  return (
    <div className={`ps ps-${name}`}>
      <Dessin />
    </div>
  );
}
