export function getWordBoxFromPolygon(polygon = []) {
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

export function normalizeAzureResult(azureResult) {
  if (typeof azureResult === "string") {
    return { text: azureResult, words: [], isHandwritten: false, handwrittenConfidence: null };
  }

  if (azureResult && typeof azureResult === "object") {
    const rawConfidence = Number(azureResult.handwrittenConfidence);
    return {
      text: String(azureResult.text ?? ""),
      words: Array.isArray(azureResult.words) ? azureResult.words : [],
      isHandwritten: azureResult.isHandwritten === true,
      handwrittenConfidence: Number.isFinite(rawConfidence) ? rawConfidence : null
    };
  }

  return { text: "", words: [], isHandwritten: false, handwrittenConfidence: null };
}
