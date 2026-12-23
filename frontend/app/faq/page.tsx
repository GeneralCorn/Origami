import type { Metadata } from "next";
import { faqItems } from "@/lib/faq";
import { repoUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "FAQ",
  description:
    "Plain answers about Origami: what you can add, what stays on your Mac, which models it uses, and whether there is a download.",
};

export default function FaqPage() {
  return (
    <main className="mx-auto max-w-[800px] px-5 pt-32 pb-24 sm:px-8 lg:pt-40 lg:pb-32">
      <h1 className="display text-4xl sm:text-6xl">Questions, answered plainly.</h1>
      <p className="mt-6 max-w-[36rem] text-lg leading-relaxed text-muted">
        The short version of what the home page says. When this page and the repository disagree,
        the repository is right.
      </p>
      <div className="mt-12 flex flex-col gap-3">
        {faqItems.map((item) => (
          <details
            key={item.question}
            className="group rounded-[1.6rem] border border-line bg-surface open:shadow-lift"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-[1.6rem] px-6 py-5 sm:px-7">
              <span className="font-display text-xl leading-snug font-semibold tracking-tight">
                {item.question}
              </span>
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-wash text-accent"
              >
                <svg
                  viewBox="0 0 16 16"
                  fill="none"
                  className="h-4 w-4 transition-transform duration-200 group-open:rotate-45"
                >
                  <path
                    d="M8 2.5v11M2.5 8h11"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </summary>
            <div className="px-6 pb-6 leading-relaxed text-muted sm:px-7 sm:pr-16">
              {item.answer}
            </div>
          </details>
        ))}
      </div>
      <p className="mt-12 text-muted">
        Something unanswered?{" "}
        <a href={`${repoUrl}/issues`} className="text-link">
          Open an issue on GitHub
        </a>
      </p>
    </main>
  );
}
