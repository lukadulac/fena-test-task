import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // The browser only talks to the Vite dev server; /api is forwarded to the API.
    proxy: {
      "/api": "http://localhost:3000",
    },
  },
});
