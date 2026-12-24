import {
  ImagesDuMessage,
  SuiviDeForge,
  type ToolEntry,
  ToolRun,
  commandesSuivies,
} from "@locaryn/ui-chat";
import { memo } from "react";
import type { Element } from "../lib/fil";
import { heureCourte, heureLongue } from "../lib/temps";
import { EnGrand } from "./EnGrand";
import { Reponse, useCopie } from "./Reponse";

type Bloc =
  | Exclude<Element, { kind: "outil" }>
  | { kind: "outils"; id: string; suite: ToolEntry[] };

/** Des appels d'outils qui se suivent se lisent ensemble. */
export function grouper(fil: Element[]): Bloc[] {
  const suivies = commandesSuivies(fil.flatMap((e) => (e.kind === "outil" ? [e.entree] : [])));
  const blocs: Bloc[] = [];
  for (const e of fil) {
    if (e.kind !== "outil") {
      blocs.push(e);
      continue;
    }
    const entree: ToolEntry = { ...e.entree, ouverte: suivies.get(e.entree.id) };
    const dernier = blocs.at(-1);
    if (dernier?.kind === "outils") dernier.suite.push(entree);
    else blocs.push({ kind: "outils", id: e.id, suite: [entree] });
  }
  return blocs;
}

function Demande({
  element,
  onModifier,
}: {
  element: Extract<Element, { kind: "demande" }>;
  onModifier?: () => void;
}) {
  const { texte, fichiers, images, at } = element;
  const { faite, copier } = useCopie(() => texte);
  return (
    <div className="locaryn-msg-demande">
      <div className="locaryn-msg-user-cadre">
        <div className="locaryn-msg-barre">
          {at && (
            <time className="locaryn-msg-heure" dateTime={at} title={heureLongue(at)}>
              {heureCourte(at)}
            </time>
          )}
          <button
            type="button"
            className="locaryn-msg-action"
            data-done={faite}
            aria-live="polite"
            onClick={copier}
          >
            {faite ? "Copié" : "Copier"}
          </button>
          {onModifier && (
            <button type="button" className="locaryn-msg-action" onClick={onModifier}>
              Modifier
            </button>
          )}
        </div>
        <div className="locaryn-msg locaryn-msg-user">
          {images.length > 0 && <Vignettes images={images} nom="Image jointe" />}
          {fichiers.length > 0 && (
            <div className="locaryn-msg-files">
              {fichiers.map((nom) => (
                <span key={nom} className="locaryn-msg-file" title={nom}>
                  <span className="locaryn-msg-file-name">{nom}</span>
                </span>
              ))}
            </div>
          )}
          {texte && <div className="locaryn-msg-text">{texte}</div>}
        </div>
      </div>
    </div>
  );
}

function Vignettes(props: Omit<Parameters<typeof ImagesDuMessage>[0], "enGrand">) {
  return (
    <ImagesDuMessage
      {...props}
      enGrand={(ouverte) => <EnGrand {...ouverte} images={props.images} />}
    />
  );
}

/** Une ligne de l'application dans le fil : un résumé, un compte rendu, une panne. */
function Note({ note }: { note: Extract<Element, { kind: "note" }> }) {
  if (!note.detail) {
    return (
      <p className={`locaryn-chat-log${note.erreur ? " web-note-erreur" : ""}`}>{note.texte}</p>
    );
  }
  return (
    <details className="lo-precision">
      <summary>{note.texte}</summary>
      <div className="lo-precision-corps web-note-detail">{note.detail}</div>
    </details>
  );
}

interface PropsBloc {
  bloc: Bloc;
  enCours: boolean;
  onModifier?: () => void;
}

/** Un message, une suite d'outils, une image : une ligne du fil. */
export const LigneDuFil = memo(function LigneDuFil({ bloc, enCours, onModifier }: PropsBloc) {
  switch (bloc.kind) {
    case "outils":
      return <ToolRun entries={bloc.suite} />;
    case "demande":
      return <Demande element={bloc} onModifier={onModifier} />;
    case "reponse":
      return <Reponse texte={bloc.texte} enCours={enCours} at={bloc.at} vitesse={bloc.vitesse} />;
    case "images":
      return (
        <div>
          {bloc.forge?.kind !== "audio" && (
            <Vignettes
              images={bloc.images}
              forge={bloc.forge}
              neuves={bloc.neuves}
              nom="Image créée"
            />
          )}
          {bloc.forge && <SuiviDeForge forge={bloc.forge} />}
        </div>
      );
    case "son":
      return (
        <audio controls src={bloc.url} className="web-son">
          <track kind="captions" />
        </audio>
      );
    case "note":
      return <Note note={bloc} />;
  }
});
