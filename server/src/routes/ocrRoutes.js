import { v4 as uuid } from "uuid";
import { AppError } from "../errors.js";
import { azureOcr, tesseractOcr } from "../services/ocr.js";
import { refineOcrTextWithAzureOpenAi } from "../services/llm.js";
import { compareTexts } from "../utils/textDiff.js";
import { getApiBaseUrl } from "../utils/http.js";
import { getWordBoxFromPolygon, normalizeAzureResult } from "../utils/ocrResults.js";

export function registerOcrRoutes(app, store, deps = {}) {
  const runAzureOcr = deps.azureOcr ?? azureOcr;
  const runTesseractOcr = deps.tesseractOcr ?? tesseractOcr;
  const runLlmRefine = deps.refineOcrTextWithAzureOpenAi ?? refineOcrTextWithAzureOpenAi;

  app.post("/api/ocr/compare", async (req, res, next) => {
    try {
      const { pageId, pageLabel, imageUrl, pageWidth, pageHeight, aiRefine } = req.body ?? {};

      if (!imageUrl) {
        throw new AppError("imageUrl is required.", 400);
      }

      const [azureRaw, tesseractText] = await Promise.all([runAzureOcr(imageUrl), runTesseractOcr(imageUrl)]);
      const azureResult = normalizeAzureResult(azureRaw);
      const azureText = azureResult.text;
      const { stats, diff } = compareTexts(azureText, tesseractText);
      const refineEnabled = aiRefine?.enabled === true;
      const customPrompt = typeof aiRefine?.prompt === "string" ? aiRefine.prompt.trim() : "";
      const llmRefine = refineEnabled
        ? await runLlmRefine({
            azureText,
            tesseractText,
            pageLabel: pageLabel ?? "",
            customPrompt
          })
        : null;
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
      const baseUrl = getApiBaseUrl(req);
      const iiifCanvasId = `${baseUrl}/api/iiif/canvas/${encodeURIComponent(runId)}`;
      const report = {
        runId,
        createdAt: new Date().toISOString(),
        page: {
          id: pageId ?? null,
          label: pageLabel ?? null,
          imageUrl,
          width: Number(pageWidth) || null,
          height: Number(pageHeight) || null
        },
        azureText,
        tesseractText,
        stats,
        diff,
        azureAnalysis: {
          isHandwritten: azureResult.isHandwritten,
          handwrittenConfidence: azureResult.handwrittenConfidence
        },
        llmRefine: llmRefine
          ? {
              enabled: true,
              ...llmRefine
            }
          : { enabled: false },
        iiifSearch: {
          runId,
          hasWordBoxes: azureWordBoxes.length > 0,
          manifestUrl: `${baseUrl}/api/iiif/manifest?runId=${encodeURIComponent(runId)}`,
          canvasId: iiifCanvasId
        }
      };

      store.set(runId, {
        report,
        azureWordBoxes,
        iiifCanvasId
      });

      res.json(report);
    } catch (error) {
      next(error);
    }
  });
}
