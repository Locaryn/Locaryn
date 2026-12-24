import { type CatalogSnapshot, type CatalogSource, core } from "../../../lib/core";
import { echecVisible } from "../../../lib/messages";
import { MenuActions } from "../MenuActions";
import { LigneBascule, RepliReglages } from "../Reglage";

type Props = {
  sources: CatalogSource[];
  catalogue: CatalogSnapshot | null;
  onSources: (sources: CatalogSource[]) => void;
  onAjouter: () => void;
};

/** D'où viennent les paquets de « Découvrir ». */
export function SourcesCatalogue({ sources, catalogue, onSources, onAjouter }: Props) {
  return (
    <RepliReglages titre="Sources" aide="Les catalogues lus pour remplir cette liste.">
      {sources.map((s) => {
        const statut = catalogue?.sources.find((x) => x.source.id === s.id);
        return (
          <LigneBascule
            key={s.id}
            nom={<span data-no-translate>{s.label}</span>}
            aide={
              statut?.error ??
              (statut ? `${statut.entry_count} paquet${statut.entry_count > 1 ? "s" : ""}` : s.url)
            }
            actif={s.enabled}
            onChange={(v) => {
              core
                .setCatalogSourceEnabled(s.id, v)
                .then(onSources)
                .catch(echecVisible("Source de catalogue"));
            }}
          >
            {!s.builtin && (
              <MenuActions
                label={`Autres actions pour ${s.label}`}
                actions={[
                  {
                    icon: "trash",
                    label: "Retirer",
                    danger: true,
                    onClick: () => {
                      core
                        .removeCatalogSource(s.id)
                        .then(onSources)
                        .catch(echecVisible("Source de catalogue"));
                    },
                  },
                ]}
              />
            )}
          </LigneBascule>
        );
      })}
      <button type="button" className="lo-suite" onClick={onAjouter}>
        Ajouter une source
      </button>
    </RepliReglages>
  );
}
