import { AppError } from "../errors.js";

export function getApiBaseUrl(req) {
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
  const protocol = forwardedProto || req.protocol;
  const host = forwardedHost || req.get("host");
  return `${protocol}://${host}`;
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
