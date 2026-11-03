import { create } from 'zustand';

/**
 * Non-persisted mirror of the booklet's render-time pagination decisions
 * (BookletPreview collects them from MissionPage's onPagination). Lets UI
 * outside the booklet, e.g. MapOwnPageSelect, show what 'auto' resolved to.
 */
interface PaginationState {
  ownPageByMission: Record<string, boolean>;
  setOwnPage: (missionId: string, ownPage: boolean) => void;
}

export const usePaginationStore = create<PaginationState>((set, get) => ({
  ownPageByMission: {},
  setOwnPage: (missionId, ownPage) => {
    if (get().ownPageByMission[missionId] === ownPage) return;
    set((s) => ({ ownPageByMission: { ...s.ownPageByMission, [missionId]: ownPage } }));
  },
}));
