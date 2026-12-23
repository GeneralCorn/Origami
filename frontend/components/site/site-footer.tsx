import Link from "next/link";
import { FoldMark } from "@/components/site/logo";
import { docsUrl, licenseUrl, repoUrl, sectionLinks, statusUrl } from "@/lib/site";

const linkClass = "text-muted transition-colors hover:text-accent";

const projectLinks = [
  { href: repoUrl, label: "GitHub" },
  { href: statusUrl, label: "Project status" },
  { href: docsUrl, label: "Docs" },
  { href: licenseUrl, label: "MIT license" },
];

const siteLinks = [...sectionLinks, { href: "/faq", label: "FAQ" }];

export function SiteFooter() {
  return (
    <footer className="px-3 pb-3 sm:px-6 sm:pb-6">
      <div className="mx-auto max-w-[1260px] rounded-[2rem] bg-paper-deep px-6 py-12 sm:rounded-[2.75rem] sm:px-12 sm:py-14">
        <div className="flex flex-col justify-between gap-10 md:flex-row">
          <div className="max-w-sm">
            <div className="flex items-center gap-2">
              <FoldMark className="h-6 w-6 text-ink" />
              <span className="font-display text-xl leading-none font-semibold tracking-tight">
                Origami
              </span>
            </div>
            <p className="mt-4 text-[0.95rem] leading-relaxed text-muted">
              A local-first research workspace for macOS. Open source, MIT licensed and in active
              development.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-10 text-[0.95rem] sm:gap-20">
            <nav aria-label="Project" className="flex flex-col gap-3">
              <p className="font-semibold">Project</p>
              {projectLinks.map((link) => (
                <a key={link.href} href={link.href} className={linkClass}>
                  {link.label}
                </a>
              ))}
            </nav>
            <nav aria-label="Site" className="flex flex-col gap-3">
              <p className="font-semibold">This site</p>
              {siteLinks.map((link) => (
                <Link key={link.href} href={link.href} className={linkClass}>
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>
        </div>
        <p className="mt-12 text-sm text-subtle">
          This site has no account, no tracking and no forms. MIT licensed, 2026.
        </p>
      </div>
    </footer>
  );
}
