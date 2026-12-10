import { AppError } from "../errors.js";

function getAzureOpenAiConfig() {
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const key = process.env.AZURE_OPENAI_KEY;
  const deployment = process.env.AZURE_OPENAI_DEPLOYMENT;
  const apiVersion = process.env.AZURE_OPENAI_API_VERSION || "2024-06-01";

  if (!endpoint || !key || !deployment) {
    throw new AppError(
      "Azure OpenAI refine is not configured. Set AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_KEY, and AZURE_OPENAI_DEPLOYMENT.",
      500
    );
  }

  return { endpoint, key, deployment, apiVersion };
}

function parseJsonFromModel(rawContent) {
  if (!rawContent || typeof rawContent !== "string") {
    throw new AppError("Azure OpenAI refine returned an empty response.", 502);
  }

  const trimmed = rawContent.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch?.[1]?.trim() || trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    throw new AppError("Azure OpenAI refine returned invalid JSON.", 502);
  }
}

function normalizeRefinePayload(payload, promptUsed, deploymentLabel) {
  const refinedText = typeof payload?.refinedText === "string" ? payload.refinedText.trim() : "";
  const uncertainTokens = Array.isArray(payload?.uncertainTokens)
    ? payload.uncertainTokens.map((token) => String(token)).filter(Boolean)
    : [];
  const edits = Array.isArray(payload?.edits)
    ? payload.edits
        .map((edit) => ({
          original: String(edit?.original ?? "").trim(),
          corrected: String(edit?.corrected ?? "").trim(),
          reason: String(edit?.reason ?? "").trim()
        }))
        .filter((edit) => edit.original && edit.corrected)
    : [];

  return {
    refinedText,
    uncertainTokens,
    edits,
    promptUsed,
    modelLabel: deploymentLabel
  };
}

export async function refineOcrTextWithAzureOpenAi({ azureText, tesseractText, pageLabel, customPrompt }) {
  const { endpoint, key, deployment, apiVersion } = getAzureOpenAiConfig();
  const promptUsed = typeof customPrompt === "string" ? customPrompt.trim() : "";
  const systemPrompt = [
    "You are refining OCR output from historical documents.",
    "Preserve reading order and line intent where possible.",
    "Do not invent missing content.",
    "If uncertain, leave text as-is and add uncertain tokens.",
    "Prefer tokens where both OCR engines agree.",
    "Return strict JSON only with this schema:",
    '{"refinedText":"string","uncertainTokens":["string"],"edits":[{"original":"string","corrected":"string","reason":"string"}]}'
  ].join(" ");

  const userPayload = {
    task: "Refine OCR text while preserving source meaning and avoiding hallucinations.",
    pageLabel: pageLabel || null,
    customPrompt: promptUsed || null,
    azureText,
    tesseractText
  };

  try {
    const url = `${endpoint.replace(/\/$/, "")}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": key
      },
      body: JSON.stringify({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: JSON.stringify(userPayload) }
        ]
      })
    });

    if (!response.ok) {
      if (response.status === 429) {
        throw new AppError("Azure OpenAI is throttling requests (429). Please wait and retry.", 429);
      }

      const bodyText = await response.text().catch(() => "");
      throw new AppError(`Azure OpenAI refine failed (${response.status}): ${bodyText || "Unknown error"}`, 502);
    }

    const body = await response.json();
    const content = body?.choices?.[0]?.message?.content;
    const parsed = parseJsonFromModel(content);
    return normalizeRefinePayload(parsed, promptUsed, deployment);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(`Azure OpenAI refine failed: ${error?.message || "Unknown error"}`, 502);
  }
}
