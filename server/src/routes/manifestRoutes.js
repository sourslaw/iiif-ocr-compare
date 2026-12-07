import { AppError } from "../errors.js";
import { fetchManifestJson, loadManifestFromUrl } from "../services/iiif.js";
import { getHttpUrlOrThrow } from "../utils/http.js";

export function registerManifestRoutes(app) {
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

  app.get("/api/image/proxy", async (req, res, next) => {
    try {
      const rawUrl = req.query.url;
      if (typeof rawUrl !== "string" || !rawUrl.trim()) {
        throw new AppError("Image URL is required.", 400);
      }

      const imageUrl = getHttpUrlOrThrow(rawUrl);
      const response = await fetch(imageUrl);
      if (!response.ok) {
        throw new AppError(`Failed to load image (${response.status}).`, 400);
      }

      const contentType = response.headers.get("content-type") || "application/octet-stream";
      const buffer = Buffer.from(await response.arrayBuffer());
      res.set("Content-Type", contentType);
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  });
}
