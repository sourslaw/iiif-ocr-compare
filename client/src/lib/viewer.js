export function getUniversalViewerUrl(manifestUrl, canvasIndex, query) {
  if (!manifestUrl) {
    return "";
  }

  let apiBase = window.location.origin;
  try {
    apiBase = new URL(manifestUrl).origin;
  } catch {
    apiBase = (import.meta.env.VITE_API_PROXY_TARGET || window.location.origin).replace(/\/$/, "");
  }

  const suffix = canvasIndex > 1 ? `&cv=${canvasIndex}` : "";
  const search = query ? `&q=${encodeURIComponent(query)}` : "";
  return `${apiBase}/uv/uv.html#?manifest=${encodeURIComponent(manifestUrl)}${suffix}${search}`;
}

export function getProxiedImageUrl(imageUrl) {
  if (!imageUrl) {
    return "";
  }

  return `/api/image/proxy?url=${encodeURIComponent(imageUrl)}`;
}
