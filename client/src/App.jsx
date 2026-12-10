import { useEffect, useMemo, useState } from "react";
import { getJson, postJson } from "./lib/api";
import { countMatches } from "./lib/textSearch";
import { getProxiedImageUrl, getUniversalViewerUrl } from "./lib/viewer";
import IiifImageViewer from "./components/IiifImageViewer";
import ThumbnailIndex from "./components/ThumbnailIndex";
import HighlightedText from "./components/HighlightedText";

const initialError = "";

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
  const [viewerMode, setViewerMode] = useState("uv");
  const [searchQuery, setSearchQuery] = useState("");
  const [report, setReport] = useState(null);
  const [iiifBoxes, setIiifBoxes] = useState([]);
  const [iiifSearchLoading, setIiifSearchLoading] = useState(false);
  const [iiifSearchError, setIiifSearchError] = useState("");
  const [loadingManifest, setLoadingManifest] = useState(false);
  const [runningCompare, setRunningCompare] = useState(false);
  const [error, setError] = useState(initialError);
  const [enableAiRefine, setEnableAiRefine] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");

  const selectedPage = useMemo(
    () => manifest?.pages?.find((page) => page.id === selectedPageId) ?? null,
    [manifest, selectedPageId]
  );
  const selectedPageIndex = useMemo(() => {
    if (!manifest || !selectedPageId) {
      return 1;
    }

    const index = manifest.pages.findIndex((page) => page.id === selectedPageId);
    return index >= 0 ? index + 1 : 1;
  }, [manifest, selectedPageId]);
  const azureMatchCount = useMemo(
    () => countMatches(report?.azureText ?? "", searchQuery.trim()),
    [report?.azureText, searchQuery]
  );
  const tesseractMatchCount = useMemo(
    () => countMatches(report?.tesseractText ?? "", searchQuery.trim()),
    [report?.tesseractText, searchQuery]
  );

  useEffect(() => {
    const query = searchQuery.trim();
    if (!report?.runId || !query) {
      setIiifBoxes([]);
      setIiifSearchError("");
      setIiifSearchLoading(false);
      return;
    }

    let cancelled = false;
    setIiifSearchLoading(true);
    setIiifSearchError("");

    getJson(`/api/iiif/search/${encodeURIComponent(report.runId)}?q=${encodeURIComponent(query)}`)
      .then((body) => {
        if (!cancelled) {
          setIiifBoxes(Array.isArray(body.boxes) ? body.boxes : []);
        }
      })
      .catch((requestError) => {
        if (!cancelled) {
          setIiifBoxes([]);
          setIiifSearchError(requestError.message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIiifSearchLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [report?.runId, searchQuery]);

  async function loadManifest() {
    setError(initialError);
    setReport(null);
    setIiifBoxes([]);
    setIiifSearchError("");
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
    setIiifBoxes([]);
    setIiifSearchError("");
    try {
      const data = await postJson("/api/ocr/compare", {
        pageId: selectedPage.id,
        pageLabel: selectedPage.label,
        imageUrl: selectedPage.imageUrl,
        pageWidth: selectedPage.width,
        pageHeight: selectedPage.height,
        aiRefine: {
          enabled: enableAiRefine,
          prompt: aiPrompt
        }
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
          <label className="optionRow">
            <input
              id="enable-ai-refine"
              type="checkbox"
              checked={enableAiRefine}
              onChange={(event) => setEnableAiRefine(event.target.checked)}
            />
            Enable Azure OpenAI refine (optional)
          </label>
          {enableAiRefine && (
            <textarea
              id="refinePrompt"
              value={aiPrompt}
              onChange={(event) => setAiPrompt(event.target.value)}
              placeholder='Optional prompt (example: "Use historical spelling conventions.")'
              rows={3}
            />
          )}
          <ThumbnailIndex pages={manifest.pages} selectedPageId={selectedPageId} onSelect={setSelectedPageId} />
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
            <div>Azure handwritten: {report.azureAnalysis?.isHandwritten ? "Yes" : "No"}</div>
          </div>
          {typeof report.azureAnalysis?.handwrittenConfidence === "number" && (
            <p className="matchStats">
              Azure handwritten confidence:{" "}
              <strong>
                {report.azureAnalysis.handwrittenConfidence.toFixed(2)} (
                {(report.azureAnalysis.handwrittenConfidence * 100).toFixed(0)}%)
              </strong>
            </p>
          )}
          <div className="searchRow">
            <input
              type="text"
              placeholder="Search words in OCR text..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
            <button onClick={() => setSearchQuery("")} disabled={!searchQuery}>
              Clear
            </button>
          </div>
          {!!searchQuery.trim() && (
            <p className="matchStats">
              Matches — Azure: <strong>{azureMatchCount}</strong> | Tesseract: <strong>{tesseractMatchCount}</strong>
            </p>
          )}
          {!!searchQuery.trim() && (
            <p className="matchStats">
              IIIF hit boxes: <strong>{iiifBoxes.length}</strong>
              {iiifSearchLoading ? " (searching...)" : ""}
            </p>
          )}
          {iiifSearchError && <p className="error">{iiifSearchError}</p>}
          <div className="columns">
            <article>
              <h3>Azure Text</h3>
              <pre>
                <HighlightedText text={report.azureText} query={searchQuery.trim()} />
              </pre>
            </article>
            <article>
              <h3>Tesseract Text</h3>
              <pre>
                <HighlightedText text={report.tesseractText} query={searchQuery.trim()} />
              </pre>
            </article>
          </div>
          {report.llmRefine?.enabled && (
            <article>
              <h3>LLM Refined Text (Azure OpenAI)</h3>
              <pre>
                <HighlightedText text={report.llmRefine.refinedText || ""} query={searchQuery.trim()} />
              </pre>
              <p className="matchStats">
                Uncertain tokens: <strong>{report.llmRefine.uncertainTokens?.length ?? 0}</strong> | Logged edits:{" "}
                <strong>{report.llmRefine.edits?.length ?? 0}</strong>
              </p>
              {report.llmRefine.modelLabel && (
                <p className="matchStats">
                  Refined with deployment: <strong>{report.llmRefine.modelLabel}</strong>
                </p>
              )}
            </article>
          )}
          <div className="columns">
            <article>
              <h3>Only in Azure</h3>
              {report.diff.onlyInAzure.length ? (
                <div className="chipList">
                  {report.diff.onlyInAzure.map((word) => (
                    <button key={word} className="chip" onClick={() => setSearchQuery(word)}>
                      {word}
                    </button>
                  ))}
                </div>
              ) : (
                <pre>(none)</pre>
              )}
            </article>
            <article>
              <h3>Only in Tesseract</h3>
              {report.diff.onlyInTesseract.length ? (
                <div className="chipList">
                  {report.diff.onlyInTesseract.map((word) => (
                    <button key={word} className="chip" onClick={() => setSearchQuery(word)}>
                      {word}
                    </button>
                  ))}
                </div>
              ) : (
                <pre>(none)</pre>
              )}
            </article>
          </div>
          <button onClick={() => exportJson(report)}>Download JSON Report</button>
        </section>
      )}

      {selectedPage?.imageUrl && (
        <section className="card viewerSection">
          <h2>4) IIIF Viewer</h2>
          <div className="row viewerControls">
            <label htmlFor="viewerMode">Viewer mode:</label>
            <select id="viewerMode" value={viewerMode} onChange={(event) => setViewerMode(event.target.value)}>
              <option value="openseadragon">OpenSeadragon (in-app)</option>
              <option value="uv">Universal Viewer (embedded)</option>
            </select>
          </div>
          <p>Showing page {selectedPageIndex}.</p>
          {viewerMode === "openseadragon" ? (
            <IiifImageViewer imageUrl={getProxiedImageUrl(selectedPage.imageUrl)} searchBoxes={iiifBoxes} />
          ) : report?.iiifSearch?.manifestUrl ? (
            <iframe
              title="Universal Viewer"
              src={getUniversalViewerUrl(report.iiifSearch.manifestUrl, 1, searchQuery.trim())}
              className="viewerFrame"
            />
          ) : (
            <p>Run Compare first to enable Universal Viewer with IIIF search hits.</p>
          )}
        </section>
      )}
    </main>
  );
}
