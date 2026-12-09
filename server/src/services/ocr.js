import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { AzureKeyCredential } from "@azure/core-auth";
import { DocumentAnalysisClient } from "@azure/ai-form-recognizer";
import { AppError } from "../errors.js";

const execFileAsync = promisify(execFile);

function getAzureClientFromEnv() {
  const endpoint = process.env.AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT;
  const key = process.env.AZURE_DOCUMENT_INTELLIGENCE_KEY;

  if (!endpoint || !key) {
    throw new AppError("Azure OCR is not configured. Set AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT and AZURE_DOCUMENT_INTELLIGENCE_KEY.", 500);
  }

  return new DocumentAnalysisClient(endpoint, new AzureKeyCredential(key));
}

export async function azureOcr(imageUrl) {
  try {
    const client = getAzureClientFromEnv();
    const model = process.env.AZURE_DOCUMENT_INTELLIGENCE_MODEL ?? "prebuilt-read";
    const poller = await client.beginAnalyzeDocumentFromUrl(model, imageUrl);
    const result = await poller.pollUntilDone();
    const words = (result?.pages ?? [])
      .flatMap((page) => page?.words ?? [])
      .map((word) => ({
        text: word?.content ?? "",
        polygon: word?.polygon ?? word?.boundingPolygon ?? []
      }))
      .filter((word) => word.text);
    const styles = Array.isArray(result?.styles) ? result.styles : [];
    const handwrittenStyles = styles.filter((style) => style?.isHandwritten === true);
    const handwrittenConfidenceValues = handwrittenStyles
      .map((style) => Number(style?.confidence))
      .filter((value) => Number.isFinite(value));

    return {
      text: result?.content?.trim() ?? "",
      words,
      isHandwritten: handwrittenStyles.length > 0,
      handwrittenConfidence: handwrittenConfidenceValues.length ? Math.max(...handwrittenConfidenceValues) : null
    };
  } catch (error) {
    const statusCode = error?.statusCode ?? error?.code;
    if (statusCode === 429 || String(error?.message ?? "").includes("429")) {
      throw new AppError("Azure OCR is throttling requests (429). Please wait a moment and retry.", 429);
    }

    throw new AppError(`Azure OCR failed: ${error?.message ?? "Unknown error"}`, 502);
  }
}

async function downloadImageToTemp(imageUrl) {
  const response = await fetch(imageUrl);
  if (!response.ok) {
    throw new AppError(`Failed to download image for Tesseract (${response.status}).`, 400);
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  const ext = path.extname(new URL(imageUrl).pathname) || ".img";
  const tempFilePath = path.join(os.tmpdir(), `iiif-ocr-${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
  await fs.writeFile(tempFilePath, bytes);
  return tempFilePath;
}

export async function tesseractOcr(imageUrl) {
  let tempFilePath = "";

  try {
    tempFilePath = await downloadImageToTemp(imageUrl);
    const lang = process.env.TESSERACT_LANG ?? "eng";
    const { stdout } = await execFileAsync("tesseract", [tempFilePath, "stdout", "-l", lang], { timeout: 60000, maxBuffer: 10 * 1024 * 1024 });
    return stdout.trim();
  } catch (error) {
    throw new AppError(`Tesseract OCR failed: ${error?.stderr?.trim() || error?.message || "Unknown error"}`, 502);
  } finally {
    if (tempFilePath) {
      await fs.unlink(tempFilePath).catch(() => undefined);
    }
  }
}
