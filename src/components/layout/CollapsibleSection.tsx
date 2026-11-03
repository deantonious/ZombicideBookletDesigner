import { useCallback, useId, useState, type ReactNode } from 'react';

const STORAGE_KEY = 'zc-sidebar-collapsed';
// Sections that start collapsed until the user opens them.
const DEFAULT_COLLAPSED: Record<string, boolean> = { appSettings: true };

function readState(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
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

function writeState(id: string, collapsed: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readState(), [id]: collapsed }));
  } catch {
    // storage unavailable - state just won't persist
  }
}

/**
 * A sidebar section whose title row is a toggle button. `actions` render to the
 * right of the toggle and stay visible/clickable while collapsed. Collapsed
 * content stays mounted (hidden) so refs and hidden file inputs keep working.
 */
export function CollapsibleSection({
  id,
  title,
  actions,
  children,
}: {
  id: string;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState<boolean>(() => readState()[id] ?? DEFAULT_COLLAPSED[id] ?? false);
  const bodyId = useId();
  const toggle = useCallback(() => {
    const next = !collapsed;
    setCollapsed(next);
    writeState(id, next);
  }, [id, collapsed]);

  return (
    <section className={collapsed ? 'collapsible-section is-collapsed' : 'collapsible-section'}>
      <div className="section-title-row">
        <button
          type="button"
          className="collapsible-toggle"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          onClick={toggle}
        >
          <span className="collapsible-chevron" aria-hidden="true">
            ▾
          </span>
          <span className="section-title">{title}</span>
        </button>
        {actions}
      </div>
      <div id={bodyId} hidden={collapsed}>
        {children}
      </div>
    </section>
  );
}
