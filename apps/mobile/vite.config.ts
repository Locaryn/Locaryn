import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** Le chemin absolu d'un morceau de packages-ui. */
const partage = (chemin: string) =>
  fileURLToPath(new URL(`../../packages-ui/${chemin}`, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Les mêmes composants que l'application de bureau : un seul dessin par
      // idée, dans les deux interfaces. Chemin absolu : en relatif, la
      // compilation passe mais le serveur de développement ne résout rien.
      "@locaryn/ui-core": partage("core/src/index.tsx"),
      "@locaryn/ui-chat": partage("chat/src/index.tsx"),
    },
  },
  clearScreen: false,
  // A phone reaches the dev server across the network, so unlike the desktop
  // one it cannot be bound to loopback.
  server: { port: 1422, strictPort: true, host: "0.0.0.0" },
});
