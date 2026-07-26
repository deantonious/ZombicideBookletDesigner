import { forwardRef, useImperativeHandle, useState } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { useFabricCanvas, MAP_CANVAS_SIZE } from './useFabricCanvas';
import { TilePicker } from './TilePicker';
import { LegendPositionSelect } from '../mission/LegendPositionSelect';
import { ResetLayoutButton } from '../mission/ResetLayoutButton';
import { AutosizeLegendButton } from '../mission/AutosizeLegendButton';

interface ActiveSelection {
  zcbId: string;
  zcbKind: 'tile' | 'token';
}

export interface MapEditorHandle {
  clear: () => void;
  deleteSelected: () => void;
}

export const MapEditor = forwardRef<MapEditorHandle, { missionId: string }>(function MapEditor(
  { missionId },
  ref,
) {
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const canvasRef = useFabricCanvas(canvasEl, missionId);
  const clearMap = useCampaignStore((s) => s.clearMap);
  const removeTile = useCampaignStore((s) => s.removeTile);
  const removeToken = useCampaignStore((s) => s.removeToken);

  useImperativeHandle(
    ref,
    () => ({
      clear: () => clearMap(missionId),
      deleteSelected: () => {
        const active = canvasRef.current?.getActiveObject() as unknown as Partial<ActiveSelection> | undefined;
        if (!active?.zcbId || !active.zcbKind) return;
        if (active.zcbKind === 'tile') removeTile(missionId, active.zcbId);
        else removeToken(missionId, active.zcbId);
        canvasRef.current?.discardActiveObject();
      },
    }),
    [missionId, clearMap, removeTile, removeToken, canvasRef],
  );

  return (
    <div className="map-editor-body">
      <div className="input-row">
        <LegendPositionSelect missionId={missionId} />
        <div className="input-group reset-layout-group">
          <AutosizeLegendButton missionId={missionId} />
        </div>
        <div className="input-group reset-layout-group">
          <ResetLayoutButton missionId={missionId} />
        </div>
      </div>
      <TilePicker missionId={missionId} />
      <canvas ref={setCanvasEl} width={MAP_CANVAS_SIZE} height={MAP_CANVAS_SIZE} />
    </div>
  );
});
