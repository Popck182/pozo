import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./estilos.css";

const raiz = document.getElementById("raiz");
if (!raiz) {
  throw new Error("No está el contenedor de la página");
}

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
