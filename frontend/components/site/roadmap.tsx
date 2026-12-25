const benchmark = [
  { label: "Embedding search alone", value: 42 },
  { label: "With keyword lane and reranker", value: 55 },
  { label: "Reading eight passages and the chunks beside them", value: 71 },
];

const waiting = [
  {
    name: "A signed, notarized app",
    detail:
      "Packaging already produces a DMG with the Python runtime inside. It stays unsigned until the project has an Apple Developer ID.",
  },
  {
    name: "Calendar, Reminders, Photos and iMessage",
    detail:
      "macOS ties a permission grant to a signing identity, so each of these waits for the signed build.",
  },
  {
    name: "Local text generation",
    detail: "Undecided. The model routing seam exists, and the plan is to measure before choosing.",
  },
  {
    name: "MCP, as client and as server",
    detail: "Designed, then parked until the app has real users.",
  },
];

const notPlanned = [
  {
    name: "WhatsApp",
    detail: "There is no sanctioned route to personal message history.",
  },
  {
    name: "Google Photos library sync",
    detail: "Google removed the library-read scopes in March 2025.",
  },
  {
    name: "Discord",
    detail: "A bot only sees servers it is invited to, never your direct messages.",
  },
  {
    name: "Windows, Linux and a hosted version",
    detail: "Only an arm64 macOS app is built. Nothing has been tested elsewhere.",
  },
];

function NewBadge() {
  return (
    <span className="inline-block self-start rounded-full bg-accent-wash px-3 py-1 text-sm font-semibold text-accent">
      New
    </span>
  );
}

function PlainList({ title, items }: { title: string; items: typeof waiting }) {
  return (
    <div>
      <h3 className="font-display text-2xl font-semibold tracking-tight">{title}</h3>
      <dl className="mt-5">
        {items.map((item) => (
          <div key={item.name} className="border-t border-line py-4">
            <dt className="font-semibold">{item.name}</dt>
            <dd className="mt-1 text-[0.95rem] leading-relaxed text-muted">{item.detail}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const featureCardClass = "rounded-[2rem] border border-line bg-surface p-6 sm:p-8";
const featureTitleClass = "mt-4 font-display text-2xl leading-tight font-semibold tracking-tight";

export function Roadmap() {
  return (
    <section id="next" className="mx-auto max-w-[1200px] px-5 pt-24 sm:px-8 lg:pt-32">
      <div className="max-w-[40rem]">
        <h2 className="display text-4xl sm:text-5xl">What is new, and what is next.</h2>
        <p className="mt-5 text-lg leading-relaxed text-muted">
          Three pieces of work landed in December 2026 and are in the app you can build today.
          What still waits is listed below, with what it waits on.
        </p>
      </div>
      <div className="mt-12 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <article className={`${featureCardClass} flex flex-col`}>
          <NewBadge />
          <h3 className={featureTitleClass}>Better search, still on your Mac</h3>
          <p className="mt-3 max-w-[32rem] leading-relaxed text-muted">
            A keyword lane and a local reranker now run on every search, and the agent reads the
            chunk on either side of each passage. On a benchmark of 180 questions over 46 papers,
            the passage that answers the question reaches the agent 71 percent of the time, up
            from 42.
          </p>
          <dl className="mt-auto flex flex-col gap-4 pt-8">
            {benchmark.map((row) => (
              <div key={row.label}>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-[0.95rem] text-muted">{row.label}</dt>
                  <dd className="font-display text-xl font-semibold whitespace-nowrap tabular-nums">
                    {row.value} percent
                  </dd>
                </div>
                <div aria-hidden="true" className="mt-2 h-3 rounded-full bg-paper-deep">
                  <div
                    className={`h-full rounded-full ${row.value > 50 ? "bg-accent" : "bg-line-strong"}`}
                    style={{ width: `${row.value}%` }}
                  />
                </div>
              </div>
            ))}
          </dl>
        </article>
        <div className="grid gap-5">
          <article className={featureCardClass}>
            <NewBadge />
            <h3 className={featureTitleClass}>A screenshot pipeline</h3>
            <p className="mt-3 leading-relaxed text-muted">
              Reads screenshots with on-device OCR and files them into collections and notes. It
              runs fully on your Mac.
            </p>
          </article>
          <article className={featureCardClass}>
            <NewBadge />
            <h3 className={featureTitleClass}>A 3D map of the library</h3>
            <p className="mt-3 leading-relaxed text-muted">
              One node per item, linked to its nearest neighbours and grouped into labelled
              clusters.
            </p>
          </article>
        </div>
      </div>
      <div className="mt-16 grid gap-12 md:grid-cols-2 md:gap-16">
        <PlainList title="Waiting, and on what" items={waiting} />
        <PlainList title="Not being built" items={notPlanned} />
      </div>
    </section>
  );
}
