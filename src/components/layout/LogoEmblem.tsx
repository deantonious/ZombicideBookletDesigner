import { assetUrl } from '../../data/assetManifest';

// App emblem artwork stored in public/app-icon.png (matching public/favicon.*
// and public/apple-touch-icon.png). Uses assetUrl() for subpath deployments.
export function LogoEmblem({ className }: { className?: string }) {
  return (
    <img
      className={className}
      src={assetUrl('app-icon.png')}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}
