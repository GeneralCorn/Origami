"use client";

import { useEffect, useRef, useState } from "react";
import { createCraneScene } from "./crane/crane-scene";
import type { CraneScene, CraneStatus } from "./crane/crane-scene";
import { FOLD_STEPS } from "./crane/layout";

const SHAPES = [
  "a flat square",
  "a triangle",
  "a smaller triangle",
  "a square base",
  "a bird base",
  "a narrow bird base",
  "a bird base with the neck and tail raised",
  "a crane with its wings still up",
  "a finished crane",
];

const NEXT_FOLDS = [
  "fold corner to corner",
  "fold the triangle in half",
  "squash both flaps into a square",
  "lift the petals",
  "narrow the legs",
  "raise the neck and tail",
  "fold down the head",
  "lower the wings",
];

const BUTTON =
  "min-h-11 rounded-full border px-4 text-sm font-medium text-[var(--crane-ink)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--crane-accent)] aria-disabled:cursor-not-allowed aria-disabled:opacity-40";
const QUIET_BUTTON = `${BUTTON} border-[color-mix(in_srgb,var(--crane-ink)_28%,transparent)] not-aria-disabled:hover:bg-[color-mix(in_srgb,var(--crane-ink)_8%,transparent)]`;
const MAIN_BUTTON = `${BUTTON} border-[var(--crane-accent)] bg-[color-mix(in_srgb,var(--crane-accent)_14%,transparent)] not-aria-disabled:hover:bg-[color-mix(in_srgb,var(--crane-accent)_26%,transparent)]`;

const CONTROL_ROW = "flex flex-wrap items-center justify-center gap-x-3 gap-y-2 pt-3";

function hasWebGl() {
  const context = document.createElement("canvas").getContext("webgl2");
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  return context !== null;
}

export function OrigamiCrane({ className = "" }: { className?: string }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<CraneScene | null>(null);
  const [status, setStatus] = useState<CraneStatus>({ step: FOLD_STEPS, isFolding: false });
  const [isSupported] = useState(hasWebGl);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const scene = createCraneScene(canvas, stage, setStatus);
    sceneRef.current = scene;
    return () => {
      sceneRef.current = null;
      scene.dispose();
    };
  }, []);

  const { step, isFolding } = status;
  const isFirstFold = step === 0;
  const isLastFold = step === FOLD_STEPS;
  const label = isFolding
    ? `Origami paper after ${step} of ${FOLD_STEPS} folds, ${SHAPES[step]}. Drag to turn it.`
    : "A folded origami crane. Drag to turn it, or tap it to flap its wings.";

  if (!isSupported) {
    return (
      <p
        className={`flex h-full w-full items-center justify-center px-6 text-center text-sm text-[var(--crane-ink)] opacity-70 ${className}`}
      >
        The 3D crane needs WebGL, which is not available in this browser.
      </p>
    );
  }

  return (
    <div className={`flex h-full w-full flex-col ${className}`}>
      <div ref={stageRef} className="relative min-h-64 flex-1">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={label}
          className="absolute inset-0 h-full w-full touch-pan-y select-none"
        />
      </div>
      {isFolding ? (
        <div className={CONTROL_ROW}>
          <button
            type="button"
            className={QUIET_BUTTON}
            aria-disabled={isFirstFold}
            onClick={() => !isFirstFold && sceneRef.current?.back()}
          >
            Back
          </button>
          <button
            type="button"
            className={MAIN_BUTTON}
            aria-disabled={isLastFold}
            onClick={() => !isLastFold && sceneRef.current?.fold()}
          >
            Fold
          </button>
          <p className="basis-full text-center text-sm text-[var(--crane-ink)]" aria-live="polite">
            <span className="font-medium tabular-nums">
              Step {step} of {FOLD_STEPS}
            </span>
            <span className="opacity-70"> · {isLastFold ? "Finishing the crane" : `Next: ${NEXT_FOLDS[step]}`}</span>
          </p>
        </div>
      ) : (
        <div className={CONTROL_ROW}>
          <button type="button" className={MAIN_BUTTON} onClick={() => sceneRef.current?.flap()}>
            Flap wings
          </button>
          <button type="button" className={QUIET_BUTTON} onClick={() => sceneRef.current?.unfold()}>
            Fold it yourself
          </button>
        </div>
      )}
    </div>
  );
}
