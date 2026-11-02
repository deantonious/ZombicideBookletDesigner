"""Generate src/data/tileDoors.ts from the hand annotations below.

  python -I scripts/missions/gen-tile-doors.py

Hi-res art: "ZOMBICIDE 2.0 Tiles with number.zip" (2240 px faces 1R-21V, same orientation as
public/images/tiles; extract only the PNGs into a scratch dir, run python with -I). Rio/PariZ
(22-35) are not in that zip; the 550 px in-app art was used and shows no door frames.
Each annotation is (fx, fy, wall): the doorway centre on the wall line, in the
UNROTATED tile frame (0..1, y down), and the side of the room the doorway is on
(= the direction the door faces outward). Sources: the 134 official door
detections in scripts/missions/tokens/*.json (ground truth, snapped to the wall
line) plus a few doorways visible in the art (marked 'art'). The room cell and
the `to` kind are derived from the 3x3 zone grid in src/data/tileZones.ts.
Re-run after changing either. Faces that are not listed have no doorway that
could be verified in the art / detections.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TS_ZONES = ROOT / "src" / "data" / "tileZones.ts"
OUT = ROOT / "src" / "data" / "tileDoors.ts"

# fmt: off
A = {
 # --- detections (official maps) ---
 '1R': [(0.5,0.31,'top'),(0.0,0.5,'left'),(0.16,0.69,'bottom'),(0.30,0.84,'left'),(0.69,0.84,'right'),(0.48,1.0,'bottom')],
 '1V': [(0.0,0.47,'left'),(0.70,0.5,'right'),(0.0,0.82,'left'),(0.18,1.0,'bottom'),(0.5,1.0,'bottom')],
 '2R': [(0.0,0.49,'left'),(0.17,0.69,'bottom'),(0.30,0.86,'left')],
 '2V': [(0.0,0.5,'left'),(0.5,1.0,'bottom')],
 '3R': [(0.45,0.69,'bottom'),(0.0,0.5,'left'),(1.0,0.49,'right')],
 '3V': [(0.18,0.0,'top'),(0.5,0.0,'top'),(0.0,0.18,'left'),(0.0,0.55,'left'),(0.5,0.69,'bottom')],
 '4R': [(0.6,0.31,'top'),(0.45,0.69,'bottom'),(0.31,0.57,'left')],
 '4V': [(0.47,0.0,'top'),(0.82,0.0,'top'),(1.0,0.19,'right'),(1.0,0.53,'right'),(0.5,0.34,'top'),(0.67,0.59,'left')],
 '5R': [(0.69,0.5,'right'),(0.5,1.0,'bottom'),(0.55,0.67,'top')],
 '5V': [(0.45,0.0,'top'),(0.81,0.0,'top'),(1.0,0.26,'right'),(1.0,0.74,'right'),(0.31,0.89,'left'),(0.42,1.0,'bottom'),(0.82,1.0,'bottom')],
 '6R': [(0.5,0.0,'top'),(0.69,0.11,'right')],
 '6V': [(0.45,0.0,'top'),(0.84,0.0,'top'),(1.0,0.25,'right'),(0.31,0.12,'left'),(0.31,0.49,'left'),(0.47,1.0,'bottom'),(0.83,1.0,'bottom')],
 '7V': [(0.5,0.31,'top'),(1.0,0.5,'right'),(0.69,0.82,'right'),(0.52,1.0,'bottom'),(0.0,0.83,'left')],
 '8R': [(0.69,0.5,'right'),(0.31,0.5,'left'),(0.5,1.0,'bottom'),(0.57,0.67,'top')],
 '8V': [(0.69,0.54,'right'),(0.18,1.0,'bottom'),(0.56,1.0,'bottom'),(0.18,0.0,'top'),(0.0,0.25,'left')],
 '9V': [(0.33,0.5,'left'),(0.5,0.31,'top'),(1.0,0.46,'right'),(1.0,0.82,'right'),(0.84,1.0,'bottom')],
 '13V': [(0.37,0.19,'right')],
 '14V': [(0.69,0.11,'left')],
 '15V': [(0.67,0.56,'right')],
 '16R': [(0.5,0.31,'top')],
 '17V': [(0.43,0.98,'bottom')],
 '19V': [(0.2,1.0,'bottom')],
 # --- art-only (existing) ---
 '19R': [(0.47,0.2,'top')],
 '20V': [(0.5,0.2,'top')],
}
# fmt: on

# Doorways read from the hi-res art (2240 px for 1-21; the 550 px Rio/PariZ art shows no door
# frames). Tuples are (fx, fy, wall) or (fx, fy, wall, (row, col)) when the 3x3 grid puts the
# room behind the doorway in the wrong cell (explicit room cell). Doorways within 0.06 of an
# existing one on the same wall are dropped (the detection wins).
# fmt: off
B = {
 '1R': [(0.31,0.52,'right'),(0.5,0.69,'bottom')],
 '1V': [(0.30,0.648,'top'),(0.55,0.648,'top'),(0.345,0.84,'right')],
 '2R': [(0.515,0.305,'top'),(0.305,0.49,'right'),(0.485,0.69,'bottom'),(0.695,0.5,'right'),(0.50,1.0,'bottom')],
 '2V': [(0.5,0.305,'top'),(0.30,0.648,'top'),(0.55,0.648,'top'),(0.35,0.845,'right'),(0.69,0.88,'right'),(0.0,0.82,'left'),(0.175,1.0,'bottom')],
 '3R': [(0.325,0.567,'right')],
 '3V': [(0.29,0.345,'bottom'),(0.35,0.525,'right'),(0.69,0.10,'right')],
 '4R': [(0.0,0.495,'left'),(1.0,0.50,'right')],
 '4V': [(0.30,0.10,'left'),(0.65,0.295,'right'),(0.825,0.347,'top'),(0.478,0.695,'bottom')],
 '5V': [(0.55,0.49,'right'),(0.55,0.64,'right'),(0.48,0.41,'top'),(0.62,0.572,'top')],
 '6R': [(0.42,0.335,'bottom'),(0.485,0.69,'bottom')],
 '6V': [(0.547,0.085,'right',(0,1)),(0.48,0.405,'bottom',(0,1)),(0.55,0.473,'right',(1,1)),(0.55,0.645,'right',(1,1)),(0.63,0.567,'top',(2,2))],
 '7R': [(0.497,0.30,'top'),(0.575,0.665,'bottom'),(0.30,0.88,'left'),(0.50,1.0,'bottom')],
 '7V': [(0.305,0.50,'right'),(0.13,0.685,'bottom'),(0.0,0.47,'left'),(0.49,0.69,'bottom'),(0.69,0.52,'right')],
 '8V': [(0.52,0.41,'bottom',(0,1)),(0.37,0.567,'bottom',(1,0)),(0.45,0.49,'right',(1,0))],
 '9R': [(0.50,0.30,'top'),(0.50,0.695,'bottom')],
 '9V': [(0.535,0.69,'bottom'),(0.69,0.50,'right'),(0.87,0.69,'bottom'),(0.0,0.50,'left'),(0.305,0.825,'left')],
 '10R': [(0.26,0.08,'right',(0,0)),(0.695,0.09,'right',(0,1)),(0.205,0.40,'top',(1,0)),(0.21,0.655,'bottom',(1,0)),(0.50,0.655,'bottom',(1,1))],
 '11R': [(0.117,0.23,'top',(1,0)),(0.16,0.65,'bottom'),(0.85,0.167,'top',(0,2)),(0.847,0.653,'bottom'),(0.505,0.655,'bottom')],
 '12R': [(0.76,0.085,'right',(0,1)),(0.425,0.648,'bottom')],
 '12V': [(0.442,0.415,'bottom',(0,1)),(0.562,0.572,'top',(2,1)),(0.0,0.49,'left',(1,0)),(1.0,0.49,'right',(1,2)),(0.08,0.41,'bottom',(0,0)),(0.08,0.575,'top',(2,0)),(0.31,0.15,'right',(0,0)),(0.92,0.575,'top',(2,2)),(0.93,0.41,'bottom',(0,2))],
 '13R': [(0.18,0.232,'top',(1,0)),(0.6,0.0,'top'),(0.52,0.352,'bottom')],
 '13V': [(0.09,0.35,'bottom'),(0.39,0.44,'right'),(0.545,0.62,'bottom'),(0.39,0.915,'right'),(0.905,0.66,'bottom')],
 '14R': [(0.5,0.0,'top')],
 '14V': [(0.295,0.58,'right'),(0.085,0.705,'top',(2,0))],
 '15R': [(0.745,0.27,'left',(1,2))],
 '15V': [(0.09,0.27,'bottom'),(0.085,0.662,'top'),(0.35,0.91,'right'),(0.71,0.90,'right'),(0.91,0.415,'top',(1,2)),(0.91,0.665,'bottom',(1,2))],
 '16R': [(0.2,0.495,'left'),(0.8,0.495,'right'),(0.5,0.56,'bottom')],
 '16V': [(0.9,0.205,'top',(1,2)),(0.8,0.475,'right',(1,1))],
 '17R': [(0.51,0.205,'top'),(0.48,0.80,'bottom')],
 '17V': [(0.40,0.205,'top')],
 '18R': [(0.50,0.295,'bottom'),(0.50,0.705,'top')],
 '18V': [(0.55,0.20,'top'),(0.795,0.835,'right')],
 '19V': [(0.795,0.50,'right',(1,1))],
 '20R': [(0.50,0.205,'top',(1,1)),(0.50,0.795,'bottom',(1,1))],
 '21R': [(0.385,0.205,'top'),(0.205,0.505,'left')],
 # Rio / PariZ (550 px art): only bare wall openings are visible, no door frames; the clear ones are listed.
 '25R': [(0.84,0.29,'bottom',(0,2))],
 '25V': [(0.08,0.675,'bottom',(1,0)),(0.34,0.675,'bottom',(1,1))],
 '26V': [(0.245,0.635,'right',(1,0))],
 '27V': [(0.125,0.49,'bottom',(0,0))],
 '28V': [(0.10,0.49,'bottom',(1,0))],
 '29V': [(0.64,0.45,'left',(1,2))],
 '30V': [(0.46,0.30,'top',(1,1))],
 '35V': [(0.38,0.30,'bottom',(0,1))],
}
# fmt: on
for _n, _l in B.items():
    cur = A.setdefault(_n, [])
    for _d in _l:
        if any(e[2] == _d[2] and abs(e[0] - _d[0]) < 0.06 and abs(e[1] - _d[1]) < 0.06 for e in cur):
            continue
        cur.append(_d)

DIRS = {'top': (0, -1), 'right': (1, 0), 'bottom': (0, 1), 'left': (-1, 0)}


def parse():
    src = TS_ZONES.read_text(encoding="utf-8")
    block = src.split("// RAW-BEGIN")[1].split("// RAW-END")[0]
    tiles = {}
    for line in block.splitlines():
        m = re.match(r"\s*'(\w+)':\s*\{\s*g:\s*\[([^\]]*)\]", line)
        if m:
            tiles[m.group(1)] = re.findall(r"'([^']*)'", m.group(2))
    return tiles


def cell(g, x, y):
    if x < 0 or y < 0 or x >= 1 or y >= 1:
        return None
    return g[int(y * 3)][int(x * 3)], int(y * 3), int(x * 3)


def key(n):
    return (int(re.match(r"\d+", n).group()), n[-1])


HEADER = """/**
 * Doorways printed in the Zombicide 2E tile art, per tile face, in the UNROTATED
 * tile frame. GENERATED by `scripts/missions/gen-tile-doors.py` (annotations live
 * there) - do not edit by hand. Sources: the official door detections
 * (`scripts/missions/tokens`) snapped to the wall line, plus a few doorways read
 * from the hi-res art (room<->room AND room<->street doorways). Faces not listed
 * have no printed door frame (open fields, catacombs, the hand-drawn Rio/PariZ
 * photo tiles whose art has no visible door frames).
 *
 * `fx`,`fy` is the doorway centre on the wall line (0..1 of the tile, y down).
 * `wall` is the side of the room the doorway is on, i.e. the direction the door
 * faces outward. `room` is the [row, col] zone cell of the room behind the
 * doorway. `to` is what lies on the other side (`street` includes open ground);
 * `edge` means the doorway is on the tile's own border, so the other side is the
 * neighbouring tile (the placer checks it). Rotation is clockwise like
 * `rotatedCells`.
 */
