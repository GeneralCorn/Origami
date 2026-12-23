export type Point2 = [number, number];

/* Every stage shares one coordinate frame, the plane of the sheet, so that the
   end of one fold lines up with the start of the next. The unit is half the
   diagonal of the square base, and the square base is centred on the origin.
   Each point below is where a corner or crease end of the real crane lands. */
const ROOT2 = Math.SQRT2;

export const CENTRE: Point2 = [0, 1];
export const CORNER_LEFT: Point2 = [-2, 1];
export const CORNER_RIGHT: Point2 = [2, 1];
export const CORNER_TOP: Point2 = [0, 3];
export const CORNER_BOTTOM: Point2 = [0, -1];
export const MID_LEFT: Point2 = [-1, 0];
export const MID_RIGHT: Point2 = [1, 0];

/* The petal fold hinges on the line y = ROOT2 - 1, where the bisectors from the
   open corner meet the upper edges of the square base. */
export const PETAL_Y = ROOT2 - 1;
export const PETAL_LEFT: Point2 = [ROOT2 - 2, PETAL_Y];
export const PETAL_RIGHT: Point2 = [2 - ROOT2, PETAL_Y];
export const PETAL_MID: Point2 = [0, PETAL_Y];
export const WING_TIP: Point2 = [0, 2 * PETAL_Y + 1];

/* Narrowing folds each lower edge to the centre line. The crease leaves the
   bottom corner at 11.25 degrees, crosses the petal line at NARROW_X and ends
   on the upper edge at SHOULDER. */
export const NARROW_X = ROOT2 * Math.tan(Math.PI / 16);
export const NARROW_LEFT: Point2 = [-NARROW_X, PETAL_Y];
export const NARROW_RIGHT: Point2 = [NARROW_X, PETAL_Y];
export const SHOULDER_LEFT: Point2 = [-0.38, 0.911];
export const SHOULDER_RIGHT: Point2 = [0.38, 0.911];

export const LAYER_GAP = 0.012;
export const FOLD_STEPS = 8;
export const FLAT_STAGES = 5;

export const mirror = (point: Point2): Point2 => [-point[0], point[1]];
