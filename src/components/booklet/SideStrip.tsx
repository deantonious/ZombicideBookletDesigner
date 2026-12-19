import { useCampaignSetting } from '../../store/campaignSettingsHooks';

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
  const pageNumbers = useCampaignSetting('pageNumbers');
  const hasDocType = docType.trim().length > 0;
  const hasEdition = edition.trim().length > 0;
  return (
    <div className={left ? 'side-strip side-strip-left' : 'side-strip'}>
      <div className="strip-title">
        {hasDocType && <span className="doc-type">{docType.toUpperCase()}</span>}
        {hasDocType && hasEdition && <span className="stain bullet">X</span>}
        {hasEdition && <span className="doc-edition">{edition.toUpperCase()}</span>}
      </div>
      {pageNumbers && pageIndex !== undefined && <div className="page-number">{pageIndex + 1}</div>}
    </div>
  );
}
