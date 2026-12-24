/** D'où viennent les paquets que le serveur sait installer. */
export const ECOSYSTEMES = [
  { value: "locaryn", label: "Locaryn" },
  { value: "gemini_cli", label: "Gemini CLI" },
  { value: "opencode", label: "OpenCode" },
] as const;

export function ecosysteme(id: string | undefined): string {
  return ECOSYSTEMES.find((e) => e.value === id)?.label ?? id ?? "";
}
