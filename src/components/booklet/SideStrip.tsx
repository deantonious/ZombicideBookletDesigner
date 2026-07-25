export function SideStrip({ edition }: { edition: string }) {
  return (
    <div className="side-strip">
      <div className="strip-title">
        <span className="doc-type">MISSIONS</span> <span className="stain bullet">X</span>{' '}
        <span className="doc-edition">{edition.toUpperCase()}</span>
      </div>
    </div>
  );
}
