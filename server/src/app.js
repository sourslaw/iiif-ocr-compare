import express from "express";
import cors from "cors";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerManifestRoutes } from "./routes/manifestRoutes.js";
import { registerOcrRoutes } from "./routes/ocrRoutes.js";
import { registerIiifRoutes } from "./routes/iiifRoutes.js";
import { createRunStore } from "./store/runStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uvDistPathCandidates = [
  path.resolve(__dirname, "../node_modules/universalviewer/dist"),
  path.resolve(__dirname, "../../node_modules/universalviewer/dist")
];
const uvDistPath = uvDistPathCandidates.find((candidate) => existsSync(candidate));
const clientDistPath = path.resolve(__dirname, "../../client/dist");
const hasClientDist = existsSync(clientDistPath);

export function createApp(deps = {}) {
  const app = express();
  const runStore = createRunStore(100);

  app.set("trust proxy", true);
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  if (uvDistPath) {
    app.use("/uv", express.static(uvDistPath));
  }

  if (hasClientDist) {
    app.use(express.static(clientDistPath));
  }

  registerManifestRoutes(app);
  registerOcrRoutes(app, runStore, deps);
  registerIiifRoutes(app, runStore);

  if (hasClientDist) {
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api") || req.path.startsWith("/uv")) {
        return next();
      }
      return res.sendFile(path.join(clientDistPath, "index.html"));
    });
  }

  app.use((error, _req, res, _next) => {
    const status = Number(error?.status) || 500;
    const message = error?.message || "Unexpected server error.";
    res.status(status).json({ error: message });
  });

  return app;
}
