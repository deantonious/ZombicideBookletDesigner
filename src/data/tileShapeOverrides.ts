// Every tile art asset is expected to be square (one GRID_SIZE cell) - the
// map editor and booklet/print renderers both force-scale tile images to
// exactly GRID_SIZE x GRID_SIZE (independent X/Y scale factors), which
// silently stretches/distorts anything that isn't actually square. Zombicide
// Western's tiles 10/11/12 (R and V) are real exceptions - physically
// narrower "train car" tiles that are 3 board-squares wide but only 1
// board-square tall, instead of the usual 3x3 - so they get an explicit
// override here rather than being forced into a square like everything
// else. Ratios are relative to GRID_SIZE (1 = a normal tile's full width/
// height), hand-picked to the real physical proportions (3 wide x 1 tall)
// rather than the source scan's raw pixel aspect ratio (550x198, close to
// but not exactly 3:1 - likely scan-border noise).
export interface TileSizeRatio {
  widthRatio: number;
  heightRatio: number;
}

const TILE_SIZE_OVERRIDES: Record<string, TileSizeRatio> = {
  'western-base-10R': { widthRatio: 1, heightRatio: 1 / 3 },
  'western-base-10V': { widthRatio: 1, heightRatio: 1 / 3 },
  'western-base-11R': { widthRatio: 1, heightRatio: 1 / 3 },
  'western-base-11V': { widthRatio: 1, heightRatio: 1 / 3 },
  'western-base-12R': { widthRatio: 1, heightRatio: 1 / 3 },
  'western-base-12V': { widthRatio: 1, heightRatio: 1 / 3 },
};

const DEFAULT_RATIO: TileSizeRatio = { widthRatio: 1, heightRatio: 1 };

export function tileSizeRatio(tileName: string): TileSizeRatio {
  return TILE_SIZE_OVERRIDES[tileName] ?? DEFAULT_RATIO;
}
