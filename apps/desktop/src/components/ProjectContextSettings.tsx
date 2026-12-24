import { Icon, type IconName } from "@locaryn/ui-core";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { type ContextAvailability, type ContextEntry, type ContextScope, core } from "../lib/core";
import { langueDesDates } from "../lib/dates";
import { ChoixReglage, GroupeReglages, LigneLien, LigneReglage } from "./reglages/Reglage";

/**
 * Ce qu'il faut savoir pour travailler sur ce projet, et qui a le droit de le
 * savoir.
 *
 * **Sans domaine.** Une fiche peut dire « le rendu final est en A2 sur papier
 * grain torchon », « les mesures se font à 20 °C, sinon la dilatation fausse
 * tout », « le client refuse le violet » ou « les tests passent par
 * `cargo test` ». Un projet d'art, un dossier de physique et du code posent la
 * même question à qui arrive dessus : qu'est-ce qui a déjà été décidé, et
 * pourquoi.
 *
 * **La portée se choisit à l'écriture, par la personne.** Se tromper coûte dans
 * les deux sens : une exigence personnelle rangée en partagé impose à tout le
 * monde ce qu'une seule personne voulait ; une décision de projet rangée en
 * personnel laisse les autres l'ignorer et refaire le débat. Chaque choix porte
 * donc sa conséquence écrite à côté, plutôt qu'un nom seul à deviner.
 */

const PORTEES: { id: ContextScope; label: string; consequence: string; icon: IconName }[] = [
  {
    id: "machine",
    label: "Cet ordinateur",
    consequence:
      "Ne part jamais d'ici. Pour ce qui n'a de sens que sur ce poste : outils installés, chemins, versions.",
    icon: "laptop",
  },
  {
    id: "compte",
    label: "Mon compte",
    consequence:
      "Me suit sur mes autres appareils, et reste invisible aux autres personnes du projet. Pour mes exigences à moi.",
    icon: "private",
  },
  {
    id: "partage",
    label: "Tout le projet",
    consequence:
      "Visible de tous ceux qui travaillent sur ce projet. Pour ce que le projet a décidé, pas pour une préférence personnelle.",
    icon: "devices",
  },
];

function quandDit(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const jours = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (jours <= 0) return "aujourd'hui";
  if (jours === 1) return "hier";
  if (jours < 7) return `il y a ${jours} jours`;
  return d.toLocaleDateString(langueDesDates(), { day: "numeric", month: "short" });
}

