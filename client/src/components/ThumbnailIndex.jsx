import { getProxiedImageUrl } from "../lib/viewer";

export default function ThumbnailIndex({ pages, selectedPageId, onSelect }) {
  return (
    <div className="thumbnailIndex" aria-label="Page thumbnails">
      {pages.map((page, index) => {
        const isSelected = page.id === selectedPageId;
        return (
          <button
            key={page.id}
            type="button"
            className={`thumbnailItem ${isSelected ? "selected" : ""}`}
            onClick={() => onSelect(page.id)}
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
  );
}
