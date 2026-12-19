import { useCallback, useState } from 'react';

export const STORAGE_KEY = 'zc-sidebar-collapsed';
// Edit Mission window sections (RepeatableListEditor) persist separately.
export const MODAL_STORAGE_KEY = 'zc-mission-sections-collapsed';
function readState(key: string = STORAGE_KEY): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, boolean>;
      }
    }
  } catch {
    // storage unavailable or corrupt - fall back to defaults
  }
  return {};
}

function writeState(id: string, collapsed: boolean, key: string = STORAGE_KEY) {
  try {
    localStorage.setItem(key, JSON.stringify({ ...readState(key), [id]: collapsed }));
  } catch {
    // storage unavailable - state just won't persist
  }
}

/** Persisted collapsed flag per id (localStorage), shared by the sidebar and the Edit Mission window. */
export function usePersistedCollapse(
  id: string,
  defaultCollapsed = false,
  key: string = STORAGE_KEY,
): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState<boolean>(() => readState(key)[id] ?? defaultCollapsed);
  const toggle = useCallback(() => {
    const next = !collapsed;
    setCollapsed(next);
    writeState(id, next, key);
  }, [id, key, collapsed]);
  return [collapsed, toggle];
}
