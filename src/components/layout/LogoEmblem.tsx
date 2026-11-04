// Original app emblem: a gaunt zombie hand clawing up out of cracked ground,
// flat yellow on black with a single red drop. Used by the sidebar logo, the
// phone-blocked screen and (as a static copy) public/favicon.svg - keep the
// two in sync.
export function LogoEmblem({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="10" fill="#000" />
      <g fill="none" stroke="#fecc00" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M26 31 21 12 23 8" />
        <path d="M31 29 31 6" />
        <path d="M36 30 41 10 39.5 7" />
        <path d="M40 35 48 24" />
        <path d="M25 40 14 33 10 24" />
      </g>
      <path d="M28 58V44l-4-3-1-9 7-3h6l6 3 1 8-4 4v14z" fill="#fecc00" />
      <path d="M27 44h-3l-1 3 2 1-1 3 3 1z" fill="#000" />
      <path d="M7 58q10-1 15-4M42 54q8 3 15 4" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M4 60h56" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="14 5 8 5 20" />
      <path d="M14 50l2-3M50 49l2-3M19 56h3" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M46 36c1.5 2.5 2.5 4 2.5 5.5a2.5 2.5 0 0 1-5 0c0-1.5 1-3 2.5-5.5z" fill="#be1e2d" />
    </svg>
  );
}
