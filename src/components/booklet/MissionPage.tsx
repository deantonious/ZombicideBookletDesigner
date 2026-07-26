import { useRef, useState, type MouseEvent } from 'react';
import { Page } from './Page';
import { SideStrip } from './SideStrip';
import { TileDiagramView } from './TileDiagramView';
import { MapDiagramView } from './MapDiagramView';
import { TokenLegendBox } from './TokenLegendBox';
import { BloodStainOverlay } from './BloodStainOverlay';
import { StainSelectionHandles } from './StainSelectionHandles';
import { ArtworkOverlay } from './ArtworkOverlay';
import { ArtworkSelectionHandles } from './ArtworkSelectionHandles';
import { getInlineTileDiagramRect, getMapPixelSize, requiredTileNames, resolveLegendPosition } from '../map/tileDiagram';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import type { Difficulty, Mission, PageSize } from '../../data/types';

const DIFFICULTY_KEY: Record<Difficulty, string> = {
  easy: 'mission.difficultyEasy',
  medium: 'mission.difficultyMedium',
  hard: 'mission.difficultyHard',
};

export function MissionPage({
  mission,
  pageSize,
  docType,
  edition,
  onEditMap,
}: {
  mission: Mission;
  pageSize: PageSize;
  docType: string;
  edition: string;
  onEditMap: (missionId: string) => void;
}) {
  const { t } = useTranslation();
  const missionId = mission.id;
  const survivorKey = mission.survivors > 1 ? 'missionPage.survivors' : 'missionPage.survivor';
  const requiredTiles = requiredTileNames(mission.map.tiles);
  const legendPosition = resolveLegendPosition(mission.legendPosition, mission.map.tiles);
  const mapSize = getMapPixelSize(mission.map.tiles);
  // When the map itself has enough unused space (an L-shape, a staircase,
  // ...) the required-tiles diagram is drawn inside that empty area
  // instead of as its own block above the map - see
  // getInlineTileDiagramRect for why this is usually possible.
  const inlineTileDiagramRect = getInlineTileDiagramRect(mission.map.tiles);
  // artworks was added after the initial release - see Mission's comment in
  // types.ts - a mission loaded before this field existed won't have it.
  const artworks = mission.artworks ?? [];

  // Add-mode/selection is shared app-wide (one floating toolbar, not one
  // per mission page) - see FloatingToolbars.tsx.
  const addMode = useCampaignStore((s) => s.addMode);
  const setAddMode = useCampaignStore((s) => s.setAddMode);
  const stainType = useCampaignStore((s) => s.stainType);
  const artworkSource = useCampaignStore((s) => s.artworkSource);
  const selectedStain = useCampaignStore((s) => s.selectedStain);
  const selectedArtwork = useCampaignStore((s) => s.selectedArtwork);
  const selectStain = useCampaignStore((s) => s.selectStain);
  const selectArtwork = useCampaignStore((s) => s.selectArtwork);
  const clearSelection = useCampaignStore((s) => s.clearSelection);
  const setStainType = useCampaignStore((s) => s.setStainType);
  const setArtworkSource = useCampaignStore((s) => s.setArtworkSource);
  const addBloodStain = useCampaignStore((s) => s.addBloodStain);
  const addArtwork = useCampaignStore((s) => s.addArtwork);

  const pageRef = useRef<HTMLDivElement>(null);
  const [artworkAspects, setArtworkAspects] = useState<Record<string, number>>({});

  // A picker click "arms" addMode (see FloatingToolbars) instead of a
  // persistent toggle - placing one item here disarms it again, so the
  // next plain page click doesn't drop a second, unwanted item.
  function handlePageClick(e: MouseEvent<HTMLDivElement>) {
    if (addMode === 'stain') {
      const rect = e.currentTarget.getBoundingClientRect();
      addBloodStain(missionId, {
        type: stainType,
        offsetX: Math.round(e.clientX - rect.left),
        offsetY: Math.round(e.clientY - rect.top),
      });
      setAddMode(null);
      return;
    }
    if (addMode === 'artwork') {
      const rect = e.currentTarget.getBoundingClientRect();
      addArtwork(missionId, {
        source: artworkSource,
        offsetX: Math.round(e.clientX - rect.left),
        offsetY: Math.round(e.clientY - rect.top),
      });
      setAddMode(null);
      return;
    }
    clearSelection();
  }

  function handleSelectStain(stain: { id: string; type: string }) {
    selectStain(missionId, stain.id);
    setStainType(stain.type);
  }

  function handleSelectArtwork(artwork: { id: string; source: string }) {
    selectArtwork(missionId, artwork.id);
    setArtworkSource(artwork.source);
  }

  function handleMapClick(e: MouseEvent<HTMLDivElement>) {
    if (addMode) return;
    e.stopPropagation();
    onEditMap(missionId);
  }

  const activeStain =
    selectedStain?.missionId === missionId
      ? (mission.bloodStains.find((s) => s.id === selectedStain.stainId) ?? null)
      : null;
  const activeArtwork =
    selectedArtwork?.missionId === missionId ? (artworks.find((a) => a.id === selectedArtwork.artworkId) ?? null) : null;

  return (
    <div className="mission-page-row" data-mission-id={missionId}>
      <Page
        ref={pageRef}
        size={pageSize}
        className={addMode ? 'stain-add-mode' : undefined}
        onClick={handlePageClick}
      >
        <main>
          <div className="mission-columns">
            <section className="column">
              <h1>{mission.name}</h1>
              <div className={`features difficulty-${mission.difficulty}`}>
                {t(DIFFICULTY_KEY[mission.difficulty])} / {mission.survivors} {t(survivorKey)} / {mission.duration}{' '}
                {t('missionPage.minutes')}
              </div>
              {mission.description && <div className="mission-description">{mission.description}</div>}
              <div>
                {t('missionPage.materialNeeded')} <span className="required-materials">{edition}</span>.
              </div>
              <div>
                {t('missionPage.tilesNeeded')}{' '}
                <span className="required-tiles">{requiredTiles.length > 0 ? requiredTiles.join(', ') : '-'}</span>.
              </div>

              {mission.objectives.length > 0 && (
                <>
                  <h2>{t('objectives.title')}</h2>
                  <div className="objectives">
                    {t('objectives.intro')}
                    <ul>
                      {mission.objectives.map((objective) => (
                        <li key={objective.id}>{objective.text}</li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
            </section>

            <section className="column">
              {mission.specialRules.length > 0 && (
                <>
                  <h2>{t('specialRules.title')}</h2>
                  <div className="rules">
                    {mission.specialRules.map((rule) => (
                      <div className="rule" key={rule.id}>
                        <span className="title">{rule.title}</span>
                        <span className="description">{rule.description}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>

          <div className="mission-map-section">
            {!inlineTileDiagramRect && <TileDiagramView tiles={mission.map.tiles} />}
            <div className={`map-and-legend pos-${legendPosition}`}>
              <MapDiagramView map={mission.map} onClick={handleMapClick} inlineTileDiagramRect={inlineTileDiagramRect} />
              <TokenLegendBox
                tokens={mission.map.tokens}
                position={legendPosition}
                mapHeight={mapSize.height}
              />
            </div>
          </div>
        </main>

        {mission.bloodStains.map((stain) => (
          <BloodStainOverlay
            key={stain.id}
            missionId={missionId}
            stain={stain}
            selected={activeStain?.id === stain.id}
            onSelect={() => handleSelectStain(stain)}
          />
        ))}

        {activeStain && <StainSelectionHandles missionId={missionId} stain={activeStain} pageRef={pageRef} />}

        {artworks.map((artwork) => (
          <ArtworkOverlay
            key={artwork.id}
            missionId={missionId}
            artwork={artwork}
            selected={activeArtwork?.id === artwork.id}
            onSelect={() => handleSelectArtwork(artwork)}
            onAspectRatio={(ratio) => setArtworkAspects((prev) => ({ ...prev, [artwork.id]: ratio }))}
          />
        ))}

        {activeArtwork && (
          <ArtworkSelectionHandles
            missionId={missionId}
            artwork={activeArtwork}
            aspectRatio={artworkAspects[activeArtwork.id] ?? 1}
            pageRef={pageRef}
          />
        )}

        <SideStrip docType={docType} edition={edition} />
      </Page>
    </div>
  );
}
