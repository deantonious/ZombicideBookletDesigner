import { BLOOD_STAIN_GLYPHS } from '../../data/assetManifest';

export function StainTypePicker({ value, onChange }: { value: string; onChange: (type: string) => void }) {
  return (
    <div className="stain-type-picker">
      {BLOOD_STAIN_GLYPHS.map((glyph) => (
        <button
          key={glyph}
          type="button"
          className={`stain-type-option${glyph === value ? ' active' : ''}`}
          title={glyph}
          onClick={() => onChange(glyph)}
        >
          <span className="stain">{glyph}</span>
        </button>
      ))}
    </div>
  );
}
