import { LogoEmblem } from './LogoEmblem';

// Sidebar / mobile-screen logo: emblem + live-text wordmark (Interstate, so
// it can use the page font). `title` is the accessible name.
export function Logo({ title }: { title: string }) {
  return (
    <div className="app-logo" role="img" aria-label={title}>
      <LogoEmblem className="app-logo-emblem" />
      <div className="app-logo-text" aria-hidden="true">
        <span className="app-logo-top">Zombicide</span>
        <span className="app-logo-bottom">Campaign Builder</span>
      </div>
    </div>
  );
}
