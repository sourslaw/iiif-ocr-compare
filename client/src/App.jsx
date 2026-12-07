import { useMemo, useState } from "react";

const initialError = "";

async function postJson(url, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error || "Request failed.");
  }

  return body;
}

function exportJson(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `iiif-ocr-compare-${data.runId}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [manifestUrl, setManifestUrl] = useState("");
  const [manifest, setManifest] = useState(null);
  const [selectedPageId, setSelectedPageId] = useState("");
  const [report, setReport] = useState(null);
  const [loadingManifest, setLoadingManifest] = useState(false);
  const [runningCompare, setRunningCompare] = useState(false);
  const [error, setError] = useState(initialError);

  const selectedPage = useMemo(
    () => manifest?.pages?.find((page) => page.id === selectedPageId) ?? null,
    [manifest, selectedPageId]
  );

  async function loadManifest() {
    setError(initialError);
    setReport(null);
    setLoadingManifest(true);
    try {
      const data = await postJson("/api/manifest/load", { manifestUrl });
      setManifest(data);
      setSelectedPageId(data.pages[0]?.id ?? "");
    } catch (requestError) {
      setManifest(null);
      setSelectedPageId("");
      setError(requestError.message);
    } finally {
      setLoadingManifest(false);
    }
  }

  async function runCompare() {
    if (!selectedPage) {
      setError("Please select a page first.");
      return;
    }

    setError(initialError);
    setRunningCompare(true);
    try {
      const data = await postJson("/api/ocr/compare", {
        pageId: selectedPage.id,
        pageLabel: selectedPage.label,
        imageUrl: selectedPage.imageUrl
      });
      setReport(data);
    } catch (requestError) {
      setReport(null);
      setError(requestError.message);
    } finally {
      setRunningCompare(false);
    }
  }

  return (
    <main className="page">
      <h1>IIIF OCR Compare</h1>

      <section className="card">
        <h2>1) Load IIIF Manifest</h2>
        <div className="row">
          <input
            type="url"
            value={manifestUrl}
            onChange={(event) => setManifestUrl(event.target.value)}
            placeholder="https://example.org/iiif/manifest.json"
          />
          <button onClick={loadManifest} disabled={loadingManifest || !manifestUrl.trim()}>
            {loadingManifest ? "Loading..." : "Load"}
          </button>
        </div>
        {manifest && (
          <p>
            Loaded: <strong>{manifest.manifestLabel}</strong> ({manifest.pages.length} pages)
          </p>
        )}
      </section>

      {manifest && (
        <section className="card">
          <h2>2) Compare OCR on One Page</h2>
          <div className="row">
            <select value={selectedPageId} onChange={(event) => setSelectedPageId(event.target.value)}>
              {manifest.pages.map((page) => (
                <option key={page.id} value={page.id}>
                  {page.label}
                </option>
              ))}
            </select>
            <button onClick={runCompare} disabled={runningCompare || !selectedPage}>
              {runningCompare ? "Running..." : "Run Compare"}
            </button>
          </div>
        </section>
      )}

      {error && <p className="error">{error}</p>}

      {report && (
        <section className="card">
          <h2>3) Results + Export</h2>
          <p>
            <strong>Page:</strong> {report.page.label}
          </p>
          <div className="stats">
            <div>Azure words: {report.stats.azureWordCount}</div>
            <div>Tesseract words: {report.stats.tesseractWordCount}</div>
            <div>Overlap: {report.stats.overlapPercent}%</div>
          </div>
          <div className="columns">
            <article>
              <h3>Azure Text</h3>
              <pre>{report.azureText || "(empty)"}</pre>
            </article>
            <article>
              <h3>Tesseract Text</h3>
              <pre>{report.tesseractText || "(empty)"}</pre>
            </article>
          </div>
          <div className="columns">
            <article>
              <h3>Only in Azure</h3>
              <pre>{report.diff.onlyInAzure.join(" ") || "(none)"}</pre>
            </article>
            <article>
              <h3>Only in Tesseract</h3>
              <pre>{report.diff.onlyInTesseract.join(" ") || "(none)"}</pre>
            </article>
          </div>
          <button onClick={() => exportJson(report)}>Download JSON Report</button>
        </section>
      )}
    </main>
  );
}
