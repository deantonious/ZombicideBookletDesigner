import { useId, type ReactNode } from 'react';
import { usePersistedCollapse } from './usePersistedCollapse';

// Sections that start collapsed until the user opens them.
const DEFAULT_COLLAPSED: Record<string, boolean> = {};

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
  const [collapsed, toggle] = usePersistedCollapse(id, DEFAULT_COLLAPSED[id] ?? false);
  const bodyId = useId();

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
