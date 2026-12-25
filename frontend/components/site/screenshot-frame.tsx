import Image from "next/image";
import screenshotDark from "@/assets/screenshot-dark.png";
import screenshotLight from "@/assets/screenshot-light.png";

const SCREENSHOT_ALT =
  "The Origami workspace: a note in the live-preview editor with the research agent beside it";
const imageClass = "h-auto w-full rounded-[1.25rem] border border-line sm:rounded-[1.6rem]";

export function ScreenshotFrame() {
  return (
    <section className="mx-auto max-w-[1200px] px-5 sm:px-8">
      <figure>
        <div className="rounded-[1.75rem] border border-line bg-surface p-2 shadow-frame sm:rounded-[2.25rem] sm:p-3">
          <Image src={screenshotLight} alt={SCREENSHOT_ALT} className={`${imageClass} dark:hidden`} />
          <Image
            src={screenshotDark}
            alt={SCREENSHOT_ALT}
            className={`${imageClass} hidden dark:block`}
          />
        </div>
        <figcaption className="mt-5 px-2 text-[0.95rem] text-subtle">
          The workspace: a note that renders as you type, with the research agent beside it.
        </figcaption>
      </figure>
    </section>
  );
}
