function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function countMatches(text, query) {
  if (!text || !query) {
    return 0;
  }

  const regex = new RegExp(escapeRegExp(query), "gi");
  return [...text.matchAll(regex)].length;
}

export function splitHighlightedText(text, query) {
  if (!query || !text) {
    return [{ text: text || "(empty)", isMatch: false }];
  }

  const regex = new RegExp(`(${escapeRegExp(query)})`, "gi");
  const parts = text.split(regex);
  const lowerQuery = query.toLowerCase();

  return parts.map((part) => ({
    text: part,
    isMatch: part.toLowerCase() === lowerQuery
  }));
}
