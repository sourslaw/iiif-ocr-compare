function tokenize(text) {
  if (!text) {
    return [];
  }

  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function compareTexts(azureText, tesseractText) {
  const azureWords = tokenize(azureText);
  const tesseractWords = tokenize(tesseractText);

  const azureSet = new Set(azureWords);
  const tesseractSet = new Set(tesseractWords);

  const overlapCount = [...azureSet].filter((word) => tesseractSet.has(word)).length;
  const overlapBase = Math.max(azureSet.size, tesseractSet.size, 1);
  const overlapPercent = Number(((overlapCount / overlapBase) * 100).toFixed(2));

  return {
    stats: {
      azureWordCount: azureWords.length,
      tesseractWordCount: tesseractWords.length,
      overlapPercent
    },
    diff: {
      onlyInAzure: [...azureSet].filter((word) => !tesseractSet.has(word)).sort(),
      onlyInTesseract: [...tesseractSet].filter((word) => !azureSet.has(word)).sort()
    }
  };
}
