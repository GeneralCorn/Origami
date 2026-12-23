import {
  CanvasTexture,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from "three";
import { FOLD_STEPS } from "./layout";
import { createCraneModel } from "./model";
import { applyThemeColours, createPaperMaterials, disposeGeometries, disposePaperMaterials } from "./paper";

export type CraneStatus = { step: number; isFolding: boolean };

export type CraneScene = {
  flap: () => void;
  unfold: () => void;
  fold: () => void;
  back: () => void;
  dispose: () => void;
};

type Tween = { from: number; to: number; elapsed: number; seconds: number };
type Drag = { pointerId: number; x: number; y: number; travel: number };

const FIT_RADIUS = 1.8;
const STEP_SECONDS = 1.15;
const UNFOLD_STEP_SECONDS = 0.32;
const FLAP_SECONDS = 1.7;
const FLAP_BEATS = 3;
const FLAP_REACH = 0.72;
const REDUCED_FLAP_HOLD = 450;
const TAP_SLOP = 6;
const PITCH_LIMIT = 0.9;

const easeInOut = (value: number) => (value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2);

function createShadow() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, "rgba(0, 0, 0, 0.3)");
    gradient.addColorStop(0.55, "rgba(0, 0, 0, 0.12)");
    gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
  }
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  const material = new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.rotation.x = -Math.PI / 2;
  const dispose = () => {
    texture.dispose();
    material.dispose();
    mesh.geometry.dispose();
  };
  return { mesh, dispose };
}

