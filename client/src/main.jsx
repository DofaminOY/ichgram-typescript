import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./app/App";
import "./styles/tokens.css";
import "./styles/reset.css";
import "./styles/globals.css";
// Находим корневой HTML-элемент для подключения React.
const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("React root element was not found");
createRoot(rootElement).render(
    <StrictMode>
        <BrowserRouter>
            <App />
        </BrowserRouter>
    </StrictMode>,
);
