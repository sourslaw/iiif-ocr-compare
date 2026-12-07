import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";

describe("POST /api/ocr/compare", () => {
  it("returns compare report on happy path", async () => {
    const app = createApp({
      azureOcr: async () => "hello world",
      tesseractOcr: async () => "hello there"
    });

    const response = await request(app)
      .post("/api/ocr/compare")
      .send({
        pageId: "p1",
        pageLabel: "Page 1",
        imageUrl: "https://example.com/image.jpg"
      });

    expect(response.status).toBe(200);
    expect(response.body.page.label).toBe("Page 1");
    expect(response.body.stats).toEqual({
      azureWordCount: 2,
      tesseractWordCount: 2,
      overlapPercent: 50
    });
    expect(response.body.diff).toEqual({
      onlyInAzure: ["world"],
      onlyInTesseract: ["there"]
    });
    expect(response.body.runId).toBeTypeOf("string");
  });
});
