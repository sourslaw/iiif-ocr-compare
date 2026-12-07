import { useEffect, useRef } from "react";
import OpenSeadragon from "openseadragon";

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

export default function IiifImageViewer({ imageUrl, searchBoxes }) {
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
