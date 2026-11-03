import { useAppSettingsStore } from '../../store/appSettingsStore';

/**
 * `pageIndex` is the sheet's 0-based position in the booklet (cover = 0 when
 * enabled, see ribbonSide.ts). With the "Page numbers" app setting on, the
 * 1-based number is drawn centred under the ribbon's ragged bottom end.
 */
export function SideStrip({
  docType,
  edition,
  left = false,
  pageIndex,
}: {
  docType: string;
  edition: string;
  left?: boolean;
  pageIndex?: number;
}) {
  const pageNumbers = useAppSettingsStore((s) => s.pageNumbers);
  return (
    <div className={left ? 'side-strip side-strip-left' : 'side-strip'}>
      <div className="strip-title">
        <span className="doc-type">{docType.toUpperCase()}</span>
        <span className="stain bullet">X</span>
        <span className="doc-edition">{edition.toUpperCase()}</span>
      </div>
      {pageNumbers && pageIndex !== undefined && <div className="page-number">{pageIndex + 1}</div>}
    </div>
  );
}
