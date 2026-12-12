import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

function App() {
  const [status, setStatus] = useState("Connecting…");
  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((h: { products: number }) => setStatus(`Ready, ${h.products} products`))
      .catch(() => setStatus("Can't reach the server"));
  }, []);
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-content-center gap-2 text-center text-ink">
      <h1 className="text-5xl font-bold">pod</h1>
      <p>{status}</p>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
