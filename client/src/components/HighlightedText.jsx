import { splitHighlightedText } from "../lib/textSearch";

export default function HighlightedText({ text, query }) {
  const parts = splitHighlightedText(text, query);

  return (
    <>
      {parts.map((part, index) =>
        part.isMatch ? (
          <mark key={`${part.text}-${index}`}>{part.text}</mark>
        ) : (
          <span key={`${part.text}-${index}`}>{part.text}</span>
        )
      )}
    </>
  );
}
