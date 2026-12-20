import { useCallback, useState } from 'react';

export type SidebarPanelId = 'campaigns' | 'campaign' | 'missions' | 'artwork' | 'cards';

export interface SidebarPanelState {
  panel: SidebarPanelId;
  collapsed: boolean;
}

export const SIDEBAR_PANEL_STORAGE_KEY = 'zc-sidebar-panel';
export const DEFAULT_PANEL_STATE: SidebarPanelState = { panel: 'campaign', collapsed: false };

const VALID_PANELS = new Set<SidebarPanelId>(['campaigns', 'campaign', 'missions', 'artwork', 'cards']);

export function parsePanelState(raw: string | null): SidebarPanelState {
  if (!raw) return DEFAULT_PANEL_STATE;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return DEFAULT_PANEL_STATE;
    }
    const obj = parsed as { panel?: unknown; collapsed?: unknown };
    const panel = VALID_PANELS.has(obj.panel as SidebarPanelId)
      ? (obj.panel as SidebarPanelId)
      : DEFAULT_PANEL_STATE.panel;
    const collapsed = typeof obj.collapsed === 'boolean' ? obj.collapsed : false;
    return { panel, collapsed };
  } catch {
    return DEFAULT_PANEL_STATE;
  }
}

export function readPanelState(): SidebarPanelState {
  try {
    return parsePanelState(localStorage.getItem(SIDEBAR_PANEL_STORAGE_KEY));
  } catch {
    return DEFAULT_PANEL_STATE;
  }
}

export function writePanelState(state: SidebarPanelState): void {
  try {
    localStorage.setItem(SIDEBAR_PANEL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // storage unavailable - state just won't persist
  }
}

/** Pure transition for selecting a rail panel icon.
 * Clicking the active panel toggles `collapsed` when `allowCollapse` is true;
 * clicking a different panel activates it and expands when `allowCollapse` is true.
 * On narrow mobile drawers (`allowCollapse = false`), switching never mutates `collapsed`
 * so desktop's stored collapse state survives unchanged. */
export function nextPanelState(
  current: SidebarPanelState,
  id: SidebarPanelId,
  allowCollapse = true,
): SidebarPanelState {
  if (current.panel === id) {
    return allowCollapse ? { panel: id, collapsed: !current.collapsed } : current;
  }
  return { panel: id, collapsed: allowCollapse ? false : current.collapsed };
}

export function usePanelState() {
  const [state, setState] = useState<SidebarPanelState>(readPanelState);

  const select = useCallback((id: SidebarPanelId, allowCollapse = true) => {
    setState((current) => {
      const next = nextPanelState(current, id, allowCollapse);
      if (next.panel !== current.panel || next.collapsed !== current.collapsed) {
        writePanelState(next);
      }
      return next;
    });
  }, []);

  const toggleCollapsed = useCallback(() => {
    setState((current) => {
      const next: SidebarPanelState = { ...current, collapsed: !current.collapsed };
      writePanelState(next);
      return next;
    });
  }, []);

  return { panel: state.panel, collapsed: state.collapsed, select, toggleCollapsed };
}
