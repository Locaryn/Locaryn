import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ConfirmEmpreinte } from "./components/ConfirmEmpreinte";
import { ConnectIntentModal } from "./components/ConnectIntentModal";
import "./lib/noReload";
import "./lib/pluginBridge";
import "./lib/selectionScope";
import "./styles/global.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root not found");
createRoot(root).render(
  <StrictMode>
    <App />
    {/* Demande de connexion `locaryn://connect` : au-dessus de tout, gate
        d'authentification compris — le .exe du serveur peut ouvrir une app
        pas encore connectée, et la demande doit rester visible. */}
    <ConnectIntentModal />
    {/* Vérification d'un serveur saisi à la main, avant tout mot de passe. */}
    <ConfirmEmpreinte />
  </StrictMode>,
);
