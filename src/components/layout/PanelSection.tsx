import { useId, type ReactNode } from 'react';

/**
 * Static, always-open sidebar panel section with the black title bar header,
 * optional subtitle, and optional right-aligned header `actions`.
 */
export function PanelSection({
  id,
  title,
  subtitle,
  actions,
  children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const headingId = useId();

  return (
    <section className="panel-section" data-section-id={id} aria-labelledby={headingId}>
      <div className="section-title-row">
        {subtitle !== undefined ? (
          <div className="section-title-group">
            <h2 className="section-title" id={headingId}>
              {title}
            </h2>
            <span className="section-subtitle" title={subtitle}>
              {subtitle}
            </span>
          </div>
        ) : (
          <h2 className="section-title" id={headingId}>
            {title}
          </h2>
        )}
        {actions}
      </div>
      <div className="panel-section-body">{children}</div>
    </section>
  );
}
