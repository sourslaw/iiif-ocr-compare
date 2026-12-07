import { describe, expect, it } from "vitest";
import { compareTexts } from "../src/utils/textDiff.js";

describe("compareTexts", () => {
  it("calculates word counts and overlap", () => {
    const result = compareTexts("hello world world", "hello there");

    expect(result.stats).toEqual({
      azureWordCount: 3,
      tesseractWordCount: 2,
      overlapPercent: 50
    });
    expect(result.diff.onlyInAzure).toEqual(["world"]);
    expect(result.diff.onlyInTesseract).toEqual(["there"]);
  });

  it("normalizes punctuation and casing", () => {
    const result = compareTexts("Hello, OCR!", "hello ocr");

    expect(result.stats.overlapPercent).toBe(100);
    expect(result.diff.onlyInAzure).toEqual([]);
    expect(result.diff.onlyInTesseract).toEqual([]);
  });
});
