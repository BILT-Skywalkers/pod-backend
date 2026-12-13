import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { OneAddressRouter } from "./lib/router.tsx";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/screens.css";
import "./styles/live.css";
import "./styles/look.css";
import "./styles/liquid.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <OneAddressRouter>
      <App />
    </OneAddressRouter>
  </StrictMode>,
);