export function createCraneScene(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  onStatus: (status: CraneStatus) => void,
): CraneScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 50);
  const pivot = new Group();
  const materials = createPaperMaterials();
  const model = createCraneModel(materials);
  const shadow = createShadow();
  const keyLight = new DirectionalLight(0xffffff, 1.4);
  keyLight.position.set(2.5, 4, 3.5);
  pivot.add(model.root, shadow.mesh);
  scene.add(pivot, new HemisphereLight(0xffffff, 0xc4c4d4, 2.5), keyLight);

  const motionQuery = matchMedia("(prefers-reduced-motion: reduce)");

  let progress = FOLD_STEPS;
  let tween: Tween | null = null;
  let isFolding = false;
  let flapClock = -1;
  let isFlapHeld = false;
  let holdTimer = 0;
  let idleClock = 0;
  let yaw = 0;
  let pitch = 0;
  let drag: Drag | null = null;
  let frameId = 0;
  let lastTime = 0;
  let isOnScreen = true;

  const isResting = () => progress === FOLD_STEPS && !tween;
  const isIdling = () => isResting() && !motionQuery.matches;

  /* Wing offset and body lift for the current instant. A flap is a few beats
     under a sine envelope, with the body rising as the wings push down. */
  const wingMotion = () => {
    if (!isResting()) return { flap: 0, lift: 0 };
    if (isFlapHeld) return { flap: -FLAP_REACH, lift: 0 };
    if (flapClock >= 0) {
      const phase = flapClock / FLAP_SECONDS;
      const beat = Math.sin(phase * FLAP_BEATS * 2 * Math.PI) * Math.sin(phase * Math.PI);
      return { flap: -beat * FLAP_REACH * (beat < 0 ? 0.7 : 1), lift: -beat * 0.07 };
    }
    return { flap: Math.sin(idleClock * 1.3 + 1) * 0.05, lift: Math.sin(idleClock * 1.3) * 0.035 };
  };

  const render = () => {
    const { flap, lift } = wingMotion();
    const view = model.setProgress(progress, flap, lift);
    const spread = 1 - lift * 1.5;
    pivot.rotation.set(view.pitch + pitch, view.yaw + yaw, 0);
    shadow.mesh.position.y = view.ground;
    shadow.mesh.scale.set(view.shadowWidth * spread, view.shadowDepth * spread, 1);
    renderer.render(scene, camera);
  };

  const targetStep = () => (tween ? tween.to : progress);

  const emitStatus = () => onStatus({ step: targetStep(), isFolding });

  const settle = () => {
    tween = null;
    if (progress === FOLD_STEPS && isFolding) {
      isFolding = false;
      flap();
    }
    emitStatus();
  };

  const frame = (time: number) => {
    frameId = 0;
    const delta = lastTime ? Math.min(0.05, (time - lastTime) / 1000) : 0;
    lastTime = time;
    if (tween) {
      tween.elapsed += delta;
      const fraction = Math.min(1, tween.elapsed / tween.seconds);
      progress = tween.from + (tween.to - tween.from) * easeInOut(fraction);
      if (fraction === 1) settle();
    }
    if (flapClock >= 0) {
      flapClock += delta;
      if (flapClock >= FLAP_SECONDS) flapClock = -1;
    }
    if (isIdling()) idleClock += delta;
    render();
    if (tween || flapClock >= 0 || isIdling()) schedule();
    else lastTime = 0;
  };

  function schedule() {
    if (!frameId && isOnScreen && !document.hidden) frameId = requestAnimationFrame(frame);
  }

  function flap() {
    if (!isResting()) return;
    if (motionQuery.matches) {
      isFlapHeld = true;
      window.clearTimeout(holdTimer);
      holdTimer = window.setTimeout(() => {
        isFlapHeld = false;
        schedule();
      }, REDUCED_FLAP_HOLD);
    } else {
      flapClock = 0;
    }
    schedule();
  }

  /* A second press in the same direction finishes the fold in progress first,
     so quick presses never skip a shape. A press the other way turns round
     from wherever the paper is. */
  const moveTo = (target: number, stepSeconds: number) => {
    if (tween && Math.sign(target - tween.to) === Math.sign(tween.to - tween.from)) progress = tween.to;
    flapClock = -1;
    if (motionQuery.matches || target === progress) {
      progress = target;
      settle();
    } else {
      tween = { from: progress, to: target, elapsed: 0, seconds: stepSeconds * Math.abs(target - progress) };
      emitStatus();
    }
    schedule();
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, travel: 0 };
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = "grabbing";
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const deltaX = event.clientX - drag.x;
    const deltaY = event.clientY - drag.y;
    drag = { ...drag, x: event.clientX, y: event.clientY, travel: drag.travel + Math.abs(deltaX) + Math.abs(deltaY) };
    yaw += deltaX * 0.01;
    pitch = Math.min(PITCH_LIMIT, Math.max(-PITCH_LIMIT, pitch + deltaY * 0.008));
    schedule();
  };

  const onPointerEnd = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const isTap = event.type === "pointerup" && drag.travel < TAP_SLOP;
    drag = null;
    canvas.style.cursor = "grab";
    if (isTap) flap();
  };

  const resize = () => {
    const { width, height } = host.getBoundingClientRect();
    if (!width || !height) return;
    const halfVertical = (camera.fov * Math.PI) / 360;
    const halfHorizontal = Math.atan(Math.tan(halfVertical) * (width / height));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.position.z = FIT_RADIUS / Math.sin(Math.min(halfVertical, halfHorizontal));
    camera.updateProjectionMatrix();
    render();
  };

  const refreshTheme = () => {
    applyThemeColours(host, materials);
    schedule();
  };

  const resizeObserver = new ResizeObserver(resize);
  const themeObserver = new MutationObserver(refreshTheme);
  const screenObserver = new IntersectionObserver(([entry]) => {
    isOnScreen = entry.isIntersecting;
    schedule();
  });

  canvas.style.cursor = "grab";
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerEnd);
  canvas.addEventListener("pointercancel", onPointerEnd);
  document.addEventListener("visibilitychange", schedule);
  motionQuery.addEventListener("change", schedule);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  resizeObserver.observe(host);
  screenObserver.observe(host);
  applyThemeColours(host, materials);
  resize();
  schedule();

  return {
    flap,
    unfold: () => {
      isFolding = true;
      moveTo(0, UNFOLD_STEP_SECONDS);
    },
    fold: () => moveTo(Math.min(FOLD_STEPS, targetStep() + 1), STEP_SECONDS),
    back: () => moveTo(Math.max(0, targetStep() - 1), STEP_SECONDS),
    dispose: () => {
      cancelAnimationFrame(frameId);
      window.clearTimeout(holdTimer);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      screenObserver.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerEnd);
      canvas.removeEventListener("pointercancel", onPointerEnd);
      document.removeEventListener("visibilitychange", schedule);
      motionQuery.removeEventListener("change", schedule);
      disposeGeometries(model.root);
      disposePaperMaterials(materials);
      shadow.dispose();
      renderer.dispose();
    },
  };
}
