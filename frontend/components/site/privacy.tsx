const staysLocal = [
  {
    title: "Your files, notes and screenshots",
    body: "Stored in one data folder on your disk. Nothing is uploaded to an Origami server, because there is none.",
  },
  {
    title: "The index and search",
    body: "bge-small-en-v1.5 writes the embeddings on your Mac and Chroma keeps them on disk. Searching needs no network.",
  },
  {
    title: "Reading screenshots",
    body: "The macOS Vision framework reads the text of each screenshot on the device. A vision model served by Ollama can add a caption, also on your Mac.",
  },
  {
    title: "No account and no telemetry",
    body: "No sign-in, no analytics and no crash reporting. The code is open, so you can check.",
  },
];

const leavesTheMac = [
  {
    title: "Ingesting a PDF",
    body: "Each passage is sent with its document to the Anthropic API, which writes the short note that places the passage in context.",
  },
  {
    title: "Each chat turn",
    body: "Your question, the passages the agent retrieved and the note you have open are sent to the Anthropic API.",
  },
  {
    title: "The first run",
    body: "The embedding model is downloaded once from Hugging Face. After that it runs offline.",
  },
];

export function Privacy() {
  return (
    <section id="privacy" className="mx-auto max-w-[1260px] px-3 pt-24 sm:px-6 lg:pt-32">
      <div className="rounded-[2rem] bg-panel px-6 py-12 text-panel-text sm:rounded-[2.75rem] sm:px-12 sm:py-16 lg:px-16 lg:py-20">
        <div className="max-w-[42rem]">
          <h2 className="display text-4xl sm:text-5xl">What stays on your Mac, and what leaves.</h2>
          <p className="mt-5 text-lg leading-relaxed text-panel-muted">
            Local-first describes where your library lives. It does not describe where every model
            runs, so here is the full list.
          </p>
        </div>
        <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-12">
          <div>
            <h3 className="font-display text-2xl font-semibold tracking-tight">
              Stays on your Mac
            </h3>
            <ul className="mt-6 grid gap-x-8 gap-y-7 sm:grid-cols-2">
              {staysLocal.map((item) => (
                <li key={item.title}>
                  <p className="font-semibold">{item.title}</p>
                  <p className="mt-1.5 text-[0.95rem] leading-relaxed text-panel-muted">
                    {item.body}
                  </p>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-[1.75rem] bg-panel-raised p-6 sm:p-8">
            <h3 className="font-display text-2xl font-semibold tracking-tight text-panel-accent">
              Leaves your Mac
            </h3>
            <ul className="mt-6 flex flex-col gap-6">
              {leavesTheMac.map((item) => (
                <li key={item.title}>
                  <p className="font-semibold">{item.title}</p>
                  <p className="mt-1.5 text-[0.95rem] leading-relaxed text-panel-muted">
                    {item.body}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="mt-12 max-w-[46rem] text-[0.95rem] leading-relaxed text-panel-muted">
          The Anthropic calls use an API key you supply, and Origami cannot ingest a PDF or answer
          without one. Origami is in active development, so read the code before you trust it with
          anything sensitive.
        </p>
      </div>
    </section>
  );
}
