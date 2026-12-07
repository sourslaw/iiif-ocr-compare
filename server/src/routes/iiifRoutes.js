import { AppError } from "../errors.js";
import { getApiBaseUrl } from "../utils/http.js";

export function registerIiifRoutes(app, store) {
  app.get("/api/iiif/search/:runId", async (req, res, next) => {
    try {
      const runId = String(req.params.runId ?? "");
      const q = String(req.query.q ?? "").trim();

      if (!runId) {
        throw new AppError("runId is required.", 400);
      }

      const run = store.get(runId);
      if (!run) {
        throw new AppError("Run not found. Run compare again and retry search.", 404);
      }

      const endpointId = `/api/iiif/search/${encodeURIComponent(runId)}`;
      if (!q) {
        res.json({
          "@context": "http://iiif.io/api/search/1/context.json",
          "@id": endpointId,
          "@type": "sc:AnnotationList",
          resources: [],
          hits: [],
          boxes: []
        });
        return;
      }

      const queryLower = q.toLowerCase();
      const matches = run.azureWordBoxes.filter((word) => word.text.toLowerCase().includes(queryLower));
      const canvasId = run.iiifCanvasId || "canvas";
      const baseUrl = getApiBaseUrl(req);
      const searchBaseId = `${baseUrl}${endpointId}?q=${encodeURIComponent(q)}`;

      const resources = matches.map((word, index) => {
        const annotationId = `${searchBaseId}#annotation-${index + 1}`;
        return {
          "@id": annotationId,
          "@type": "oa:Annotation",
          motivation: "oa:highlighting",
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

  app.get("/api/iiif/manifest", async (req, res, next) => {
    try {
      const runId = String(req.query.runId ?? "");
      if (!runId) {
        throw new AppError("runId is required.", 400);
      }

      const run = store.get(runId);
      if (!run) {
        throw new AppError("Run not found. Run compare again.", 404);
      }

      const page = run.report?.page ?? {};
      const canvasId = run.iiifCanvasId || `${getApiBaseUrl(req)}/api/iiif/canvas/${encodeURIComponent(runId)}`;
      const pageLabel = page.label || "Compared page";
      const baseUrl = getApiBaseUrl(req);
      const manifestId = `${baseUrl}/api/iiif/manifest?runId=${encodeURIComponent(runId)}`;
      const searchServiceId = `${baseUrl}/api/iiif/search/${encodeURIComponent(runId)}`;
      const canvasWidth = Number(page.width) || 1000;
      const canvasHeight = Number(page.height) || 1000;
      const proxiedImageUrl = page.imageUrl ? `${baseUrl}/api/image/proxy?url=${encodeURIComponent(page.imageUrl)}` : null;

      res.json({
        "@context": "http://iiif.io/api/presentation/2/context.json",
        "@id": manifestId,
        "@type": "sc:Manifest",
        label: `IIIF OCR Compare - ${pageLabel}`,
        service: {
          "@context": "http://iiif.io/api/search/1/context.json",
          "@id": searchServiceId,
          profile: "http://iiif.io/api/search/1/search"
        },
        sequences: [
          {
            "@id": `${manifestId}/sequence/normal`,
            "@type": "sc:Sequence",
            canvases: [
              {
                "@id": canvasId,
                "@type": "sc:Canvas",
                label: pageLabel,
                width: canvasWidth,
                height: canvasHeight,
                images: [
                  {
                    "@id": `${manifestId}/annotation/image`,
                    "@type": "oa:Annotation",
                    motivation: "sc:painting",
                    on: canvasId,
                    resource: {
                      "@id": proxiedImageUrl || page.imageUrl,
                      "@type": "dctypes:Image",
                      format: "image/jpeg",
                      width: canvasWidth,
                      height: canvasHeight
                    }
                  }
                ]
              }
            ]
          }
        ]
      });
    } catch (error) {
      next(error);
    }
  });
}
