import { Icon } from "@locaryn/ui-core";
import { useEffect, useMemo, useRef, useState } from "react";
import { updateProfile, useProfile } from "../../lib/profile";
import { type EntreeIndex, chercherReglages, nomDeRubrique } from "./indexReglages";
import type { Rubrique, RubriqueId, RubriqueNative } from "./rubriques";

type Props = {
  courante: RubriqueId;
  /** Ce que l'interface en cours montre d'emblée. */
  principales: Rubrique[];
  /** En interface simple, le reste : replié, jamais perdu. */
  autres: Rubrique[];
  /** Les rubriques sans objet sur ce poste, que la recherche ignore. */
  absentes: ReadonlySet<RubriqueNative>;
  /** Ce que les extensions actives apportent : certains réglages en dépendent. */
  capacites: readonly string[];
  onRubrique: (id: RubriqueId) => void;
  onReglage: (entree: EntreeIndex) => void;
  onNavigate?: (vue: string) => void;
};

/** Les écrans que la barre latérale n'affiche pas en interface simple. */
const ECRANS = [
  { vue: "models", label: "Catalogue de modèles" },
  { vue: "installed", label: "Mes modèles" },
];

function Entree({
  label,
  active,
  onClick,
}: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="lo-rail-entree"
      aria-current={active ? "page" : undefined}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function Resultats({
  liste,
  onReglage,
}: { liste: EntreeIndex[]; onReglage: (e: EntreeIndex) => void }) {
  if (liste.length === 0) return <p className="lo-rail-vide">Aucun réglage à ce nom.</p>;
  return (
    <>
      {liste.map((e) => (
        <button
          key={`${e.rubrique}:${e.nom}`}
          type="button"
          className="lo-rail-entree lo-rail-resultat"
          onClick={() => onReglage(e)}
        >
          <span>{e.nom}</span>
          <small>{nomDeRubrique(e.rubrique)}</small>
        </button>
      ))}
    </>
  );
}

/**
 * La colonne de gauche des réglages : la recherche, les rubriques en un mot,
 * et le passage d'une interface à l'autre.
 */
export function RailReglages(props: Props) {
  const { courante, principales, autres, absentes, capacites } = props;
  const { onRubrique, onReglage, onNavigate } = props;
  const { mode, advancedOpen } = useProfile();
  const simple = mode === "simple";
  const [saisie, setSaisie] = useState("");
  const resultats = useMemo(
    () => chercherReglages(saisie, absentes, capacites),
    [saisie, absentes, capacites],
  );
  const cherche = saisie.trim().length > 0;
  const liste = useRef<HTMLDivElement>(null);
  // La rubrique ouverte par une recherche ou un lien peut être sous le bord.
  // biome-ignore lint/correctness/useExhaustiveDependencies: la rubrique déclenche.
  useEffect(() => {
    liste.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [courante, cherche]);

  return (
    <nav className="lo-rail" aria-label="Rubriques des réglages">
      <div className="lo-recherche">
        <Icon name="search" size={16} />
        <input
          type="search"
          value={saisie}
          placeholder="Chercher un réglage"
          aria-label="Chercher un réglage"
          onChange={(e) => setSaisie(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && resultats[0]) {
              // Le focus part pendant la frappe : sans l'arrêt, le navigateur
              // actionnait la commande qui venait de le recevoir.
              e.preventDefault();
              onReglage(resultats[0]);
            }
            if (e.key === "Escape" && cherche) {
              e.stopPropagation();
              setSaisie("");
            }
          }}
        />
      </div>

      <div className="lo-rail-liste" ref={liste}>
        {cherche ? (
          <Resultats liste={resultats} onReglage={onReglage} />
        ) : (
          <>
            {principales.map((r) => (
              <Entree
                key={r.id}
                label={r.label}
                active={courante === r.id}
                onClick={() => onRubrique(r.id)}
              />
            ))}
            {simple && (
              <button
                type="button"
                className="lo-rail-entree lo-rail-plus"
                aria-expanded={advancedOpen}
                onClick={() => updateProfile({ advancedOpen: !advancedOpen })}
              >
                Autres réglages
                <Icon name="caret-down" size={14} />
              </button>
            )}
            {simple && advancedOpen && (
              <div className="lo-rail-autres">
                {onNavigate &&
                  ECRANS.map((l) => (
                    <Entree
                      key={l.vue}
                      label={l.label}
                      active={false}
                      onClick={() => onNavigate(l.vue)}
                    />
                  ))}
                {autres.map((r) => (
                  <Entree
                    key={r.id}
                    label={r.label}
                    active={courante === r.id}
                    onClick={() => onRubrique(r.id)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <button
        type="button"
        className="lo-rail-mode"
        onClick={() => updateProfile({ mode: simple ? "expert" : "simple" })}
      >
        {simple ? "Passer en mode expert" : "Passer en mode simple"}
      </button>
    </nav>
  );
}
