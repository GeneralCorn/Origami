import { Group } from "three";
import { LAYER_GAP, NARROW_X, PETAL_Y, SHOULDER_RIGHT, WING_TIP } from "./layout";
import { createSheet } from "./paper";
import type { PaperMaterials, Point3 } from "./paper";

type CranePose = {
  raise: number;
  head: number;
  wing: number;
  flap: number;
};

const KEEL_Y = -0.05;
const HULL_HEIGHT = PETAL_Y - KEEL_Y;
const HUMP_HEIGHT = 1 - PETAL_Y;
const WING_LENGTH = WING_TIP[1] - PETAL_Y;
const LEG_PIVOT_X = 0.12;
const LEG_PIVOT_Y = 0.25;
const LEG_LENGTH = LEG_PIVOT_Y + 1;
const LEG_OUTER_X = (NARROW_X * LEG_LENGTH) / (PETAL_Y + 1) - LEG_PIVOT_X;
const HEAD_LENGTH = 0.32;
const HEAD_JOINT_Y = HEAD_LENGTH - LEG_LENGTH;
const HEAD_OUTER_X = LEG_OUTER_X - ((LEG_OUTER_X + LEG_PIVOT_X) * -HEAD_JOINT_Y) / LEG_LENGTH;
const TROUGH_SPLAY = 0.045;
const NECK_SWING = 2.46;
const TAIL_SWING = 2.38;
const HEAD_SWING = -1.4;
const WING_REST = 1.42;
const HULL_OPEN = 0.33;

/* A leg of the bird base is a folded strip, drawn as a trough: two faces that
   share the outer ridge and part slightly along the inner slit. `side` mirrors
   the neck into the tail. */
function buildLeg(materials: PaperMaterials, side: number, lowerEnd: number) {
  const ridgeTop: Point3 = [side * LEG_OUTER_X, 0, 0];
  const taper = -lowerEnd / LEG_LENGTH;
  const ridgeEnd: Point3 = [side * (LEG_OUTER_X - (LEG_OUTER_X + LEG_PIVOT_X) * taper), lowerEnd, 0];
  const leg = new Group();
  [1, -1].forEach((layer) => {
    const slitTop: Point3 = [-side * LEG_PIVOT_X, 0, layer * TROUGH_SPLAY];
    const slitEnd: Point3 = [-side * LEG_PIVOT_X, lowerEnd, layer * TROUGH_SPLAY * (1 - taper)];
    leg.add(createSheet([[ridgeTop, ridgeEnd, slitEnd, slitTop]], materials, { facing: [0, 0, layer] }));
  });
  return leg;
}

function buildHead(materials: PaperMaterials) {
  const jointX = (HEAD_OUTER_X - LEG_PIVOT_X) / 2;
  const splay = (TROUGH_SPLAY * HEAD_LENGTH) / LEG_LENGTH;
  const ridge: Point3 = [HEAD_OUTER_X - jointX, 0, 0];
  const beak: Point3 = [-LEG_PIVOT_X - jointX, -HEAD_LENGTH, 0];
  const head = new Group();
  head.position.set(jointX, HEAD_JOINT_Y, 0);
  [1, -1].forEach((layer) => {
    const slit: Point3 = [-LEG_PIVOT_X - jointX, 0, layer * splay];
    head.add(createSheet([[ridge, beak, slit]], materials, { facing: [0, 0, layer] }));
  });
  return head;
}

/* One side of the body: a hull panel hinged on the keel, carrying the wing and
   half of the hump on its top edge. Everything is a rigid panel, so opening the
   body is a rotation of the hull and a counter-rotation of what it carries. */
function buildSide(materials: PaperMaterials, layer: number) {
  const outward: Point3 = [0, 0, layer];
  const inward: Point3 = [0, 0, -layer];
  const shoulderY = LEG_PIVOT_Y - KEEL_Y;
  const shoulderX = LEG_OUTER_X + LEG_PIVOT_X;
  const hull = new Group();
  hull.position.set(0, KEEL_Y, 0);
  hull.add(
    createSheet(
      [
        [
          [-NARROW_X, HULL_HEIGHT, layer * LAYER_GAP],
          [NARROW_X, HULL_HEIGHT, layer * LAYER_GAP],
          [shoulderX, shoulderY, layer * LAYER_GAP],
          [0, 0, layer * LAYER_GAP],
          [-shoulderX, shoulderY, layer * LAYER_GAP],
        ],
      ],
      materials,
      { facing: outward },
    ),
  );

  const hump = createSheet([[[-NARROW_X, 0, 0], [NARROW_X, 0, 0], [0, HUMP_HEIGHT, 0]]], materials, {
    facing: outward,
  });
  hump.position.set(0, HULL_HEIGHT, layer * LAYER_GAP);

  const shoulderRise = SHOULDER_RIGHT[1] - PETAL_Y;
  const wing = createSheet(
    [
      [
        [-NARROW_X, 0, 0],
        [-SHOULDER_RIGHT[0], shoulderRise, 0],
        [0, WING_LENGTH, 0],
        [SHOULDER_RIGHT[0], shoulderRise, 0],
        [NARROW_X, 0, 0],
      ],
    ],
    materials,
    { facing: inward, creases: [[[0, 0, 0], [0, WING_LENGTH, 0]]] },
  );
  wing.position.set(0, HULL_HEIGHT, layer * LAYER_GAP * 2.5);
  hull.add(hump, wing);
  return { hull, hump, wing, layer };
}

export function createCraneRig(materials: PaperMaterials) {
  const group = new Group();
  const sides = [buildSide(materials, 1), buildSide(materials, -1)];
  const neck = buildLeg(materials, 1, HEAD_JOINT_Y);
  const head = buildHead(materials);
  const tail = buildLeg(materials, -1, -LEG_LENGTH);
  neck.position.set(LEG_PIVOT_X, LEG_PIVOT_Y, 0);
  tail.position.set(-LEG_PIVOT_X, LEG_PIVOT_Y, 0);
  neck.add(head);
  group.add(neck, tail, ...sides.map((side) => side.hull));

  const setPose = (pose: CranePose) => {
    const open = pose.wing * HULL_OPEN;
    /* The two hump halves lean back until their tips meet over the keel. */
    const halfWidth = HULL_HEIGHT * Math.sin(open);
    const lean = -Math.asin(Math.min(1, halfWidth / HUMP_HEIGHT));
    sides.forEach(({ hull, hump, wing, layer }) => {
      hull.rotation.x = layer * open;
      hump.rotation.x = layer * (lean - open);
      wing.rotation.x = layer * (pose.wing * WING_REST + pose.flap - open);
    });
    neck.rotation.z = pose.raise * NECK_SWING;
    tail.rotation.z = -pose.raise * TAIL_SWING;
    head.rotation.z = pose.head * HEAD_SWING;
  };

  return { group, setPose };
}
