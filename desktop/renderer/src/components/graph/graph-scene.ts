import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import type { KnowledgeGraph } from "@/lib/api/graph";

/**
 * The WebGL half of the knowledge graph.
 *
 * Three draw calls carry the whole picture: one point batch for passages,
 * one line batch for edges, one point batch for documents. Positions come
 * finished from the backend, so nothing is simulated here and a frame is
 * only drawn when the camera or the emphasis actually changed. That is
 * what lets a library of thousands of passages spin on integrated
 * graphics without the fan noticing.
 */

export interface SceneColors {
  /** Text colour, used for edges and the ring on the selected node. */
  ink: string;
  /** The panel behind the canvas, used for the ring that separates overlapping nodes. */
  surface: string;
  /** One colour per cluster, in cluster order. */
  clusters: string[];
}

export interface SceneLabel {
  key: string;
  text: string;
  kind: "cluster" | "node";
  x: number;
  y: number;
  z: number;
  /** For a document label, the node it names, so it can sit clear of the disc. */
  node?: number;
}

export interface SceneEmphasis {
  /** Per node, 1 for full strength down to 0 for hidden. Null means all full. */
  strengths: Float32Array | null;
  /** The node drawn with a ring and with its edges strong, or -1. */
  selected: number;
}

export interface SceneHandlers {
  onHover: (node: number) => void;
  onSelect: (node: number) => void;
  /** The person took hold of the camera. */
  onGrab: () => void;
}

const REFERENCE_DISTANCE = 3.2;
const NODE_MIN_PX = 9;
const NODE_MAX_PX = 24;
const PASSAGE_PX = 2.6;
const PASSAGE_STRENGTH = 0.6;
const PASSAGE_REACH_PX = 5;
const EDGE_STRENGTH = 0.34;
const FOCUS_SCALE = 1.4;
const CLICK_SLOP_PX = 4;
const FLIGHT_MS = 650;
const INTRO_MS = 900;
const LABEL_GAP_PX = 6;

const POINT_VERTEX = `
attribute float size;
attribute vec3 tint;
attribute float strength;
attribute float halo;
uniform float zoom;
uniform float reveal;
uniform float focus;
varying vec3 vTint;
varying float vAlpha;
varying float vHalo;
void main() {
  vec4 view = modelViewMatrix * vec4(position * reveal, 1.0);
  gl_Position = projectionMatrix * view;
  float depth = max(-view.z, 0.05);
  gl_PointSize = size * zoom / depth;
  vTint = tint;
  vHalo = halo;
  vAlpha = strength * clamp(1.15 - 0.3 * (depth - focus + 1.0), 0.6, 1.0) * smoothstep(0.55, 1.0, reveal);
}`;

const POINT_FRAGMENT = `
uniform vec3 surface;
uniform vec3 ink;
uniform float ringed;
varying vec3 vTint;
varying float vAlpha;
varying float vHalo;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  if (r > 1.0) discard;
  vec3 ring = mix(surface, ink, vHalo);
  vec3 colour = mix(vTint, ring, ringed * smoothstep(0.7, 0.78, r));
  gl_FragColor = vec4(colour, vAlpha * (1.0 - smoothstep(0.9, 1.0, r)));
}`;

const EDGE_VERTEX = `
attribute float strength;
uniform float reveal;
uniform float focus;
varying float vAlpha;
void main() {
  vec4 view = modelViewMatrix * vec4(position * reveal, 1.0);
  gl_Position = projectionMatrix * view;
  vAlpha = strength * clamp(1.15 - 0.3 * (-view.z - focus + 1.0), 0.6, 1.0) * smoothstep(0.55, 1.0, reveal);
}`;

const EDGE_FRAGMENT = `
uniform vec3 ink;
varying float vAlpha;
void main() {
  gl_FragColor = vec4(ink, vAlpha);
}`;

