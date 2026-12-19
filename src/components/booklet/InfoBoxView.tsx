import type { InfoBox, InfoBoxIcon } from '../../data/types';
import { BlockText } from './blockText';

/** Inline SVG icon circle (filled with `color`, black vector glyph) for crisp print output. */
export function InfoBoxIconSvg({ icon, color }: { icon: Exclude<InfoBoxIcon, 'none'>; color: string }) {
  return (
    <svg className="info-box-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill={color} />
      {icon === 'alert' && (
        <g fill="#000">
          <path d="M10.1 4.6h3.8l-.7 9.6h-2.4z" />
          <circle cx="12" cy="17.8" r="1.9" />
        </g>
      )}
      {icon === 'info' && (
        <g fill="#000">
          <circle cx="12" cy="6.6" r="1.9" />
          <path d="M10.3 10.2h3.4v8.8h-3.4z" />
        </g>
      )}
      {icon === 'question' && (
        <g fill="#000">
          <path d="M12 4.5c-2.9 0-4.8 1.5-4.8 4.1h2.9c0-1 .7-1.6 1.8-1.6 1.1 0 1.7.6 1.7 1.4 0 .8-.5 1.3-1.5 1.9-1.4.8-1.9 1.6-1.9 3.2v.7h3v-.5c0-.8.3-1.3 1.4-2 1.3-.8 2.2-1.7 2.2-3.5 0-2.2-1.8-3.7-4.8-3.7z" />
          <circle cx="11.7" cy="17.9" r="1.8" />
        </g>
      )}
      {icon === 'skull' && (
        <g fill="#000">
          <path d="M12 4.3c-3.8 0-6.5 2.6-6.5 6.1 0 2.1.9 3.8 2.3 4.8v2.6c0 .7.6 1.2 1.3 1.2h5.8c.7 0 1.3-.5 1.3-1.2v-2.6c1.4-1 2.3-2.7 2.3-4.8 0-3.5-2.7-6.1-6.5-6.1z" />
          <circle cx="9.6" cy="10.8" r="1.8" fill={color} />
          <circle cx="14.4" cy="10.8" r="1.8" fill={color} />
          <path d="M12 12.6l-1 1.7h2z" fill={color} />
          <path d="M10.4 16.5v2.5M12 16.5v2.5M13.6 16.5v2.5" stroke={color} strokeWidth="0.9" />
        </g>
      )}
      {icon === 'objective' && (
        <g stroke="#000" strokeWidth="3.2" strokeLinecap="butt" fill="none">
          <path d="M6.6 6.6L17.4 17.4M17.4 6.6L6.6 17.4" />
        </g>
      )}
    </svg>
  );
}

/** Rulebook-style callout box (1 column in flow/classic, or 2 columns inside `.info-band`). */
export function InfoBoxView({ box }: { box: InfoBox }) {
  const hasIcon = box.icon !== 'none';
  const img = box.image;
  const widthStyle = img ? { width: `${Math.max(15, Math.min(70, img.widthPct))}%` } : undefined;
  return (
    <div className={box.width === 2 ? 'info-box info-box--wide' : 'info-box'}>
      <div className={hasIcon ? 'info-box-head' : 'info-box-head info-box-head--no-icon'}>
        {box.icon !== 'none' && <InfoBoxIconSvg icon={box.icon} color={box.color} />}
        <span className="info-box-title" style={{ color: box.color }}>
          {box.title}
        </span>
      </div>
      <div className="info-box-body">
        {img && (img.placement === 'left' || img.placement === 'right') && (
          <img
            className={`info-box-img info-box-img--${img.placement}`}
            src={img.dataUrl}
            alt=""
            style={widthStyle}
            draggable={false}
          />
        )}
        <BlockText text={box.content} />
        {img && img.placement === 'below' && (
          <div className="info-box-img-below">
            <img src={img.dataUrl} alt="" style={widthStyle} draggable={false} />
          </div>
        )}
      </div>
    </div>
  );
}
