import { CraneSlot } from "@/components/site/crane-slot";
import { GitHubIcon } from "@/components/site/icons";
import { repoUrl } from "@/lib/site";

const stagger = (index: number) => ({ animationDelay: `${0.05 + index * 0.09}s` });

export function Hero() {
  return (
    <section className="overflow-hidden">
      <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-5 pt-32 pb-14 sm:px-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-10 lg:pt-40 lg:pb-20">
        <div>
          <h1
            style={stagger(0)}
            className="rise display text-[2.6rem] sm:text-6xl lg:text-[3.25rem] xl:text-[3.75rem]"
          >
            Papers, screenshots and notes in one library on your Mac.
          </h1>
          <p style={stagger(1)} className="rise mt-7 max-w-[34rem] text-xl leading-relaxed text-muted">
            Origami is a local-first research workspace for macOS. It indexes what you add on the
            Mac itself, and a research agent answers your questions from what it finds there.
          </p>
          <div style={stagger(2)} className="rise mt-9 flex flex-wrap items-center gap-3">
            <a href="#install" className="button button-primary">
              Install from source
            </a>
            <a href={repoUrl} className="button button-quiet">
              <GitHubIcon className="h-4 w-4" />
              Read the code on GitHub
            </a>
          </div>
          <p style={stagger(3)} className="rise mt-8 max-w-[34rem] text-[0.95rem] leading-relaxed text-subtle">
            Storage and search run on your Mac. Ingesting a PDF and each chat turn send passages to
            the Anthropic API with your own key.{" "}
            <a href="#privacy" className="text-link">
              See exactly what leaves
            </a>
          </p>
        </div>
        <div style={stagger(2)} className="rise">
          <CraneSlot />
        </div>
      </div>
    </section>
  );
}
