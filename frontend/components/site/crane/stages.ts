import { Group, Matrix4, Vector3 } from "three";
import {
  CENTRE,
  CORNER_BOTTOM,
  CORNER_LEFT,
  CORNER_RIGHT,
  CORNER_TOP,
  LAYER_GAP,
  MID_LEFT,
  MID_RIGHT,
  NARROW_LEFT,
  NARROW_RIGHT,
  PETAL_LEFT,
  PETAL_MID,
  PETAL_RIGHT,
  SHOULDER_LEFT,
  SHOULDER_RIGHT,
  WING_TIP,
  mirror,
} from "./layout";
import type { Point2 } from "./layout";
import { createSheet } from "./paper";
import type { PaperMaterials, Tone } from "./paper";

type Hinge = { from: Point2; to: Point2; angle: number };

/* A rigid panel of the sheet. `layers` is its place in the stack before and
   after the fold, in units of LAYER_GAP. `hinges` are applied in order, so a
   panel that rides on another lists its own crease first and its carrier's
   crease after it. */
type Panel = {
  corners: Point2[];
  tone?: Tone;
  facing?: 1 | -1;
  layers: [number, number];
  hinges?: Hinge[];
};

/* A half turn about the crease from `from` to `to`. `lift` says which way the
   reference corner leaves the sheet first: 1 towards the viewer, -1 away. The
   sign of the turn follows from the side of the crease that corner is on. */
function crease(from: Point2, to: Point2, corner: Point2, lift: 1 | -1): Hinge {
  const cross = (to[0] - from[0]) * (corner[1] - from[1]) - (to[1] - from[1]) * (corner[0] - from[0]);
  return { from, to, angle: Math.sign(cross) * lift * Math.PI };
}

/* The same panel on the far side of the sheet, folding the opposite way. */
function behind(panel: Panel): Panel {
  return {
    ...panel,
    facing: panel.facing === -1 ? 1 : -1,
    layers: [-panel.layers[0], -panel.layers[1]],
    hinges: panel.hinges?.map((hinge) => ({ ...hinge, angle: -hinge.angle })),
  };
}

const bothSides = (panels: Panel[]) => [...panels, ...panels.map(behind)];

const diagonalFold: Panel[] = [
  { corners: [CORNER_LEFT, CORNER_BOTTOM, CORNER_RIGHT], facing: -1, layers: [0, 0] },
  {
    corners: [CORNER_LEFT, CORNER_RIGHT, CORNER_TOP],
    facing: -1,
    layers: [0, 1],
    hinges: [crease(CORNER_LEFT, CORNER_RIGHT, CORNER_TOP, 1)],
  },
];

const halfFold: Panel[] = [
  { corners: [CENTRE, CORNER_BOTTOM, CORNER_RIGHT], tone: "paper", layers: [0, 0] },
  {
    corners: [CENTRE, CORNER_LEFT, CORNER_BOTTOM],
    tone: "paper",
    layers: [0, 1],
    hinges: [crease(CENTRE, CORNER_BOTTOM, CORNER_LEFT, 1)],
  },
];

/* Squash fold. The flap swings about the crease to the edge midpoint while its
   top layer opens like a book cover about the folded edge, so the two half
   turns compose into the quarter turn that lays the cover flat on the far
   side. The layer under the cover turns like a page about the centre line. */
const swing = crease(CENTRE, MID_RIGHT, CORNER_RIGHT, 1);
const squashFold: Panel[] = [
  { corners: [CENTRE, CORNER_BOTTOM, MID_RIGHT], tone: "pale", layers: [0, 0] },
  ...bothSides([
    { corners: [CENTRE, CORNER_RIGHT, MID_RIGHT], facing: -1, layers: [1, 1], hinges: [swing] },
    {
      corners: [CENTRE, CORNER_RIGHT, MID_RIGHT],
      layers: [2, 2],
      hinges: [crease(CENTRE, CORNER_RIGHT, MID_RIGHT, 1), swing],
    },
    {
      corners: [CENTRE, CORNER_BOTTOM, MID_RIGHT],
      layers: [2, 1.5],
      hinges: [crease(CENTRE, CORNER_BOTTOM, MID_RIGHT, 1)],
    },
  ]),
];

