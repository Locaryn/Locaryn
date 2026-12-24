import { Messages } from "@locaryn/ui-core";
import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { guetterInstallation } from "./lib/installation";
import { appliquerTheme, lireTheme } from "./lib/theme";
import "./styles.css";

// Avant le premier dessin : la page n'apparaît jamais dans le mauvais thème.
appliquerTheme(lireTheme());
guetterInstallation();

// La coque reste disponible hors ligne une fois visitée. Le navigateur ne
// l'accepte qu'en HTTPS ou sur cette machine ; ailleurs la page marche sans.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("/sw.js")
    .catch((e: unknown) => console.warn("Mode hors ligne indisponible :", e));
}

const racine = document.getElementById("root");
if (!racine) throw new Error("La page n'a pas d'élément #root.");
ReactDOM.createRoot(racine).render(
  <React.StrictMode>
    <App />
    <Messages />
  </React.StrictMode>,
);
