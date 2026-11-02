export function SideStrip({ docType, edition, left = false }: { docType: string; edition: string; left?: boolean }) {
  return (
    <div className={left ? 'side-strip side-strip-left' : 'side-strip'}>
      <div className="strip-title">
        <span className="doc-type">{docType.toUpperCase()}</span>
        <span className="stain bullet">X</span>
        <span className="doc-edition">{edition.toUpperCase()}</span>
      </div>
    </div>
  );
}
