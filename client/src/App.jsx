import { useEffect, useMemo, useRef, useState } from "react";
import OpenSeadragon from "openseadragon";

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

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countMatches(text, query) {
  if (!text || !query) {
    return 0;
  }

  const regex = new RegExp(escapeRegExp(query), "gi");
  return [...text.matchAll(regex)].length;
}

function renderHighlightedText(text, query) {
  if (!query || !text) {
    return text || "(empty)";
  }

  const regex = new RegExp(`(${escapeRegExp(query)})`, "gi");
  const parts = text.split(regex);
  const lowerQuery = query.toLowerCase();

  return parts.map((part, index) =>
    part.toLowerCase() === lowerQuery ? (
      <mark key={`${part}-${index}`}>{part}</mark>
    ) : (
      <span key={`${part}-${index}`}>{part}</span>
    )
  );
}

function getValidBox(box) {
  const x = Number(box?.x);
  const y = Number(box?.y);
  const w = Number(box?.w);
  const h = Number(box?.h);

  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) {
    return null;
  }

  return {
    x,
    y,
    w: Math.max(1, w),
    h: Math.max(1, h)
  };
}

function getUniversalViewerUrl(manifestUrl, canvasIndex, query) {
  if (!manifestUrl) {
    return "";
  }

  const apiBase = (import.meta.env.VITE_API_PROXY_TARGET || window.location.origin).replace(/\/$/, "");
  const suffix = canvasIndex > 1 ? `&cv=${canvasIndex}` : "";
  const search = query ? `&q=${encodeURIComponent(query)}` : "";
  return `${apiBase}/uv/uv.html#?manifest=${encodeURIComponent(manifestUrl)}${suffix}${search}`;
}

function getProxiedImageUrl(imageUrl) {
  if (!imageUrl) {
    return "";
  }

  return `/api/image/proxy?url=${encodeURIComponent(imageUrl)}`;
}

function IiifImageViewer({ imageUrl, searchBoxes }) {
  const containerRef = useRef(null);
  const viewerRef = useRef(null);
  const overlayRef = useRef([]);

  function applySearchOverlays() {
    const viewer = viewerRef.current;
    if (!viewer) {
      return;
    }

    overlayRef.current.forEach((element) => {
      viewer.removeOverlay(element);
      element.remove();
    });
    overlayRef.current = [];

    searchBoxes.forEach((box) => {
      const validBox = getValidBox(box);
      if (!validBox) {
        return;
      }

      const overlay = document.createElement("div");
      overlay.className = "searchHitOverlay";
      const location = viewer.viewport.imageToViewportRectangle(validBox.x, validBox.y, validBox.w, validBox.h);
      viewer.addOverlay({
        element: overlay,
        location
      });
      overlayRef.current.push(overlay);
    });
  }

  useEffect(() => {
    if (!containerRef.current || !imageUrl) {
      return;
    }

    if (viewerRef.current) {
      viewerRef.current.destroy();
    }

    viewerRef.current = OpenSeadragon({
      element: containerRef.current,
      prefixUrl: "https://openseadragon.github.io/openseadragon/images/",
      crossOriginPolicy: "Anonymous",
      showNavigator: true,
      tileSources: {
        type: "image",
        url: imageUrl
      }
    });
    viewerRef.current.addHandler("open", applySearchOverlays);

    return () => {
      if (viewerRef.current) {
        overlayRef.current.forEach((element) => element.remove());
        overlayRef.current = [];
        viewerRef.current.destroy();
        viewerRef.current = null;
      }
    };
  }, [imageUrl]);

  useEffect(() => {
    applySearchOverlays();
  }, [searchBoxes]);

  return <div ref={containerRef} className="viewerFrame" />;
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

    fetch(`/api/iiif/search/${encodeURIComponent(report.runId)}?q=${encodeURIComponent(query)}`)
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(body.error || "IIIF search failed.");
        }

        return body;
      })
      .then((body) => {
        if (cancelled) {
          return;
        }
        setIiifBoxes(Array.isArray(body.boxes) ? body.boxes : []);
      })
      .catch((requestError) => {
        if (cancelled) {
          return;
        }
        setIiifBoxes([]);
        setIiifSearchError(requestError.message);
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
        pageHeight: selectedPage.height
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
          <div className="thumbnailIndex" aria-label="Page thumbnails">
            {manifest.pages.map((page, index) => {
              const isSelected = page.id === selectedPageId;
              return (
                <button
                  key={page.id}
                  type="button"
                  className={`thumbnailItem ${isSelected ? "selected" : ""}`}
                  onClick={() => setSelectedPageId(page.id)}
                >
                  <img
                    src={getProxiedImageUrl(page.imageUrl)}
                    alt={`Thumbnail for ${page.label}`}
                    loading="lazy"
                    decoding="async"
                  />
                  <span>{page.label || `Page ${index + 1}`}</span>
                </button>
              );
            })}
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
              <pre>{renderHighlightedText(report.azureText, searchQuery.trim())}</pre>
            </article>
            <article>
              <h3>Tesseract Text</h3>
              <pre>{renderHighlightedText(report.tesseractText, searchQuery.trim())}</pre>
            </article>
          </div>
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
          ) : (
            report?.iiifSearch?.manifestUrl ? (
              <iframe
                title="Universal Viewer"
                src={getUniversalViewerUrl(report.iiifSearch.manifestUrl, 1, searchQuery.trim())}
                className="viewerFrame"
              />
            ) : (
              <p>Run Compare first to enable Universal Viewer with IIIF search hits.</p>
            )
          )}
        </section>
      )}
    </main>
  );
}
