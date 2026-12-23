import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Calendar,
  Database,
  Images,
  LibraryBig,
  Moon,
  Palette,
  PanelLeft,
  PenLine,
  Sun,
  Waypoints,
  type LucideIcon,
} from "lucide-react";

import { useNavigate, usePath } from "@/lib/router";
import { useTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const SIDEBAR_STORAGE_KEY = "origami-sidebar";
export const LAST_CHAT_STORAGE_KEY = "origami-last-chat";

const NAV_ITEMS: { path: string; label: string; icon: LucideIcon }[] = [
  { path: "/", label: "Workspace", icon: PenLine },
  { path: "/library", label: "Library", icon: LibraryBig },
  { path: "/capture", label: "Screenshots", icon: Images },
  { path: "/graph", label: "Knowledge graph", icon: Waypoints },
  { path: "/digest", label: "Weekly digest", icon: Calendar },
  { path: "/database", label: "Knowledge base", icon: Database },
];

const THEME_OPTIONS: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "palenight", label: "Palenight", icon: Palette },
];

interface ShellState {
  isSidebarOpen: boolean;
  toggleSidebar: () => void;
  hasToggledRef: RefObject<boolean>;
}

const ShellContext = createContext<ShellState>({
  isSidebarOpen: true,
  toggleSidebar: () => {},
  hasToggledRef: { current: false },
});

function isWorkspacePath(path: string): boolean {
  return path === "/" || path.startsWith("/c/");
}

function SidebarToggle() {
  const { isSidebarOpen, toggleSidebar, hasToggledRef } = useContext(ShellContext);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // A toggle swaps this button for its twin in the other strip, so the twin
  // takes over the keyboard focus the pressed one held.
  useEffect(() => {
    if (hasToggledRef.current) {
      buttonRef.current?.focus();
    }
  }, [hasToggledRef]);

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={toggleSidebar}
      aria-label={isSidebarOpen ? "Hide the sidebar" : "Show the sidebar"}
      aria-expanded={isSidebarOpen}
      className="titlebar-interactive flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground active:scale-95"
    >
      <PanelLeft className="h-4 w-4" />
    </button>
  );
}

function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  return (
    <div role="group" aria-label="Theme" className="flex gap-0.5 rounded-xl bg-sidebar-accent/70 p-0.5">
      {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          aria-label={label}
          title={label}
          onClick={() => setTheme(value)}
          className={cn(
            "flex h-7 flex-1 items-center justify-center rounded-[10px] transition-colors",
            theme === value
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      ))}
    </div>
  );
}

function Sidebar({ children }: { children?: ReactNode }) {
  const navigate = useNavigate();
  const path = usePath();

  const openItem = (target: string) => {
    if (target !== "/") {
      navigate(target);
      return;
    }
    const lastChat = localStorage.getItem(LAST_CHAT_STORAGE_KEY);
    navigate(lastChat ? `/c/${lastChat}` : "/");
  };

  return (
    <aside className="flex w-(--sidebar-width) shrink-0 flex-col">
      <div className="titlebar mt-(--shell-gap) flex h-12 shrink-0 items-center justify-end pr-2">
        <SidebarToggle />
      </div>
      <nav aria-label="Sections" className="flex flex-col gap-0.5 px-2">
        {NAV_ITEMS.map(({ path: target, label, icon: Icon }) => {
          const isActive = target === "/" ? isWorkspacePath(path) : path === target;
          return (
            <button
              key={target}
              type="button"
              onClick={() => openItem(target)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors",
                isActive
                  ? "bg-background font-medium text-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
              )}
            >
              <Icon className={cn("h-4 w-4 shrink-0", isActive && "text-brand")} />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </nav>
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto">{children}</div>
      <div className="shrink-0 p-2">
        <ThemeSwitch />
      </div>
    </aside>
  );
}

interface AppShellProps {
  sidebar?: ReactNode;
  children: ReactNode;
}

/** The window frame every page shares: the sidebar on the desk, and one sheet of content. */
export function AppShell({ sidebar, children }: AppShellProps) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(
    () => localStorage.getItem(SIDEBAR_STORAGE_KEY) !== "closed",
  );

  const hasToggledRef = useRef(false);

  const toggleSidebar = useCallback(() => {
    hasToggledRef.current = true;
    setIsSidebarOpen((previous) => {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, previous ? "closed" : "open");
      return !previous;
    });
  }, []);

  const shell = useMemo(() => ({ isSidebarOpen, toggleSidebar, hasToggledRef }), [isSidebarOpen, toggleSidebar]);

  return (
    <ShellContext.Provider value={shell}>
      <div className="flex h-screen w-screen overflow-hidden bg-sidebar text-foreground">
        {isSidebarOpen ? <Sidebar>{sidebar}</Sidebar> : null}
        <main className={cn("flex min-w-0 flex-1 p-(--shell-gap)", isSidebarOpen && "pl-0")}>
          <div className="sheet flex min-w-0 flex-1 flex-col overflow-hidden">{children}</div>
        </main>
      </div>
    </ShellContext.Provider>
  );
}

interface PageHeaderProps {
  title: ReactNode;
  meta?: ReactNode;
  children?: ReactNode;
}

/** The top strip of the sheet: page title, a quiet count, then the page's own actions. */
export function PageHeader({ title, meta, children }: PageHeaderProps) {
  const { isSidebarOpen } = useContext(ShellContext);
  return (
    <header
      className={cn(
        "titlebar flex h-12 shrink-0 items-center gap-3 border-b border-border/70",
        !isSidebarOpen && "titlebar-clear-controls",
      )}
    >
      {isSidebarOpen ? null : <SidebarToggle />}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {typeof title === "string" ? (
          <h1 className="truncate text-sm font-semibold text-foreground">{title}</h1>
        ) : (
          title
        )}
        {meta ? (
          <div className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-muted-foreground">{meta}</div>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </header>
  );
}

interface HeaderButtonProps {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  isPressed?: boolean;
}

export function HeaderButton({ icon: Icon, label, onClick, isPressed }: HeaderButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isPressed}
      className={cn(
        "titlebar-interactive flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors active:scale-[0.97]",
        isPressed
          ? "bg-accent text-foreground"
          : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>{label}</span>
    </button>
  );
}
