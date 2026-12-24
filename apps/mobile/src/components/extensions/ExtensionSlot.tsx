import type { PhoneExtension } from "../../lib/core";
import { type ContexteEmplacement, DynamicPluginWidget } from "./DynamicPluginWidget";
import { getSlotContributions } from "./SlotRegistry";

type Props = {
  name: string;
  context?: ContexteEmplacement;
  extensions: PhoneExtension[];
};

/** Ce que les extensions actives posent à cet endroit de l'interface. */
export function ExtensionSlot({ name, context, extensions }: Props) {
  const contributions = getSlotContributions(extensions, name);
  if (contributions.length === 0) return null;
  return (
    <div className="locaryn-extension-slot">
      {contributions.map((c) => (
        <DynamicPluginWidget key={`${c.extensionId}:${c.id}`} contribution={c} context={context} />
      ))}
    </div>
  );
}
