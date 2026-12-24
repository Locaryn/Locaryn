import { useEffect, useState } from "react";
import { type InstalledExtension, core } from "../../lib/core";
import { DynamicPluginWidget } from "./DynamicPluginWidget";
import { type ResolvedSlotContribution, getSlotContributions } from "./SlotRegistry";

interface Props {
  name: string;
  context?: {
    input?: string;
    setInput?: (text: string | ((prev: string) => string)) => void;
    send?: () => void;
    canCompose?: boolean;
    [key: string]: unknown;
  };
  extensions?: InstalledExtension[];
  className?: string;
  itemClassName?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
  /** Ne garder que certaines contributions (celles d'un fournisseur précis). */
  filter?: (c: ResolvedSlotContribution) => boolean;
}

export function ExtensionSlot({
  name,
  context,
  extensions: propExtensions,
  className,
  itemClassName,
  style,
  children,
  filter,
}: Props) {
  const [extensions, setExtensions] = useState<InstalledExtension[]>(propExtensions || []);

  useEffect(() => {
    if (propExtensions) {
      setExtensions(propExtensions);
      return;
    }

    let cancelled = false;
    const fetchExtensions = () => {
      core
        .listExtensions()
        .then((list) => {
          if (!cancelled) setExtensions(list);
        })
        .catch(() => {
          if (!cancelled) setExtensions([]);
        });
    };

    fetchExtensions();
    window.addEventListener("locaryn:extensions-changed", fetchExtensions);
    return () => {
      cancelled = true;
      window.removeEventListener("locaryn:extensions-changed", fetchExtensions);
    };
  }, [propExtensions]);

  const toutes = getSlotContributions(extensions, name);
  const contributions = filter ? toutes.filter(filter) : toutes;

  // Le composeur ne se laisse pas déplacer : chaque élément d'extension y tient
  // dans une case de taille fixe, quoi qu'il dessine (voir `.locaryn-extension-case`).
  const compact = name.startsWith("composer.");

  if (contributions.length === 0) {
    return children ? <>{children}</> : null;
  }

  return (
    <div
      className={`locaryn-extension-slot ${compact ? "locaryn-extension-slot--borne" : ""} ${className || ""}`.trim()}
      data-slot={name}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "6px",
        ...style,
      }}
    >
      {contributions.map((c) => (
        <DynamicPluginWidget
          key={`${c.extensionId}:${c.id}`}
          contribution={c}
          context={context}
          className={itemClassName}
          compact={compact}
        />
      ))}
      {children}
    </div>
  );
}
