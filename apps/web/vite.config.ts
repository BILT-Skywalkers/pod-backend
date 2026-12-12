import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `netlify dev` ignores the server's `path` setting, so on port 8888 it swallows Vite's own files.
// In dev, open Vite's port; it passes API and socket traffic to Netlify. Production isn't affected.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/api": "http://localhost:8888",
      "/ws": { target: "ws://localhost:8888", ws: true },
    },
  },
});