/* Petal fold. The open corner lifts about the petal line and its two side
   triangles fold in against it, which carries each side corner to the middle of
   that line. */
const lift = crease(PETAL_LEFT, PETAL_RIGHT, CORNER_BOTTOM, 1);
const petalSide = (petal: Point2, corner: Point2): Panel => ({
  corners: [CORNER_BOTTOM, petal, corner],
  layers: [2, 1],
  hinges: [crease(CORNER_BOTTOM, petal, corner, 1), lift],
});
const petalFold: Panel[] = [
  { corners: [CENTRE, PETAL_LEFT, PETAL_RIGHT], tone: "paper", layers: [0, 0] },
  { corners: [PETAL_LEFT, PETAL_MID, CORNER_BOTTOM], tone: "paper", layers: [0, 0] },
  { corners: [PETAL_RIGHT, PETAL_MID, CORNER_BOTTOM], tone: "paper", layers: [0, 0] },
  ...bothSides([
    { corners: [PETAL_LEFT, PETAL_RIGHT, CORNER_BOTTOM], layers: [2, 2], hinges: [lift] },
    petalSide(PETAL_LEFT, MID_LEFT),
    petalSide(PETAL_RIGHT, MID_RIGHT),
  ]),
];

/* Narrowing. One crease runs from the bottom corner to the shoulder, so the
   sliver it turns over is part leg and part wing and takes the tone of each. */
const narrowSide = (narrow: Point2, petal: Point2, shoulder: Point2): Panel[] => {
  const turn = [crease(CORNER_BOTTOM, shoulder, petal, 1)];
  return [
    { corners: [narrow, petal, shoulder], tone: "pale", layers: [2, 3], hinges: turn },
    { corners: [CORNER_BOTTOM, petal, narrow], tone: "paper", layers: [1, 3], hinges: turn },
  ];
};
const narrowFold: Panel[] = [
  { corners: [CENTRE, NARROW_LEFT, NARROW_RIGHT], tone: "paper", layers: [0, 0] },
  { corners: [NARROW_LEFT, PETAL_MID, CORNER_BOTTOM], tone: "paper", layers: [0, 0] },
  { corners: [NARROW_RIGHT, PETAL_MID, CORNER_BOTTOM], tone: "paper", layers: [0, 0] },
  ...bothSides([
    {
      corners: [WING_TIP, SHOULDER_LEFT, NARROW_LEFT, NARROW_RIGHT, SHOULDER_RIGHT],
      facing: -1,
      layers: [2, 2],
    },
    ...narrowSide(NARROW_LEFT, PETAL_LEFT, SHOULDER_LEFT),
    ...narrowSide(mirror(NARROW_LEFT), mirror(PETAL_LEFT), mirror(SHOULDER_LEFT)),
  ]),
];

const STAGES = [diagonalFold, halfFold, squashFold, petalFold, narrowFold];

export function createFlatStages(materials: PaperMaterials) {
  const axis = new Vector3();
  const turn = new Matrix4();
  const step = new Matrix4();

  return STAGES.map((panels) => {
    const group = new Group();
    const sheets = panels.map((panel) => {
      const sheet = createSheet([panel.corners.map(([x, y]) => [x, y, 0])], materials, {
        tone: panel.tone,
        facing: [0, 0, panel.facing ?? 1],
      });
      sheet.matrixAutoUpdate = false;
      group.add(sheet);
      return sheet;
    });

    const setProgress = (progress: number) => {
      panels.forEach((panel, index) => {
        const { matrix } = sheets[index];
        matrix.identity();
        panel.hinges?.forEach(({ from, to, angle }) => {
          axis.set(to[0] - from[0], to[1] - from[1], 0).normalize();
          turn.makeTranslation(from[0], from[1], 0);
          turn.multiply(step.makeRotationAxis(axis, angle * progress));
          turn.multiply(step.makeTranslation(-from[0], -from[1], 0));
          matrix.premultiply(turn);
        });
        const layer = panel.layers[0] + (panel.layers[1] - panel.layers[0]) * progress;
        matrix.premultiply(step.makeTranslation(0, 0, layer * LAYER_GAP));
        sheets[index].matrixWorldNeedsUpdate = true;
      });
    };

    return { group, setProgress };
  });
}
