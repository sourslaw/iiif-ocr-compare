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

  it("returns IIIF-style search hits for OCR word boxes", async () => {
    const app = createApp({
      azureOcr: async () => ({
        text: "hello world",
        words: [
          {
            text: "hello",
            polygon: [
              { x: 10, y: 20 },
              { x: 30, y: 20 },
              { x: 30, y: 40 },
              { x: 10, y: 40 }
            ]
          }
        ]
      }),
      tesseractOcr: async () => "hello world"
    });

    const compareResponse = await request(app)
      .post("/api/ocr/compare")
      .send({
        pageId: "canvas-1",
        pageLabel: "Page 1",
        imageUrl: "https://example.com/image.jpg"
      });

    const searchResponse = await request(app).get(`/api/iiif/search/${compareResponse.body.runId}?q=hello`);

    expect(searchResponse.status).toBe(200);
    expect(searchResponse.body.resources).toHaveLength(1);
    expect(searchResponse.body.resources[0].on).toMatch(/#xywh=10,20,20,20$/);
    expect(searchResponse.body.boxes[0].text).toBe("hello");
  });

  it("returns generated IIIF manifest for a run", async () => {
    const app = createApp({
      azureOcr: async () => ({
        text: "hello",
        words: []
      }),
      tesseractOcr: async () => "hello"
    });

    const compareResponse = await request(app)
      .post("/api/ocr/compare")
      .send({
        pageId: "canvas-1",
        pageLabel: "Page 1",
        imageUrl: "https://example.com/image.jpg"
      });

    const manifestResponse = await request(app).get(`/api/iiif/manifest?runId=${compareResponse.body.runId}`);

    expect(manifestResponse.status).toBe(200);
    expect(manifestResponse.body["@type"]).toBe("sc:Manifest");
    expect(manifestResponse.body.service["@id"]).toContain(`/api/iiif/search/${compareResponse.body.runId}`);
  });

  it("returns optional LLM refined output when enabled", async () => {
    const app = createApp({
      azureOcr: async () => "helo wrld",
      tesseractOcr: async () => "hello world",
      refineOcrTextWithAzureOpenAi: async () => ({
        refinedText: "hello world",
        uncertainTokens: ["wrld"],
        edits: [{ original: "wrld", corrected: "world", reason: "Common OCR misspelling" }],
        promptUsed: "Pretend you are an expert historian.",
        modelLabel: "ocr-refine-gpt"
      })
    });

    const response = await request(app)
      .post("/api/ocr/compare")
      .send({
        pageId: "p1",
        pageLabel: "Page 1",
        imageUrl: "https://example.com/image.jpg",
        aiRefine: {
          enabled: true,
          prompt: "Pretend you are an expert historian."
        }
      });

    expect(response.status).toBe(200);
    expect(response.body.llmRefine.enabled).toBe(true);
    expect(response.body.llmRefine.refinedText).toBe("hello world");
    expect(response.body.llmRefine.edits).toHaveLength(1);
    expect(response.body.llmRefine.modelLabel).toBe("ocr-refine-gpt");
  });

  it("returns Azure handwritten analysis flags", async () => {
    const app = createApp({
      azureOcr: async () => ({
        text: "sample text",
        words: [],
        isHandwritten: true,
        handwrittenConfidence: 0.87
      }),
      tesseractOcr: async () => "sample text"
    });

    const response = await request(app)
      .post("/api/ocr/compare")
      .send({
        pageId: "p1",
        pageLabel: "Page 1",
        imageUrl: "https://example.com/image.jpg"
      });

    expect(response.status).toBe(200);
    expect(response.body.azureAnalysis).toEqual({
      isHandwritten: true,
      handwrittenConfidence: 0.87
    });
  });
});