function channels(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

interface Flight {
  startedAt: number;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  fromEye: THREE.Vector3;
  toEye: THREE.Vector3;
}

export class GraphScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(45, 1, 0.05, 50);
  private readonly scene = new THREE.Scene();
  private readonly controls: OrbitControls;
  private readonly uniforms = {
    zoom: { value: 1 },
    reveal: { value: 1 },
    focus: { value: REFERENCE_DISTANCE },
    surface: { value: new THREE.Vector3(1, 1, 1) },
    ink: { value: new THREE.Vector3(0, 0, 0) },
  };
  private readonly nodeGeometry = new THREE.BufferGeometry();
  private readonly passageGeometry = new THREE.BufferGeometry();
  private readonly edgeGeometry = new THREE.BufferGeometry();
  private readonly passages: THREE.Points;
  private readonly baseSizes: Float32Array;
  private readonly baseEdgeStrengths: Float32Array;
  private readonly depths: Float32Array;
  private readonly order: Uint32Array;
  private readonly labelLayer: HTMLDivElement;
  private readonly labelElements = new Map<string, HTMLDivElement>();
  private readonly labelSizes = new Map<string, { width: number; height: number }>();
  private readonly resizeObserver: ResizeObserver;
  private readonly scratch = new THREE.Vector3();
  private readonly viewProjection = new THREE.Matrix4();
  private labels: SceneLabel[] = [];
  private emphasis: SceneEmphasis = { strengths: null, selected: -1 };
  private hovered = -1;
  private pointer: { x: number; y: number } | null = null;
  private pressedAt: { x: number; y: number } | null = null;
  private flight: Flight | null = null;
  private introStartedAt: number | null = null;
  private frameRequest = 0;
  private width = 1;
  private height = 1;

  constructor(
    private readonly container: HTMLElement,
    private readonly graph: KnowledgeGraph,
    private readonly handlers: SceneHandlers,
    private readonly labelClasses: Record<SceneLabel["kind"], string>,
    animateIntro: boolean,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);
    const canvas = this.renderer.domElement;
    canvas.className = "absolute inset-0 h-full w-full touch-none outline-none";
    container.appendChild(canvas);

    this.labelLayer = document.createElement("div");
    this.labelLayer.className = "pointer-events-none absolute inset-0 overflow-hidden";
    container.appendChild(this.labelLayer);

    this.camera.position.set(0, 0, REFERENCE_DISTANCE);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 9;
    this.controls.autoRotateSpeed = 0.55;
    this.controls.zoomToCursor = true;
    this.controls.addEventListener("change", this.requestFrame);
    this.controls.addEventListener("start", this.handleGrab);

    const nodeCount = graph.nodes.length;
    const mostSegments = Math.max(1, ...graph.nodes.map((node) => node.segments));
    const nodePositions = new Float32Array(nodeCount * 3);
    this.baseSizes = new Float32Array(nodeCount);
    graph.nodes.forEach((node, index) => {
      nodePositions.set([node.x, node.y, node.z], index * 3);
      this.baseSizes[index] = NODE_MIN_PX + (NODE_MAX_PX - NODE_MIN_PX) * Math.sqrt(node.segments / mostSegments);
    });
    this.depths = new Float32Array(nodeCount);
    this.order = new Uint32Array(nodeCount).map((_, index) => index);
    this.nodeGeometry.setAttribute("position", new THREE.BufferAttribute(nodePositions, 3));
    this.nodeGeometry.setAttribute("size", new THREE.BufferAttribute(this.baseSizes.slice(), 1));
    this.nodeGeometry.setAttribute("tint", new THREE.BufferAttribute(new Float32Array(nodeCount * 3), 3));
    this.nodeGeometry.setAttribute("strength", new THREE.BufferAttribute(new Float32Array(nodeCount).fill(1), 1));
    this.nodeGeometry.setAttribute("halo", new THREE.BufferAttribute(new Float32Array(nodeCount), 1));
    this.nodeGeometry.setIndex(new THREE.BufferAttribute(this.order, 1));

    const passageCount = graph.passages.owners.length;
    this.passageGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(graph.passages.positions), 3));
    this.passageGeometry.setAttribute("size", new THREE.BufferAttribute(new Float32Array(passageCount).fill(PASSAGE_PX), 1));
    this.passageGeometry.setAttribute("tint", new THREE.BufferAttribute(new Float32Array(passageCount * 3), 3));
    this.passageGeometry.setAttribute("strength", new THREE.BufferAttribute(new Float32Array(passageCount).fill(PASSAGE_STRENGTH), 1));
    this.passageGeometry.setAttribute("halo", new THREE.BufferAttribute(new Float32Array(passageCount), 1));

    const edgeCount = graph.edges.length;
    const edgePositions = new Float32Array(edgeCount * 6);
    this.baseEdgeStrengths = new Float32Array(edgeCount * 2);
    const weights = graph.edges.map((edge) => edge.weight);
    const lightest = Math.min(...weights, 1);
    const range = Math.max(Math.max(...weights, 0) - lightest, 1e-6);
    graph.edges.forEach((edge, index) => {
      const from = graph.nodes[edge.source];
      const to = graph.nodes[edge.target];
      edgePositions.set([from.x, from.y, from.z, to.x, to.y, to.z], index * 6);
      const strength = EDGE_STRENGTH * (0.45 + 0.55 * ((edge.weight - lightest) / range));
      this.baseEdgeStrengths.set([strength, strength], index * 2);
    });
    this.edgeGeometry.setAttribute("position", new THREE.BufferAttribute(edgePositions, 3));
    this.edgeGeometry.setAttribute("strength", new THREE.BufferAttribute(this.baseEdgeStrengths.slice(), 1));

    const pointMaterial = (ringed: number) =>
      new THREE.ShaderMaterial({
        vertexShader: POINT_VERTEX,
        fragmentShader: POINT_FRAGMENT,
        uniforms: { ...this.uniforms, ringed: { value: ringed } },
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
    this.passages = new THREE.Points(this.passageGeometry, pointMaterial(0));
    const edges = new THREE.LineSegments(
      this.edgeGeometry,
      new THREE.ShaderMaterial({
        vertexShader: EDGE_VERTEX,
        fragmentShader: EDGE_FRAGMENT,
        uniforms: this.uniforms,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    const nodes = new THREE.Points(this.nodeGeometry, pointMaterial(1));
    [this.passages, edges, nodes].forEach((object, layer) => {
      object.renderOrder = layer;
      object.frustumCulled = false;
      this.scene.add(object);
    });

    canvas.addEventListener("pointermove", this.handlePointerMove);
    canvas.addEventListener("pointerleave", this.handlePointerLeave);
    canvas.addEventListener("pointerdown", this.handlePointerDown);
    canvas.addEventListener("pointerup", this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(container);
    this.handleResize();

    if (animateIntro) {
      this.uniforms.reveal.value = 0.55;
      this.introStartedAt = performance.now();
    }
    this.requestFrame();
  }

  setColors(colors: SceneColors): void {
    this.uniforms.surface.value.set(...channels(colors.surface));
    this.uniforms.ink.value.set(...channels(colors.ink));
    const palette = colors.clusters.map(channels);
    const nodeTints = this.nodeGeometry.getAttribute("tint") as THREE.BufferAttribute;
    this.graph.nodes.forEach((node, index) => {
      nodeTints.setXYZ(index, ...palette[node.cluster % palette.length]);
    });
    nodeTints.needsUpdate = true;
    const passageTints = this.passageGeometry.getAttribute("tint") as THREE.BufferAttribute;
    this.graph.passages.owners.forEach((owner, index) => {
      passageTints.setXYZ(index, ...palette[this.graph.nodes[owner].cluster % palette.length]);
    });
    passageTints.needsUpdate = true;
    this.requestFrame();
  }

  setEmphasis(emphasis: SceneEmphasis): void {
    this.emphasis = emphasis;
    this.applyEmphasis();
  }

  setLabels(labels: SceneLabel[]): void {
    this.labels = labels;
    const live = new Set(labels.map((label) => label.key));
    for (const [key, element] of this.labelElements) {
      if (!live.has(key)) {
        element.remove();
        this.labelElements.delete(key);
        this.labelSizes.delete(key);
      }
    }
    for (const label of labels) {
      let element = this.labelElements.get(label.key);
      if (!element) {
        element = document.createElement("div");
        this.labelLayer.appendChild(element);
        this.labelElements.set(label.key, element);
      }
      element.className = `absolute top-0 left-0 will-change-transform ${this.labelClasses[label.kind]}`;
      element.textContent = label.text;
      this.labelSizes.set(label.key, { width: element.offsetWidth, height: element.offsetHeight });
    }
    this.requestFrame();
  }

  setPassagesVisible(visible: boolean): void {
    this.passages.visible = visible;
    this.requestFrame();
  }

  setAutoRotate(spinning: boolean): void {
    this.controls.autoRotate = spinning;
    this.requestFrame();
  }

  /** Glide the camera to look at one node from the direction it is already facing. */
  focusNode(index: number): void {
    const node = this.graph.nodes[index];
    const target = new THREE.Vector3(node.x, node.y, node.z);
    const heading = this.camera.position.clone().sub(this.controls.target).normalize();
    const distance = Math.min(Math.max(this.camera.position.distanceTo(this.controls.target), 1.1), 1.9);
    this.fly(target, target.clone().addScaledVector(heading, distance));
  }

  resetView(): void {
    this.fly(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, REFERENCE_DISTANCE));
  }

  dispose(): void {
    cancelAnimationFrame(this.frameRequest);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointermove", this.handlePointerMove);
    canvas.removeEventListener("pointerleave", this.handlePointerLeave);
    canvas.removeEventListener("pointerdown", this.handlePointerDown);
    canvas.removeEventListener("pointerup", this.handlePointerUp);
    this.controls.dispose();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Points || object instanceof THREE.LineSegments) {
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      }
    });
    this.renderer.dispose();
    canvas.remove();
    this.labelLayer.remove();
  }

  private fly(toTarget: THREE.Vector3, toEye: THREE.Vector3): void {
    this.flight = {
      startedAt: performance.now(),
      fromTarget: this.controls.target.clone(),
      toTarget,
      fromEye: this.camera.position.clone(),
      toEye,
    };
    this.requestFrame();
  }

  private applyEmphasis(): void {
    const { strengths, selected } = this.emphasis;
    const focus = this.hovered >= 0 ? this.hovered : this.emphasis.selected;
    const nodeStrengths = this.nodeGeometry.getAttribute("strength") as THREE.BufferAttribute;
    const sizes = this.nodeGeometry.getAttribute("size") as THREE.BufferAttribute;
    const halos = this.nodeGeometry.getAttribute("halo") as THREE.BufferAttribute;
    for (let index = 0; index < this.graph.nodes.length; index += 1) {
      const lifted = index === selected || index === this.hovered;
      nodeStrengths.setX(index, lifted ? 1 : strengths ? strengths[index] : 1);
      sizes.setX(index, this.baseSizes[index] * (lifted ? FOCUS_SCALE : 1));
      halos.setX(index, index === selected ? 1 : 0);
    }
    nodeStrengths.needsUpdate = true;
    sizes.needsUpdate = true;
    halos.needsUpdate = true;

    const edgeStrengths = this.edgeGeometry.getAttribute("strength") as THREE.BufferAttribute;
    this.graph.edges.forEach((edge, index) => {
      let strength = this.baseEdgeStrengths[index * 2];
      if (strengths && (strengths[edge.source] <= 0 || strengths[edge.target] <= 0)) {
        strength = 0;
      } else if (focus >= 0) {
        strength = edge.source === focus || edge.target === focus ? 0.85 : strength * 0.25;
      } else if (strengths) {
        strength *= Math.min(strengths[edge.source], strengths[edge.target]);
      }
      edgeStrengths.setX(index * 2, strength);
      edgeStrengths.setX(index * 2 + 1, strength);
    });
    edgeStrengths.needsUpdate = true;

    const passageStrengths = this.passageGeometry.getAttribute("strength") as THREE.BufferAttribute;
    this.graph.passages.owners.forEach((owner, index) => {
      passageStrengths.setX(index, !strengths || strengths[owner] >= 1 || owner === selected ? PASSAGE_STRENGTH : 0);
    });
    passageStrengths.needsUpdate = true;
    this.requestFrame();
  }

  private readonly requestFrame = (): void => {
    if (!this.frameRequest) {
      this.frameRequest = requestAnimationFrame(this.frame);
    }
  };

  private readonly frame = (now: number): void => {
    this.frameRequest = 0;
    let moving = false;

    if (this.introStartedAt !== null) {
      const progress = Math.min((now - this.introStartedAt) / INTRO_MS, 1);
      this.uniforms.reveal.value = 0.55 + 0.45 * easeOut(progress);
      moving = progress < 1;
      if (!moving) {
        this.introStartedAt = null;
      }
    }

    if (this.flight) {
      const progress = Math.min((now - this.flight.startedAt) / FLIGHT_MS, 1);
      const eased = easeOut(progress);
      this.controls.target.lerpVectors(this.flight.fromTarget, this.flight.toTarget, eased);
      this.camera.position.lerpVectors(this.flight.fromEye, this.flight.toEye, eased);
      if (progress >= 1) {
        this.flight = null;
      }
      moving = true;
    }

    moving = this.controls.update() || moving || this.controls.autoRotate;
    this.uniforms.focus.value = this.camera.position.distanceTo(this.controls.target);
    this.camera.updateMatrixWorld();
    this.sortNodes();
    this.pick();
    this.renderer.render(this.scene, this.camera);
    this.placeLabels();
    if (moving) {
      this.requestFrame();
    }
  };

  /** Order documents far to near so a near one is drawn over a far one. */
  private sortNodes(): void {
    const view = this.camera.matrixWorldInverse.elements;
    const positions = this.nodeGeometry.getAttribute("position") as THREE.BufferAttribute;
    for (let index = 0; index < this.depths.length; index += 1) {
      this.depths[index] =
        view[2] * positions.getX(index) + view[6] * positions.getY(index) + view[10] * positions.getZ(index);
    }
    this.order.sort((a, b) => this.depths[a] - this.depths[b]);
    (this.nodeGeometry.getIndex() as THREE.BufferAttribute).needsUpdate = true;
  }

  private project(x: number, y: number, z: number): { x: number; y: number; depth: number } | null {
    const reveal = this.uniforms.reveal.value;
    this.scratch.set(x * reveal, y * reveal, z * reveal).applyMatrix4(this.camera.matrixWorldInverse);
    const depth = -this.scratch.z;
    if (depth <= this.camera.near) {
      return null;
    }
    this.scratch.applyMatrix4(this.camera.projectionMatrix);
    return {
      x: (this.scratch.x * 0.5 + 0.5) * this.width,
      y: (-this.scratch.y * 0.5 + 0.5) * this.height,
      depth,
    };
  }

  /**
   * Find the document under the pointer, nearest to the camera when several
   * overlap. A faded document still answers, so a filter never traps the
   * view, but a hidden one (strength 0) does not. With passages showing, a
   * passage dot answers for its document.
   */
  private pick(): void {
    let found = -1;
    const pointer = this.pointer;
    if (pointer && !this.pressedAt) {
      let nearest = Infinity;
      const scale = this.uniforms.zoom.value / this.renderer.getPixelRatio();
      const strengths = this.emphasis.strengths;
      this.graph.nodes.forEach((node, index) => {
        if (strengths && strengths[index] <= 0) {
          return;
        }
        const spot = this.project(node.x, node.y, node.z);
        if (!spot) {
          return;
        }
        const reach = Math.max((this.baseSizes[index] * scale) / spot.depth / 2, 6) + 3;
        const distance = Math.hypot(spot.x - pointer.x, spot.y - pointer.y);
        if (distance <= reach && spot.depth < nearest) {
          nearest = spot.depth;
          found = index;
        }
      });
      if (found < 0 && this.passages.visible) {
        found = this.pickPassageOwner(pointer);
      }
    }
    if (found !== this.hovered) {
      this.hovered = found;
      this.renderer.domElement.style.cursor = found >= 0 ? "pointer" : "grab";
      this.applyEmphasis();
      this.handlers.onHover(found);
    }
  }

  /** The owner of the visible passage dot closest to the pointer, or -1. */
  private pickPassageOwner(pointer: { x: number; y: number }): number {
    const m = this.viewProjection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements;
    const positions = this.passageGeometry.getAttribute("position").array;
    const strengths = this.passageGeometry.getAttribute("strength").array;
    const owners = this.graph.passages.owners;
    const reveal = this.uniforms.reveal.value;
    let owner = -1;
    let closest = PASSAGE_REACH_PX;
    for (let index = 0; index < owners.length; index += 1) {
      if (strengths[index] <= 0) {
        continue;
      }
      const x = positions[index * 3] * reveal;
      const y = positions[index * 3 + 1] * reveal;
      const z = positions[index * 3 + 2] * reveal;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w <= this.camera.near) {
        continue;
      }
      const screenX = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * this.width;
      const screenY = (-(m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5 + 0.5) * this.height;
      const distance = Math.hypot(screenX - pointer.x, screenY - pointer.y);
      if (distance < closest) {
        closest = distance;
        owner = owners[index];
      }
    }
    return owner;
  }

  /**
   * Move each label to its point. Labels arrive in priority order, and one
   * that would land on an earlier label is hidden rather than stacked.
   * Document names are nudged sideways to stay inside the panel.
   */
  private placeLabels(): void {
    const focus = this.uniforms.focus.value;
    const pixels = this.uniforms.zoom.value / this.renderer.getPixelRatio();
    const taken: Array<{ left: number; right: number; top: number; bottom: number }> = [];
    for (const label of this.labels) {
      const element = this.labelElements.get(label.key);
      const size = this.labelSizes.get(label.key);
      if (!element || !size) {
        continue;
      }
      const spot = this.project(label.x, label.y, label.z);
      if (!spot) {
        element.style.opacity = "0";
        continue;
      }
      let centreX = spot.x;
      let centreY = spot.y;
      if (label.node !== undefined) {
        const radius = (this.baseSizes[label.node] * FOCUS_SCALE * pixels) / spot.depth / 2;
        centreY -= radius + size.height / 2 + 4;
        const half = size.width / 2 + LABEL_GAP_PX;
        centreX = Math.min(Math.max(centreX, half), Math.max(this.width - half, half));
      }
      const box = {
        left: centreX - size.width / 2 - LABEL_GAP_PX,
        right: centreX + size.width / 2 + LABEL_GAP_PX,
        top: centreY - size.height / 2 - LABEL_GAP_PX,
        bottom: centreY + size.height / 2 + LABEL_GAP_PX,
      };
      const crowded = taken.some(
        (other) => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top,
      );
      if (crowded) {
        element.style.opacity = "0";
        continue;
      }
      taken.push(box);
      element.style.transform = `translate(${centreX.toFixed(1)}px, ${centreY.toFixed(1)}px) translate(-50%, -50%)`;
      const fade = label.kind === "node" ? 1 : Math.min(Math.max(1.2 - 0.45 * (spot.depth - focus + 1), 0.35), 1);
      element.style.opacity = fade.toFixed(2);
    }
  }

  private readonly handleResize = (): void => {
    this.width = Math.max(this.container.clientWidth, 1);
    this.height = Math.max(this.container.clientHeight, 1);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    const viewport = Math.min(Math.max(this.height / 720, 0.75), 1.5);
    this.uniforms.zoom.value = this.renderer.getPixelRatio() * viewport * REFERENCE_DISTANCE;
    this.requestFrame();
  };

  private trackPointer(event: PointerEvent): void {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    this.pointer = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  private readonly handlePointerMove = (event: PointerEvent): void => {
    this.trackPointer(event);
    this.requestFrame();
  };

  private readonly handlePointerLeave = (): void => {
    this.pointer = null;
    this.requestFrame();
  };

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.pressedAt = { x: event.clientX, y: event.clientY };
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const pressed = this.pressedAt;
    this.pressedAt = null;
    if (pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) <= CLICK_SLOP_PX) {
      // Picked here, not read from the last drawn frame, so a click that
      // lands before the next frame still selects what is under it.
      this.trackPointer(event);
      this.pick();
      this.handlers.onSelect(this.hovered);
    }
    this.requestFrame();
  };

  private readonly handleGrab = (): void => {
    this.flight = null;
    this.handlers.onGrab();
  };
}