import type { TileEdge } from './tileMetadata';
import type { TileRotation } from './types';

export interface TileDoor {
  fx: number;
  fy: number;
  wall: TileEdge;
  room: [number, number];
  to: 'street' | 'room';
  edge?: boolean;
}

export const TILE_DOORS: Record<string, TileDoor[]> = {
"""

FOOTER = """};

const EDGES: TileEdge[] = ['top', 'right', 'bottom', 'left'];

/** The tile's doorways after rotating the placed tile `rotation` degrees clockwise. */
export function rotatedDoorSpots(tileName: string, rotation: TileRotation): TileDoor[] {
  const steps = (rotation / 90) % 4;
  return (TILE_DOORS[tileName] ?? []).map((d) => {
    let { fx, fy } = d;
    let [r, c] = d.room;
    for (let i = 0; i < steps; i++) {
      [fx, fy] = [1 - fy, fx];
      [r, c] = [c, 2 - r];
    }
    return { ...d, fx, fy, wall: EDGES[(EDGES.indexOf(d.wall) + steps) % 4], room: [r, c] };
  });
}
"""


def main():
    zones = parse()
    lines = []
    for name in sorted(A, key=key):
        g = zones[name]
        out = []
        for ann in A[name]:
            fx, fy, wall = ann[:3]
            dx, dy = DIRS[wall]
            room = tuple(ann[3]) if len(ann) > 3 else None
            for step in (() if room else (0.06, 0.2, 0.34, 0.5)):
                c = cell(g, min(max(fx - dx * step, 0), 0.999), min(max(fy - dy * step, 0), 0.999))
                if c and c[0].isupper():
                    room = (c[1], c[2])
                    if step > 0.06:
                        print(f"note {name} ({fx},{fy},{wall}): room cell found {step} inside", file=sys.stderr)
                    break
            if room is None:
                print(f"ERROR {name} ({fx},{fy},{wall}): no room behind the doorway", file=sys.stderr)
                continue
            o = cell(g, fx + dx * 0.06, fy + dy * 0.06)
            edge = o is None
            if edge:
                to = 'street'
            elif o[0] in '.o':
                to = 'street'
            elif o[0].isupper():
                to = 'room'
            else:
                print(f"ERROR {name} ({fx},{fy},{wall}): blocked outside", file=sys.stderr)
                continue
            out.append(f"{{ fx: {fx}, fy: {fy}, wall: '{wall}', room: [{room[0]}, {room[1]}], to: '{to}'{', edge: true' if edge else ''} }}")
        lines.append(f"  '{name}': [\n    " + ",\n    ".join(out) + ",\n  ],")
    OUT.write_text(HEADER + "\n".join(lines) + "\n" + FOOTER, encoding="utf-8")
    print(f"wrote {OUT}")


main()
