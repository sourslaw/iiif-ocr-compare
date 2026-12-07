import { AppError } from "../errors.js";

function getLabel(label, fallback) {
  if (!label) {
    return fallback;
  }

  if (typeof label === "string") {
    return label;
  }

  if (Array.isArray(label)) {
    return label[0] ?? fallback;
  }

  if (typeof label === "object") {
    const firstLanguage = Object.values(label)[0];
    if (Array.isArray(firstLanguage) && firstLanguage.length > 0) {
      return String(firstLanguage[0]);
    }
  }

  return fallback;
}

function parseV3(manifest) {
  const canvases = manifest.items ?? [];

  return canvases
    .map((canvas, index) => {
      const imageUrl = canvas?.items?.[0]?.items?.[0]?.body?.id ?? canvas?.items?.[0]?.items?.[0]?.body?.["@id"];
      if (!imageUrl) {
        return null;
      }

      return {
        id: canvas.id ?? canvas["@id"] ?? `page-${index + 1}`,
        label: getLabel(canvas.label, `Page ${index + 1}`),
        imageUrl,
        width: Number(canvas.width) || null,
        height: Number(canvas.height) || null
      };
    })
    .filter(Boolean);
}

function parseV2(manifest) {
  const canvases = manifest?.sequences?.[0]?.canvases ?? [];

  return canvases
    .map((canvas, index) => {
      const imageUrl = canvas?.images?.[0]?.resource?.["@id"] ?? canvas?.images?.[0]?.resource?.id;
      if (!imageUrl) {
        return null;
      }

      return {
        id: canvas["@id"] ?? canvas.id ?? `page-${index + 1}`,
        label: getLabel(canvas.label, `Page ${index + 1}`),
        imageUrl,
        width: Number(canvas.width) || null,
        height: Number(canvas.height) || null
      };
    })
    .filter(Boolean);
}

export async function loadManifestFromUrl(manifestUrl) {
  if (!manifestUrl) {
    throw new AppError("Manifest URL is required.", 400);
  }

  const { manifest, resolvedManifestUrl } = await fetchManifestJson(manifestUrl);

  const pages = Array.isArray(manifest.items) ? parseV3(manifest) : parseV2(manifest);
  if (!pages.length) {
    throw new AppError("No pages with image URLs were found in this manifest.", 400);
  }

  return {
    manifestLabel: getLabel(manifest.label, "Untitled manifest"),
    manifestUrl: resolvedManifestUrl,
    pages
  };
}

export async function fetchManifestJson(manifestUrl) {
  let url;
  try {
    url = new URL(manifestUrl);
  } catch {
    throw new AppError("Manifest URL is invalid.", 400);
  }

  const response = await fetch(url);
  if (!response.ok) {
    throw new AppError(`Failed to load manifest (${response.status}).`, 400);
  }

  try {
    return {
      manifest: await response.json(),
      resolvedManifestUrl: response.url
    };
  } catch {
    throw new AppError("Manifest response is not valid JSON.", 400);
  }
}
