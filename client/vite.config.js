import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig(({ mode }) => {
  const projectRoot = path.resolve(process.cwd(), "..");
  const env = loadEnv(mode, projectRoot, "");
  const clientPort = Number(env.VITE_DEV_PORT) || 5173;
  const apiProxyTarget = env.VITE_API_PROXY_TARGET || "http://localhost:3001";

  return {
    plugins: [react()],
    server: {
      port: clientPort,
      proxy: {
        "/api": apiProxyTarget
      }
    }
  };
});
