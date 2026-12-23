import Link from "next/link";
import { FoldMark } from "@/components/site/logo";
import { GitHubIcon } from "@/components/site/icons";
import { ThemeToggle } from "@/components/site/theme-toggle";
import { fetchStarCount, repoUrl, sectionLinks } from "@/lib/site";

const navLinkClass =
  "rounded-full px-3 py-2 text-[0.95rem] font-medium text-muted transition-colors hover:bg-accent-wash hover:text-accent";

export async function SiteHeader() {
  const stars = await fetchStarCount();
  const starLabel = stars === null ? null : stars.toLocaleString("en-US");

  return (
    <header className="fixed inset-x-0 top-3 z-40 px-3 sm:top-4 sm:px-6">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between rounded-full border border-line bg-surface/80 pr-2 pl-4 shadow-lift backdrop-blur-xl sm:h-16 sm:pr-3 sm:pl-6">
        <Link href="/" className="flex items-center gap-2 rounded-full pr-2">
          <FoldMark className="h-6 w-6 text-ink" />
          <span className="font-display text-[1.3rem] leading-none font-semibold tracking-tight">
            Origami
          </span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-0.5 sm:gap-1">
          {sectionLinks.map((link) => (
            <Link key={link.href} href={link.href} className={`${navLinkClass} hidden lg:block`}>
              {link.label}
            </Link>
          ))}
          <Link href="/faq" className={navLinkClass}>
            FAQ
          </Link>
          <ThemeToggle />
          <a
            href={repoUrl}
            aria-label={starLabel === null ? "Origami on GitHub" : `Origami on GitHub, ${starLabel} stars`}
            className="ml-1 flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-[0.95rem] font-semibold text-paper transition-colors hover:bg-accent hover:text-on-accent"
          >
            <GitHubIcon className="h-4 w-4" />
            <span className="hidden sm:inline">GitHub</span>
            {starLabel === null ? null : <span className="tabular-nums opacity-80">{starLabel}</span>}
          </a>
        </nav>
      </div>
    </header>
  );
}
