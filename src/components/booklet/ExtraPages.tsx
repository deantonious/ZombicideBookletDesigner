import { createRef, useRef, type ReactNode, type RefObject } from 'react';
import { Page } from './Page';
import { SideStrip } from './SideStrip';
import { PageDecorations, usePageDecorationClickFor } from './PageDecorations';
import { cardsPageKey } from '../../data/decorationPages';
import type { FlowPlan } from './textFlow';
import { FlowBlockView, type TextBlockSpec, type TextMeasure } from './useTextFlow';
import { ribbonOnLeft } from './ribbonSide';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import type { Mission, PageSize, RibbonSide } from '../../data/types';

/** Height of the extra page title row (`.cards-page-header`: 10px top padding + one 28px h1 line, print.css). */
export const EXTRA_HEADER_HEIGHT = 38;

/**
 * The extra page(s) of a mission: the sections its Mission layout puts there (and optionally the map), in two columns,
 * literal fill (no balancing; a section marked for the right column starts there, overflow continues in the next
 * column / page). Every page has a title row in the mission-title font ("NAME (continued)"), 80px from the page edge
 * like the mission's first page. Page keys are `cards-<k>` (decorationPages.ts). The text plan and measurement are
 * computed by MissionPage (it needs the room left for the map); this component only renders them. The map section is
 * passed in as nodes and shown on the LAST page: under the columns (`mapBelow`) or at the end of the right column
 * (`mapColumn`), with its free-placed extras (`mapExtras`).
 */
export function ExtraPages({
  mission,
  specs,
  measure,
  plan,
  measureRef,
  count,
  pageSize,
  docType,
  ribbonEdition,
  firstPageIndex,
  ribbonSide,
  existingPages,
  lastPageRef,
  lastColumnsRef,
  mapBelow,
  mapColumn,
  mapExtras,
  belowBand,
}: {
  mission: Mission;
  /** One block per heading / card / note / objective / rule, in reading order. */
  specs: TextBlockSpec[];
  measure: TextMeasure | null;
  plan: FlowPlan | null;
  /** Ref of the hidden measure copy rendered in the first page (read by MissionPage's useTextFlow). */
  measureRef: RefObject<HTMLDivElement | null>;
  count: number;
  pageSize: PageSize;
  docType: string;
  ribbonEdition: string;
  /** Booklet index of the first of these pages. */
  firstPageIndex: number;
  ribbonSide: RibbonSide;
  existingPages: ReadonlySet<string>;
  /** Attached to the last page / its columns row (the layout editor and the column-gap measure of a hosted map). */
  lastPageRef: RefObject<HTMLDivElement | null>;
  lastColumnsRef: RefObject<HTMLDivElement | null>;
  mapBelow: ReactNode;
  mapColumn: ReactNode;
  mapExtras: ReactNode;
  belowBand?: ReactNode;
}) {
  const { t } = useTranslation();
  const addMode = useCampaignStore((s) => s.addMode);
  const pageClickFor = usePageDecorationClickFor(mission.id);
  const pageRefs = useRef<Record<number, RefObject<HTMLDivElement | null>>>({});
  const pageRef = (k: number) => (pageRefs.current[k] ??= createRef<HTMLDivElement>());
  const pages = plan?.pages ?? [];

  function renderColumn(indices: number[]) {
    if (!measure) return null;
    return indices.map((i) => {
      const block = measure.blocks[i];
      return <FlowBlockView key={block.key} spec={specs[block.specIndex]} text={block.text} continued={block.fragment > 0} />;
    });
  }

  return (
    <>
      {Array.from({ length: count }, (_, k) => {
        const left = ribbonOnLeft(firstPageIndex + k, ribbonSide);
        const page = pages[k];
        const isLast = k === count - 1;
        const ref = isLast ? lastPageRef : pageRef(k);
        return (
          <div className="mission-page-row" data-mission-id={mission.id} data-cards-page={k} key={`cards-page-${k}`}>
            <Page
              ref={ref}
              size={pageSize}
              className={addMode ? 'cards-page stain-add-mode' : 'cards-page'}
              ribbonLeft={left}
              onClick={pageClickFor(cardsPageKey(k))}
            >
              {k === 0 && (
                /* Hidden copy that useTextFlow measures (same page width as the real columns). */
                <div className="flow-measure" ref={measureRef} aria-hidden="true">
                  <main>
                    <div className="mission-columns" data-flow-natural />
                    <div className="mission-columns" data-flow-stack>
                      <section className="column">
                        {specs.map((spec) => (
                          <FlowBlockView key={spec.key} spec={spec} />
                        ))}
                      </section>
                      <section className="column" />
                    </div>
                    {belowBand && (
                      <div className="flow-band-wrap" data-flow-band>
                        {belowBand}
                      </div>
                    )}
                  </main>
                </div>
              )}
              <main>
                <div className="cards-page-header">
                  <h1>{t('missionPage.continued', { name: mission.name })}</h1>
                </div>
                <div className="mission-columns" ref={isLast ? lastColumnsRef : undefined}>
                  <section className="column">{page && renderColumn(page.left)}</section>
                  <section className="column">
                    {page && renderColumn(page.right)}
                    {isLast && mapColumn}
                  </section>
                </div>
                {isLast && belowBand}
                {isLast && mapBelow}
              </main>
              {isLast && mapExtras}
              <PageDecorations mission={mission} pageKey={cardsPageKey(k)} existingPages={existingPages} pageRef={ref} />
              <SideStrip docType={docType} edition={ribbonEdition} left={left} pageIndex={firstPageIndex + k} />
            </Page>
          </div>
        );
      })}
    </>
  );
}
