import { type CloudProviderStatus, core } from "./core";

/**
 * Accorder à une extension le droit de lancer des commandes, puis démarrer sa
 * passerelle. Ses autres permissions ne bougent pas. Toujours sur un clic.
 */
export async function autoriserEtDemarrer(
  extensionId: string,
  provider: string,
): Promise<CloudProviderStatus> {
  const extension = (await core.listExtensions()).find((e) => e.id === extensionId);
  if (!extension) throw new Error("L'extension de cette passerelle n'est plus installée.");
  const accordees = extension.permissions.filter((p) => p.granted).map((p) => p.permission);
  if (!accordees.includes("shell")) {
    await core.setExtensionPermissions(extension.id, [...accordees, "shell"]);
  }
  return core.cloudProviderStart(provider);
}
