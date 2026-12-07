import express from "express";
import cors from "cors";
import { v4 as uuid } from "uuid";
import { loadManifestFromUrl } from "./services/iiif.js";
import { azureOcr, tesseractOcr } from "./services/ocr.js";
import { compareTexts } from "./utils/textDiff.js";
import { AppError } from "./errors.js";

export function createApp(deps = {}) {
  const app = express();
  const runStore = new Map();
  const runLimit = 100;

  const runAzureOcr = deps.azureOcr ?? azureOcr;
  const runTesseractOcr = deps.tesseractOcr ?? tesseractOcr;

  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  app.post("/api/manifest/load", async (req, res, next) => {
    try {
      const { manifestUrl } = req.body ?? {};
      const data = await loadManifestFromUrl(manifestUrl);
      res.json(data);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/ocr/compare", async (req, res, next) => {
    try {
      const { pageId, pageLabel, imageUrl } = req.body ?? {};

      if (!imageUrl) {
        throw new AppError("imageUrl is required.", 400);
      }

      const [azureText, tesseractText] = await Promise.all([runAzureOcr(imageUrl), runTesseractOcr(imageUrl)]);
      const { stats, diff } = compareTexts(azureText, tesseractText);

      const runId = uuid();
      const report = {
        runId,
        createdAt: new Date().toISOString(),
        page: {
          id: pageId ?? null,
          label: pageLabel ?? null,
          imageUrl
        },
        azureText,
        tesseractText,
        stats,
        diff
      };

      runStore.set(runId, report);
      if (runStore.size > runLimit) {
        const oldestRunId = runStore.keys().next().value;
        runStore.delete(oldestRunId);
      }

      res.json(report);
    } catch (error) {
      next(error);
    }
  });

  app.use((error, _req, res, _next) => {
    const status = Number(error?.status) || 500;
    const message = error?.message || "Unexpected server error.";
    res.status(status).json({ error: message });
  });

  return app;
}
