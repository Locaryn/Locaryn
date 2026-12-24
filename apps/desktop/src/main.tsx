import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AppContextMenu } from "./components/AppContextMenu";
import { ConfirmEmpreinte } from "./components/ConfirmEmpreinte";
import { ConnectIntentModal } from "./components/ConnectIntentModal";
import "./lib/noReload";
import "./lib/pluginBridge";
import "./lib/selectionScope";
import "./lib/sansSaisieAuto";
import "./styles/global.css";
import "./styles/question.css";
import "./styles/chat.css";
import "./styles/agents.css";
import "./styles/coque.css";
import "./styles/reglages.css";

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
    {/* Le clic droit de l'application, à la place du menu du navigateur — sur
        tous les écrans, y compris la vérification et la connexion. */}
    <AppContextMenu />
  </StrictMode>,
);
