import type { ReactNode } from "react";
import { docsUrl, repoUrl, statusUrl } from "@/lib/site";

function AnswerLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="text-link">
      {children}
    </a>
  );
}

export const faqItems: { question: string; answer: ReactNode }[] = [
  {
    question: "What is Origami?",
    answer: (
      <p>
        A local-first research workspace for macOS. You add PDFs, Markdown notes and screenshots,
        Origami indexes them on your Mac, and a research agent answers questions from that library.
        It is a working tool in active development, not a finished product. The code is{" "}
        <AnswerLink href={repoUrl}>open source</AnswerLink> under the MIT license.
      </p>
    ),
  },
  {
    question: "What can I add today?",
    answer: (
      <p>
        PDFs, where each passage gets a short note placing it in the whole document before it is
        embedded. Markdown notes, written and edited beside the chat. Screenshots, read on the
        device and filed into collections you define. Text snippets you capture. Sources that need a
        macOS permission, such as Calendar and Photos, wait for a signed build.
      </p>
    ),
  },
  {
    question: "Does my data leave my Mac?",
    answer: (
      <p>
        Some of it does, at two moments. Ingesting a PDF sends each passage with its document to
        the Anthropic API, and each chat turn sends your question, the passages the agent retrieved
        and the note you have open. Both use an API key you supply. Storage, embeddings, search and
        screenshot reading all run on your Mac. There is no account and no telemetry. The first run
        downloads the embedding model from Hugging Face.
      </p>
    ),
  },
  {
    question: "Which models does it use?",
    answer: (
      <p>
        Claude Haiku and Sonnet through the Anthropic API for the agent and for the notes written
        during ingestion. The macOS Vision framework reads screenshot text on the device, and
        qwen2.5vl through Ollama can add captions. bge-small-en-v1.5 computes the embeddings
        locally. Local text generation is an open decision and is not available today.
      </p>
    ),
  },
  {
    question: "Is there an app I can download?",
    answer: (
      <p>
        Not yet. The desktop app exists and packages into a DMG with its Python runtime inside, but
        the build is unsigned because the project has no Apple Developer ID. macOS discards the
        permissions of an unsigned app on every rebuild, so for now you run Origami from a clone.{" "}
        <AnswerLink href={statusUrl}>The status page</AnswerLink> lists what is blocked and on what.
      </p>
    ),
  },
  {
    question: "Are there Windows or Linux builds?",
    answer: (
      <p>
        No. The shell is Electron, so both are reachable in principle, but neither has been built
        or tested and packaging produces an Apple silicon macOS app only. A hosted cloud version is
        not planned.
      </p>
    ),
  },
  {
    question: "What is new, and what is next?",
    answer: (
      <p>
        Three pieces of work landed in December 2026: a screenshot pipeline that reads
        screenshots with on-device OCR and files them into collections and notes, a 3D map of the
        library with one node per item, and an optional keyword lane and local reranker for
        search, which raised top-five accuracy from 42 to 55 percent on a benchmark of 180
        questions over 46 papers. Next is a signed build, because Calendar, Reminders, Photos and
        iMessage each wait on a macOS permission that needs one.
      </p>
    ),
  },
  {
    question: "How will connectors stay safe?",
    answer: (
      <p>
        Giving an agent private data, content other people wrote and a way to reach the network is
        a known risk, sometimes called the lethal trifecta. Origami already records provenance on
        everything it stores, and content you did not type yourself is marked untrusted. The
        planned rule is that an agent turn that reads untrusted content loses the ability to
        communicate outward. That rule is not built yet, and it lands before any connector that
        reads other people&rsquo;s messages.
      </p>
    ),
  },
  {
    question: "Why is there no waitlist or newsletter?",
    answer: (
      <p>
        This site has no backend, no forms and nothing to submit, on purpose. A tool whose library
        lives on your Mac should not start by asking for your email. Star or watch{" "}
        <AnswerLink href={repoUrl}>the repository</AnswerLink> to follow along.
      </p>
    ),
  },
  {
    question: "How can I contribute?",
    answer: (
      <p>
        Read <AnswerLink href={docsUrl}>the documents in docs/</AnswerLink> first, because they are the source of
        truth for direction. Research claims there are tagged by how well they are verified, and
        the phase ordering is intentional. Issues and pull requests are welcome on GitHub.
      </p>
    ),
  },
];
