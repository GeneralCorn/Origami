import {
  BackSide,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshLambertMaterial,
  SRGBColorSpace,
} from "three";
import type { Object3D } from "three";

export type Point3 = [number, number, number];

/* "duo" is real two-tone paper, coloured towards `facing` and pale behind it.
   "paper" and "pale" stand in for stacked layers that show one tone both ways. */
export type Tone = "duo" | "paper" | "pale";

type SheetOptions = {
  tone?: Tone;
  facing?: Point3;
  creases?: [Point3, Point3][];
};

export type PaperMaterials = {
  colour: MeshLambertMaterial;
  reverse: MeshLambertMaterial;
  solidPaper: MeshLambertMaterial;
  solidPale: MeshLambertMaterial;
  edge: LineBasicMaterial;
};

const surface = (side: typeof FrontSide | typeof BackSide | typeof DoubleSide) =>
  new MeshLambertMaterial({
    side,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

export function createPaperMaterials(): PaperMaterials {
  return {
    colour: surface(FrontSide),
    reverse: surface(BackSide),
    solidPaper: surface(DoubleSide),
    solidPale: surface(DoubleSide),
    edge: new LineBasicMaterial({ transparent: true, opacity: 0.7 }),
  };
}

export function disposePaperMaterials(materials: PaperMaterials) {
  Object.values(materials).forEach((material) => material.dispose());
}

/* Any CSS colour syntax is accepted, because the value is painted onto a one
   pixel canvas and read back as sRGB instead of being parsed here. */
function resolveColour(context: CanvasRenderingContext2D, value: string, target: Color) {
  context.fillStyle = value;
  context.clearRect(0, 0, 1, 1);
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  target.setRGB(red / 255, green / 255, blue / 255, SRGBColorSpace);
}

export function applyThemeColours(element: HTMLElement, materials: PaperMaterials) {
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!context) return;
  const style = getComputedStyle(element);
  const read = (name: string) => style.getPropertyValue(name).trim();
  resolveColour(context, read("--crane-paper"), materials.colour.color);
  resolveColour(context, read("--crane-paper-back"), materials.reverse.color);
  resolveColour(context, read("--crane-edge"), materials.edge.color);
  materials.solidPaper.color.copy(materials.colour.color);
  materials.solidPale.color.copy(materials.reverse.color);
}

/* Newell's method, which stays correct for the slightly non-planar polygons the
   opened body produces. */
function polygonNormal(polygon: Point3[]): Point3 {
  const normal: Point3 = [0, 0, 0];
  polygon.forEach((current, index) => {
    const next = polygon[(index + 1) % polygon.length];
    normal[0] += (current[1] - next[1]) * (current[2] + next[2]);
    normal[1] += (current[2] - next[2]) * (current[0] + next[0]);
    normal[2] += (current[0] - next[0]) * (current[1] + next[1]);
  });
  return normal;
}

/* Builds one piece of paper from convex polygons. Each polygon is wound so its
   coloured face looks along `facing`, fanned into triangles, and outlined, so a
   caller only ever lists corners. */
export function createSheet(polygons: Point3[][], materials: PaperMaterials, options: SheetOptions = {}) {
  const { tone = "duo", facing = [0, 0, 1], creases = [] } = options;
  const positions: number[] = [];
  const lines: number[] = [];

  polygons.forEach((polygon) => {
    const normal = polygonNormal(polygon);
    const isFacing = normal[0] * facing[0] + normal[1] * facing[1] + normal[2] * facing[2] >= 0;
    const wound = isFacing ? polygon : [...polygon].reverse();
    for (let index = 1; index < wound.length - 1; index += 1) {
      positions.push(...wound[0], ...wound[index], ...wound[index + 1]);
    }
    polygon.forEach((corner, index) => {
      lines.push(...corner, ...polygon[(index + 1) % polygon.length]);
    });
  });
  creases.forEach(([start, end]) => lines.push(...start, ...end));

  const faces = new BufferGeometry();
  faces.setAttribute("position", new Float32BufferAttribute(positions, 3));
  const outline = new BufferGeometry();
  outline.setAttribute("position", new Float32BufferAttribute(lines, 3));

  const sheet = new Group();
  if (tone === "duo") {
    sheet.add(new Mesh(faces, materials.colour), new Mesh(faces, materials.reverse));
  } else {
    sheet.add(new Mesh(faces, tone === "paper" ? materials.solidPaper : materials.solidPale));
  }
  sheet.add(new LineSegments(outline, materials.edge));
  return sheet;
}

export function disposeGeometries(root: Object3D) {
  root.traverse((child) => {
    if (child instanceof Mesh || child instanceof LineSegments) child.geometry.dispose();
  });
}
