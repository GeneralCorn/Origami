import { Group } from "three";
import { FLAT_STAGES, FOLD_STEPS } from "./layout";
import type { PaperMaterials } from "./paper";
import { createCraneRig } from "./rig";
import { createFlatStages } from "./stages";

/* How the model is framed once a given number of folds is done: the point of
   the sheet held at the centre, its scale, the resting turn, and the height and
   footprint of the contact shadow. */
type View = {
  x: number;
  y: number;
  scale: number;
  yaw: number;
  pitch: number;
  ground: number;
  shadowWidth: number;
  shadowDepth: number;
};

const VIEWS: View[] = [
  { x: 0, y: 1, scale: 0.78, yaw: -0.5, pitch: 0.1, ground: -1.75, shadowWidth: 2.6, shadowDepth: 0.5 },
  { x: 0, y: 0.1, scale: 0.82, yaw: -0.5, pitch: 0.1, ground: -1.1, shadowWidth: 2.8, shadowDepth: 0.5 },
  { x: 0.75, y: 0.1, scale: 1.05, yaw: -0.5, pitch: 0.1, ground: -1.35, shadowWidth: 2, shadowDepth: 0.5 },
  { x: 0, y: 0, scale: 1.3, yaw: -0.5, pitch: 0.1, ground: -1.5, shadowWidth: 2.2, shadowDepth: 0.5 },
  { x: 0, y: 0.41, scale: 1.12, yaw: -0.5, pitch: 0.1, ground: -1.75, shadowWidth: 1.2, shadowDepth: 0.4 },
  { x: 0, y: 0.41, scale: 1.12, yaw: -0.5, pitch: 0.1, ground: -1.75, shadowWidth: 0.9, shadowDepth: 0.4 },
  { x: 0, y: 0.6, scale: 1.12, yaw: -0.45, pitch: 0.12, ground: -1.05, shadowWidth: 2, shadowDepth: 0.4 },
  { x: 0, y: 0.6, scale: 1.12, yaw: -0.45, pitch: 0.12, ground: -1.05, shadowWidth: 2, shadowDepth: 0.4 },
  { x: 0, y: 0.55, scale: 1.12, yaw: 0.55, pitch: 0.42, ground: -1.05, shadowWidth: 1.9, shadowDepth: 2.6 },
];

const VIEW_KEYS = Object.keys(VIEWS[0]) as (keyof View)[];
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/* `progress` counts completed folds, from 0 for the flat square to FOLD_STEPS
   for the crane, and may sit anywhere in between. The first FLAT_STAGES folds
   are separate flat models; the rest are poses of the finished rig, whose
   fully unfolded pose matches the end of the last flat stage. */
export function createCraneModel(materials: PaperMaterials) {
  const root = new Group();
  const rig = createCraneRig(materials);
  const stages = createFlatStages(materials);
  const view = { ...VIEWS[FOLD_STEPS] };
  root.add(rig.group, ...stages.map((stage) => stage.group));

  const setProgress = (progress: number, flap: number, lift: number) => {
    const stageIndex = Math.min(Math.floor(progress), FOLD_STEPS - 1);
    const within = progress - stageIndex;
    stages.forEach((stage, index) => {
      stage.group.visible = index === stageIndex;
      if (stage.group.visible) stage.setProgress(within);
    });
    rig.group.visible = stageIndex >= FLAT_STAGES;
    rig.setPose({
      raise: clamp01(progress - FLAT_STAGES),
      head: clamp01(progress - FLAT_STAGES - 1),
      wing: clamp01(progress - FLAT_STAGES - 2),
      flap,
    });

    VIEW_KEYS.forEach((key) => {
      view[key] = VIEWS[stageIndex][key] + (VIEWS[stageIndex + 1][key] - VIEWS[stageIndex][key]) * within;
    });
    root.scale.setScalar(view.scale);
    root.position.set(-view.x * view.scale, -view.y * view.scale + lift, 0);
    return view;
  };

  return { root, setProgress };
}
