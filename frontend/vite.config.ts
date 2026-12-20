import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), "");
  const backendOrigin = process.env.VITE_BACKEND_ORIGIN
    || fileEnv.VITE_BACKEND_ORIGIN
    || "http://127.0.0.1:3001";
  const configuredAllowedHosts = (
    process.env.VITE_ALLOWED_HOSTS
    || fileEnv.VITE_ALLOWED_HOSTS
    || ""
  )
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);
  const allowedHosts = [...new Set(["localhost", "127.0.0.1", ...configuredAllowedHosts])];

  return {
    server: {
      host: "0.0.0.0",
      port: 5173,
      allowedHosts,
      proxy: {
        "/api": { target: backendOrigin, changeOrigin: true },
        "/uploads": { target: backendOrigin, changeOrigin: true }
      }
    },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      includeAssets: ["icon.svg"],
      manifest: {
        name: "Gestion de Mantenimiento",
        short_name: "Mantenimiento",
        description: "Gestion de ordenes de trabajo de planta",
        theme_color: "#0f172a",
        background_color: "#0f172a",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }
        ]
      }
    })
  ]
  };
});
