export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;
}

export const TILE_NAMES: string[] = (() => {
  const names: string[] = [];
  for (let i = 1; i <= 21; i++) {
    names.push(`${i}R`);
    names.push(`${i}V`);
  }
  return names;
})();

export function tileImageUrl(tileName: string): string {
  return assetUrl(`images/tiles/${tileName}.png`);
}

export const TOKEN_NAMES: string[] = [
  'Car-Humvee',
  'Car-PimpMobile',
  'Car-PoliceCar',
  'Door-Closed-Blue',
  'Door-Closed-Green',
  'Door-Closed-Red',
  'Door-Open-Blue',
  'Door-Open-Red',
  'Door-Open_Green',
  'Exit',
  'Noise Token',
  'Objective-Blue',
  'Objective-Green',
  'Objective-Red',
  'Pimweapon Crate',
  'Spawn-Blue',
  'Spawn-Green',
  'Spawn-Red',
  'Spawn-StartingSpawn',
  'Survivor Starting Zone',
  'Token-LightBeam',
];

export function tokenImageUrl(tokenName: string): string {
  return assetUrl(`images/tokens/${encodeURIComponent(tokenName)}.png`);
}

// Car token art is a tall rectangular card (~59x104px) while every other
// token's art is a small square-ish chit (~25-50px per side), so the same
// flat scale multiplier that looks right for a normal token renders a car
// far larger on the map. 0.35 brings a car's long edge in line with the
// widest normal token's long edge at the default 0.7 scale, without
// touching the (correctly authored) source art itself.
export function defaultTokenScale(tokenName: string): number {
  return tokenName.startsWith('Car-') ? 0.35 : 0.7;
}

// Glyphs available in the WC_Rhesus_B_Bta blood-stain font, ported from the
// original <select id="stain-type"> options.
export const BLOOD_STAIN_GLYPHS: string[] = [
  'X', 'D', 'F', 'J', 'L', 'R',
  'd', 'g', 'h', 'i', 'l', 't', 'w', 'y',
  '3', '9', '-', '*', '=', '<', 'ì', 'ò',
];
