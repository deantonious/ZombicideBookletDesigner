import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Page } from './Page';
import { SideStrip } from './SideStrip';
import { TileDiagramView } from './TileDiagramView';
import { MapDiagramView } from './MapDiagramView';
import { TokenLegendBox } from './TokenLegendBox';
import { BloodStainOverlay } from './BloodStainOverlay';
import { StainSelectionHandles } from './StainSelectionHandles';
import { StainTypePicker } from '../mission/StainTypePicker';
import { requiredTileNames, resolveLegendPosition } from '../map/tileDiagram';
import { BLOOD_STAIN_GLYPHS } from '../../data/assetManifest';
import { useCampaignStore } from '../../store/campaignStore';
import type { Difficulty, Mission, PageSize } from '../../data/types';

const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

const STAIN_EDGE_MARGIN = 40;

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
  const missionId = mission.id;
  const survivorWord = mission.survivors > 1 ? 'Survivors' : 'Survivor';
  const requiredTiles = requiredTileNames(mission.map.tiles);
  const legendPosition = resolveLegendPosition(mission.legendPosition, mission.map.tiles);

  const addBloodStain = useCampaignStore((s) => s.addBloodStain);
  const removeBloodStain = useCampaignStore((s) => s.removeBloodStain);
  const updateBloodStain = useCampaignStore((s) => s.updateBloodStain);
  const regenerateRandomBloodStains = useCampaignStore((s) => s.regenerateRandomBloodStains);

  const pageRef = useRef<HTMLDivElement>(null);
  const contentAreaRef = useRef<HTMLDivElement>(null);
  const [addMode, setAddMode] = useState(false);
  const [stainType, setStainType] = useState(BLOOD_STAIN_GLYPHS[0]);
  const [stainCount, setStainCount] = useState(5);
  const [selectedStainId, setSelectedStainId] = useState<string | null>(null);

  function handlePageClick(e: MouseEvent<HTMLDivElement>) {
    if (addMode) {
      const rect = e.currentTarget.getBoundingClientRect();
      addBloodStain(missionId, {
        type: stainType,
        offsetX: Math.round(e.clientX - rect.left),
        offsetY: Math.round(e.clientY - rect.top),
      });
      return;
    }
    setSelectedStainId(null);
  }

  function handleDeleteSelectedStain() {
    if (!selectedStainId) return;
    removeBloodStain(missionId, selectedStainId);
    setSelectedStainId(null);
  }

  function handleSelectStain(stain: { id: string; type: string }) {
    setSelectedStainId(stain.id);
    setStainType(stain.type);
  }

  function handleStainTypeChange(type: string) {
    setStainType(type);
    if (selectedStainId) {
      updateBloodStain(missionId, selectedStainId, { type });
    }
  }

  function handleMapClick(e: MouseEvent<HTMLDivElement>) {
    if (addMode) return;
    e.stopPropagation();
    onEditMap(missionId);
  }

  useEffect(() => {
    if (!selectedStainId) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Delete') return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      removeBloodStain(missionId, selectedStainId!);
      setSelectedStainId(null);
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedStainId, missionId, removeBloodStain]);

  function handleRegenerate() {
    const rect = pageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const { left: pageLeft, top: pageTop } = rect;
    const contentRect = contentAreaRef.current?.getBoundingClientRect() ?? null;
    const spanX = Math.max(0, rect.width - STAIN_EDGE_MARGIN * 2);
    const spanY = Math.max(0, rect.height - STAIN_EDGE_MARGIN * 2);

    function pickOffset(): { offsetX: number; offsetY: number } {
      // Reject-and-resample so random stains land outside the actual
      // mission text/map content, not just anywhere on the page - text
      // must never need to compete with a stain for legibility. Falls back
      // to whatever the last attempt produced if the content area happens
      // to cover nearly the whole page.
      let offsetX = 0;
      let offsetY = 0;
      for (let attempt = 0; attempt < 20; attempt++) {
        offsetX = Math.round(STAIN_EDGE_MARGIN + Math.random() * spanX);
        offsetY = Math.round(STAIN_EDGE_MARGIN + Math.random() * spanY);
        if (!contentRect) break;
        const pageX = pageLeft + offsetX;
        const pageY = pageTop + offsetY;
        const insideContent =
          pageX >= contentRect.left &&
          pageX <= contentRect.right &&
          pageY >= contentRect.top &&
          pageY <= contentRect.bottom;
        if (!insideContent) break;
      }
      return { offsetX, offsetY };
    }

    const stains = Array.from({ length: stainCount }, () => ({
      type: BLOOD_STAIN_GLYPHS[Math.floor(Math.random() * BLOOD_STAIN_GLYPHS.length)],
      ...pickOffset(),
      rotation: Math.round(Math.random() * 24) * 15,
      size: 48 + Math.round(Math.random() * 32),
    }));
    regenerateRandomBloodStains(missionId, stains);
  }

  const selectedStain = mission.bloodStains.find((s) => s.id === selectedStainId) ?? null;

  return (
    <div className="mission-page-row" data-mission-id={missionId}>
      <Page
        ref={pageRef}
        size={pageSize}
        className={addMode ? 'stain-add-mode' : undefined}
        onClick={handlePageClick}
      >
        <main ref={contentAreaRef}>
          <div className="mission-columns">
            <section className="column">
              <h1>{mission.name}</h1>
              <div className={`features difficulty-${mission.difficulty}`}>
                {DIFFICULTY_LABEL[mission.difficulty]} / {mission.survivors} {survivorWord} / {mission.duration}{' '}
                minutes
              </div>
              {mission.description && <div className="mission-description">{mission.description}</div>}
              <div>
                Material needed: <span className="required-materials">{edition}</span>.
              </div>
              <div>
                Tiles needed:{' '}
                <span className="required-tiles">{requiredTiles.length > 0 ? requiredTiles.join(', ') : '-'}</span>.
              </div>

              {mission.objectives.length > 0 && (
                <>
                  <h2>Objectives</h2>
                  <div className="objectives">
                    Accomplish the Objectives in any order to win the game:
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
                  <h2>Special Rules</h2>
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
            <TileDiagramView tiles={mission.map.tiles} />
            <div className={`map-and-legend pos-${legendPosition}`}>
              <MapDiagramView map={mission.map} onClick={handleMapClick} />
              <TokenLegendBox tokens={mission.map.tokens} position={legendPosition} />
            </div>
          </div>
        </main>

        {mission.bloodStains.map((stain) => (
          <BloodStainOverlay
            key={stain.id}
            missionId={missionId}
            stain={stain}
            selected={selectedStainId === stain.id}
            onSelect={() => handleSelectStain(stain)}
          />
        ))}

        {selectedStain && (
          <StainSelectionHandles missionId={missionId} stain={selectedStain} pageRef={pageRef} />
        )}

        <SideStrip docType={docType} edition={edition} />
      </Page>

      <div className="stain-toolbar no-print">
        <span className="stain-toolbar-label">Blood Stains</span>
        <StainTypePicker value={stainType} onChange={handleStainTypeChange} />
        <button
          type="button"
          className={`btn${addMode ? ' active' : ''}`}
          onClick={() => setAddMode((v) => !v)}
        >
          {addMode ? 'Click page to add stain (on)' : 'Add Stain Mode'}
        </button>
        <label className="stain-count-label">
          Count
          <input
            type="number"
            min={1}
            max={50}
            value={stainCount}
            onChange={(e) => setStainCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
          />
        </label>
        <button type="button" className="btn" onClick={handleRegenerate}>
          Regenerate
        </button>
        <button type="button" className="btn" disabled={!selectedStainId} onClick={handleDeleteSelectedStain}>
          Delete Selected
        </button>
      </div>
    </div>
  );
}
