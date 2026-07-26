export function SideStrip({ docType, edition }: { docType: string; edition: string }) {
  return (
    <div className="side-strip">
      <div className="strip-title">
        <span className="doc-type">{docType.toUpperCase()}</span>
        <span className="stain bullet">X</span>
        <span className="doc-edition">{edition.toUpperCase()}</span>
      </div>
    </div>
  );
}
