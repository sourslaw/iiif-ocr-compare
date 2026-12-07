import { AppError } from "../errors.js";

export function getApiBaseUrl(req) {
  return `${req.protocol}://${req.get("host")}`;
}

export function getHttpUrlOrThrow(rawUrl) {
  try {
    const url = new URL(String(rawUrl ?? ""));
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new AppError("Only http/https URLs are supported.", 400);
    }

    return url;
  } catch {
    throw new AppError("URL is invalid.", 400);
  }
}
