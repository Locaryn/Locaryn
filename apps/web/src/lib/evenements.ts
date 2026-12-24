/** Les événements d'une réponse en cours, tels que le service les diffuse. */

import type { DemandeAccord, PartDeContexte } from "./types";

export type EvenementReponse =
  | { type: "message_start"; message_id: string }
  | { type: "token"; text: string }
  | { type: "tool_call"; call_id: string; tool: string; args: unknown }
  | ({ type: "tool_approval" } & DemandeAccord)
  | { type: "tool_output"; call_id: string; text: string }
  | { type: "tool_result"; call_id: string; ok: boolean; output: string }
  | { type: "tool_draft"; tool: string; path: string | null; chars: number }
  | { type: "artifact"; artifact_id: string; kind: string }
  | {
      type: "media_pending";
      call_id: string;
      kind: string;
      count: number;
      width: number | null;
      height: number | null;
    }
  | { type: "task_update"; task_id: string; status: string; progress: number }
  | { type: "context_compaction"; phase: string; detail: string }
  | { type: "log"; level: "trace" | "debug" | "info" | "warn" | "error"; msg: string }
  | { type: "timings"; generated_tokens: number; generation_tokens_per_sec: number }
  | { type: "mail_read"; ids: string[] }
  | {
      type: "context_usage";
      window: number;
      parts: PartDeContexte[];
      deferred_tokens: number;
      deferred_count: number;
    }
  | { type: "message_end"; duration_ms: number }
  // Ce que cette page n'affiche pas : aperçu du bureau, moteur changé.
  | { type: "preview_update" }
  | { type: "provider_changed" };

/** Un point d'avancement d'un téléchargement de modèle, ou son résultat. */
export type EvenementTelechargement = {
  done?: boolean;
  error?: string;
  name?: string;
  size?: number;
  downloaded?: number;
  total?: number | null;
  percentage?: number | null;
  message?: string | null;
};
