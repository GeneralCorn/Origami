"use client";

import dynamic from "next/dynamic";

function CranePlaceholder() {
  return (
    <div className="flex h-full w-full items-center justify-center" aria-hidden="true">
      <div className="h-[38%] w-[38%] rotate-45 rounded-[14%] border border-line-strong bg-surface/60" />
    </div>
  );
}

const OrigamiCrane = dynamic(
  () => import("@/components/site/origami-crane").then((module) => module.OrigamiCrane),
  { ssr: false, loading: CranePlaceholder },
);

export function CraneSlot() {
  return (
    <div className="crane-stage relative mx-auto aspect-square w-full max-w-[560px]">
      <OrigamiCrane className="absolute inset-0 h-full w-full" />
    </div>
  );
}
