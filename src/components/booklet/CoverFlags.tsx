import { useId } from 'react';
import { useTranslation } from '../../i18n/LocaleContext';

type FlagCode = 'gb' | 'us' | 'es' | 'fr';

const FLAGS_BY_LOCALE: Record<string, readonly FlagCode[]> = {
  en: ['gb', 'us'],
  es: ['es'],
  fr: ['fr'],
};

// Exact colors sampled from the Washington Z.C. rulebook cover vector flags:
// UK blue rgb(0,49,127) #00317F, red rgb(207,22,49) #CF1631.
export function FlagGB() {
  const clipId = useId();
  return (
    <svg viewBox="0 0 60 40" preserveAspectRatio="none" aria-hidden="true">
      <rect width="60" height="40" fill="#00317F" />
      <path d="M0 0L60 40M60 0L0 40" stroke="#fff" strokeWidth="8" />
      {/* St Patrick saltire offset clockwise inside each diagonal arm */}
      <clipPath id={clipId}>
        <path d="M0 0L30 20L0 20ZM30 20L60 0L30 0ZM30 20L60 40L60 20ZM30 20L0 40L30 40Z" />
      </clipPath>
      <path d="M0 0L60 40M60 0L0 40" stroke="#CF1631" strokeWidth="5.2" clipPath={`url(#${clipId})`} />
      <path d="M30 0V40M0 20H60" stroke="#fff" strokeWidth="13.3" />
      <path d="M30 0V40M0 20H60" stroke="#CF1631" strokeWidth="8" />
    </svg>
  );
}

// US red rgb(190,35,55) #BE2337, blue rgb(23,50,100) #173264.
// 50 stars simplified to small white circles in the 9-row staggered layout (5x6 + 4x5).
const US_STARS: Array<[number, number]> = [];
for (let r = 0; r < 9; r++) {
  const count = r % 2 === 0 ? 6 : 5;
  const cy = 2.2 + r * 2.15;
  const startX = r % 2 === 0 ? 2.6 : 4.95;
  for (let c = 0; c < count; c++) {
    US_STARS.push([startX + c * 4.75, cy]);
  }
}

export function FlagUS() {
  return (
    <svg viewBox="0 0 76 40" preserveAspectRatio="none" aria-hidden="true">
      <rect width="76" height="40" fill="#fff" />
      {[0, 2, 4, 6, 8, 10, 12].map((i) => (
        <rect key={i} x="0" y={(i * 40) / 13} width="76" height={40 / 13 + 0.08} fill="#BE2337" />
      ))}
      <rect x="0" y="0" width="30.4" height={(7 * 40) / 13} fill="#173264" />
      {US_STARS.map(([cx, cy], idx) => (
        <circle key={idx} cx={cx} cy={cy} r="0.72" fill="#fff" />
      ))}
    </svg>
  );
}

export function FlagES() {
  return (
    <svg viewBox="0 0 60 40" preserveAspectRatio="none" aria-hidden="true">
      <rect width="60" height="40" fill="#AA151B" />
      <rect x="0" y="10" width="60" height="20" fill="#F1BF00" />
    </svg>
  );
}

export function FlagFR() {
  return (
    <svg viewBox="0 0 60 40" preserveAspectRatio="none" aria-hidden="true">
      <rect x="0" y="0" width="20" height="40" fill="#002654" />
      <rect x="20" y="0" width="20" height="40" fill="#fff" />
      <rect x="40" y="0" width="20" height="40" fill="#ED2939" />
    </svg>
  );
}

function renderFlag(code: FlagCode) {
  switch (code) {
    case 'gb':
      return <FlagGB />;
    case 'us':
      return <FlagUS />;
    case 'es':
      return <FlagES />;
    case 'fr':
      return <FlagFR />;
  }
}

export function CoverFlags() {
  const { locale } = useTranslation();
  const flags = FLAGS_BY_LOCALE[locale];
  if (!flags || flags.length === 0) return null;
  return (
    <div className="cover-flags" data-locale={locale} aria-hidden="true">
      {flags.map((code) => (
        <span key={code} className={`cover-flag cover-flag--${code}`}>
          {renderFlag(code)}
        </span>
      ))}
    </div>
  );
}
