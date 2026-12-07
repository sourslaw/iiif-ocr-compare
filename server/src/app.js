import express from "express";
import cors from "cors";
import { v4 as uuid } from "uuid";
import { fetchManifestJson, loadManifestFromUrl } from "./services/iiif.js";
import { azureOcr, tesseractOcr } from "./services/ocr.js";
import { compareTexts } from "./utils/textDiff.js";
import { AppError } from "./errors.js";

function getWordBoxFromPolygon(polygon = []) {
  const points = polygon
    .map((point) => {
      if (Array.isArray(point) && point.length >= 2) {
        return { x: Number(point[0]), y: Number(point[1]) };
      }

      return { x: Number(point?.x), y: Number(point?.y) };
    })
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));

  if (!points.length) {
    return null;
  }

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  return {
    x: Math.round(minX),
    y: Math.round(minY),
    w: Math.max(1, Math.round(maxX - minX)),
    h: Math.max(1, Math.round(maxY - minY))
  };
}

function normalizeAzureResult(azureResult) {
  if (typeof azureResult === "string") {
    return { text: azureResult, words: [] };
  }

  if (azureResult && typeof azureResult === "object") {
    return {
      text: String(azureResult.text ?? ""),
      words: Array.isArray(azureResult.words) ? azureResult.words : []
    };
  }

  return { text: "", words: [] };
}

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

  app.get("/api/manifest/proxy", async (req, res, next) => {
    try {
      const manifestUrl = req.query.url;
      if (typeof manifestUrl !== "string" || !manifestUrl.trim()) {
        throw new AppError("Manifest URL is required.", 400);
      }

      const { manifest } = await fetchManifestJson(manifestUrl);
      res.type("application/json").send(JSON.stringify(manifest));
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

      const [azureRaw, tesseractText] = await Promise.all([runAzureOcr(imageUrl), runTesseractOcr(imageUrl)]);
      const azureResult = normalizeAzureResult(azureRaw);
      const azureText = azureResult.text;
      const { stats, diff } = compareTexts(azureText, tesseractText);
      const azureWordBoxes = azureResult.words
        .map((word) => {
          const box = getWordBoxFromPolygon(word.polygon);
          if (!box || !word.text) {
            return null;
          }

          return {
            text: String(word.text),
            ...box
          };
        })
        .filter(Boolean);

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
        diff,
        iiifSearch: {
          runId,
          hasWordBoxes: azureWordBoxes.length > 0
        }
      };

      runStore.set(runId, {
        report,
        azureWordBoxes
      });
      if (runStore.size > runLimit) {
        const oldestRunId = runStore.keys().next().value;
        runStore.delete(oldestRunId);
      }

      res.json(report);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/iiif/search", async (req, res, next) => {
    try {
      const runId = String(req.query.runId ?? "");
      const q = String(req.query.q ?? "").trim();

      if (!runId) {
        throw new AppError("runId is required.", 400);
      }
      if (!q) {
        throw new AppError("q is required.", 400);
      }

      const run = runStore.get(runId);
      if (!run) {
        throw new AppError("Run not found. Run compare again and retry search.", 404);
      }

      const queryLower = q.toLowerCase();
      const matches = run.azureWordBoxes.filter((word) => word.text.toLowerCase().includes(queryLower));
      const canvasId = run.report?.page?.id || run.report?.page?.imageUrl || "canvas";
      const searchBaseId = `/api/iiif/search?runId=${encodeURIComponent(runId)}&q=${encodeURIComponent(q)}`;

      const resources = matches.map((word, index) => {
        const annotationId = `${searchBaseId}#annotation-${index + 1}`;
        return {
          "@id": annotationId,
          "@type": "oa:Annotation",
          motivation: "sc:painting",
          resource: {
            "@type": "cnt:ContentAsText",
            chars: word.text
          },
          on: `${canvasId}#xywh=${word.x},${word.y},${word.w},${word.h}`
        };
      });

      res.json({
        "@context": "http://iiif.io/api/search/1/context.json",
        "@id": searchBaseId,
        "@type": "sc:AnnotationList",
        resources,
        hits: resources.map((annotation) => ({
          "@type": "search:Hit",
          annotations: [annotation["@id"]],
          match: q
        })),
        boxes: matches
      });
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