export function ProjectContextSettings({ projectId }: { projectId: string }) {
  const [fiches, setFiches] = useState<ContextEntry[]>([]);
  const [dispo, setDispo] = useState<ContextAvailability | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouverte, setOuverte] = useState<string | null>(null);

  const [titre, setTitre] = useState("");
  const [detail, setDetail] = useState("");
  const [portee, setPortee] = useState<ContextScope>("machine");
  const [occupe, setOccupe] = useState(false);

  const charger = useCallback(async () => {
    try {
      const [f, d] = await Promise.all([core.listContext(projectId), core.contextAvailability()]);
      setFiches(f);
      setDispo(d);
      setErreur(null);
    } catch (e) {
      setErreur(String(e).replace(/^Error:\s*/, ""));
    }
  }, [projectId]);

  useEffect(() => {
    void charger();
  }, [charger]);

  async function ajouter(e: FormEvent) {
    e.preventDefault();
    const t = titre.trim();
    const d = detail.trim();
    if (!t || !d || occupe) return;
    setOccupe(true);
    setErreur(null);
    try {
      await core.rememberContext({ projectId, scope: portee, title: t, detail: d });
      setTitre("");
      setDetail("");
      await charger();
    } catch (e) {
      setErreur(String(e).replace(/^Error:\s*/, ""));
    } finally {
      setOccupe(false);
    }
  }

  async function changerPortee(id: string, scope: ContextScope) {
    setErreur(null);
    try {
      await core.setContextScope(id, scope);
      await charger();
    } catch (e) {
      setErreur(String(e).replace(/^Error:\s*/, ""));
    }
  }

  async function oublier(id: string) {
    setErreur(null);
    try {
      await core.forgetContext(id);
      setOuverte(null);
      await charger();
    } catch (e) {
      setErreur(String(e).replace(/^Error:\s*/, ""));
    }
  }

  // Une portée qui ne peut pas servir ici se dit, plutôt que de s'offrir grisée.
  const utilisables = dispo?.scopes ?? ["machine"];
  const options = PORTEES.filter((p) => utilisables.includes(p.id)).map((p) => ({
    value: p.id,
    label: p.label,
    icon: p.icon,
    titre: p.consequence,
  }));
  const fiche = fiches.find((f) => f.id === ouverte) ?? null;
  const consequence = (scope: ContextScope) => PORTEES.find((p) => p.id === scope)?.consequence;

  return (
    <GroupeReglages
      titre="Contexte du projet"
      aide="Ce qui a déjà été décidé ici. Locaryn relit ces fiches avant de répondre."
    >
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      {dispo?.blocker && <p className="lo-note">{dispo.blocker}</p>}
      {fiche ? (
        <>
          <button type="button" className="lo-retour" data-echap onClick={() => setOuverte(null)}>
            <Icon name="back" size={15} /> Contexte
          </button>
          <LigneReglage
            nom={<span data-no-translate>{fiche.title}</span>}
            aide={fiche.author ? `Posée par ${fiche.author}.` : undefined}
          >
            <button
              type="button"
              className="locaryn-btn-ghost locaryn-btn-danger"
              onClick={() => void oublier(fiche.id)}
            >
              Supprimer
            </button>
          </LigneReglage>
          <LigneReglage nom="Qui la voit" aide={consequence(fiche.scope)} large>
            <ChoixReglage
              label="Qui la voit"
              valeur={fiche.scope}
              options={options}
              onChange={(p) => void changerPortee(fiche.id, p)}
            />
          </LigneReglage>
          {fiche.details.map((d) => (
            <LigneReglage key={d} compacte nom={<span data-no-translate>{d}</span>}>
              <button
                type="button"
                className="lo-icone"
                aria-label="Retirer ce détail"
                onClick={() => {
                  core
                    .removeContextDetail(fiche.id, d)
                    .then(charger)
                    .catch((e) => setErreur(String(e).replace(/^Error:\s*/, "")));
                }}
              >
                <Icon name="close" size={14} />
              </button>
            </LigneReglage>
          ))}
        </>
      ) : (
        <>
          {fiches.length === 0 && <p className="lo-vide">Aucune fiche pour ce projet.</p>}
          {fiches.map((f) => (
            <LigneLien
              key={f.id}
              nom={f.title}
              aide={f.summary}
              valeur={`${PORTEES.find((p) => p.id === f.scope)?.label} · ${quandDit(f.updated_at)}`}
              onClick={() => setOuverte(f.id)}
            />
          ))}
          <form className="lo-formulaire" onSubmit={(e) => void ajouter(e)}>
            <label className="lo-large">
              Sujet
              <input
                type="text"
                className="locaryn-input"
                value={titre}
                placeholder="Format de rendu, relecture…"
                onChange={(e) => setTitre(e.target.value)}
                disabled={occupe}
              />
            </label>
            <label className="lo-large">
              Ce qu'il faut savoir
              <textarea
                className="locaryn-input"
                rows={2}
                value={detail}
                placeholder="Le rendu final est en A2 sur papier grain torchon."
                onChange={(e) => setDetail(e.target.value)}
                disabled={occupe}
              />
            </label>
            {options.length > 1 && (
              <ChoixReglage
                label="Qui doit le voir"
                valeur={portee}
                options={options}
                onChange={setPortee}
              />
            )}
            <p className="lo-regle-aide">{consequence(portee)}</p>
            <div className="lo-large lo-fin">
              <button
                type="submit"
                className="locaryn-btn-ghost"
                disabled={occupe || !titre.trim() || !detail.trim()}
              >
                Ajouter la fiche
              </button>
            </div>
          </form>
        </>
      )}
    </GroupeReglages>
  );
}
