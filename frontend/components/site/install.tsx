import { readmeSetupUrl } from "@/lib/site";

const commandGroups = [
  {
    comment: "get the code",
    lines: ["git clone https://github.com/GeneralCorn/Origami.git", "cd Origami"],
  },
  {
    comment: "backend dependencies",
    lines: ["cd backend", "uv sync", "cp .env.example .env.local"],
  },
  {
    comment: "set ANTHROPIC_API_KEY in .env.local, then run the app",
    lines: ["cd ../desktop", "npm install", "npm run dev"],
  },
  {
    comment: "optional, for screenshot captions",
    lines: ["ollama pull qwen2.5vl:7b"],
  },
];

export function Install() {
  return (
    <section id="install" className="mx-auto max-w-[1200px] px-5 py-24 sm:px-8 lg:py-32">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-16">
        <div>
          <h2 className="display text-4xl sm:text-5xl">Install from source.</h2>
          <p className="mt-5 text-lg leading-relaxed text-muted">
            Origami is a desktop app that starts its own backend, so there is no second terminal to
            keep alive. There is no signed download yet, so it runs from a clone.
          </p>
          <p className="mt-7 rounded-[1.4rem] bg-accent-wash px-5 py-4 leading-relaxed">
            <span className="font-semibold">Requirements:</span> an Apple silicon Mac, Node 22.12 or
            newer, and uv.
          </p>
          <p className="mt-5 leading-relaxed text-muted">
            You also need an Anthropic API key, which ingestion and chat both use. Ollama is
            optional and only writes screenshot captions.
          </p>
          <a href={readmeSetupUrl} className="text-link mt-6 inline-block">
            Read the full setup guide in the README
          </a>
        </div>
        <div className="rounded-[2rem] bg-panel p-6 font-mono text-[0.82rem] leading-[1.85] text-panel-text sm:p-8 sm:text-[0.9rem]">
          <pre className="overflow-x-auto" tabIndex={0} aria-label="Install commands">
            <code>
              {commandGroups.map((group, index) => (
                <span key={group.comment}>
                  {index === 0 ? "" : "\n"}
                  <span className="text-panel-muted">{`# ${group.comment}\n`}</span>
                  {`${group.lines.join("\n")}\n`}
                </span>
              ))}
            </code>
          </pre>
        </div>
      </div>
    </section>
  );
}
