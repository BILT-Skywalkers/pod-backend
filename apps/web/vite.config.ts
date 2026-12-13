import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Bilt's hackathon sign-in only returns to http://localhost:45454/callback, so the dev page runs on 45454 and
// /callback goes to the API's callback route.
// `netlify dev` ignores the server's `path` setting, so on port 8888 it swallows Vite's own files.
// In dev, open Vite's port; it passes API and socket traffic to Netlify. Production isn't affected.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 45454,
    strictPort: true,
    proxy: {
      "/callback": {
        target: "http://localhost:8888",
        rewrite: (p) => p.replace(/^\/callback/, "/api/auth/bilt/callback"),
      },
      "/api": "http://localhost:8888",
      "/ws": { target: "ws://localhost:8888", ws: true },
    },
  },
});
