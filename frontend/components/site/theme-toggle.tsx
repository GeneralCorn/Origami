"use client";

import { useSyncExternalStore } from "react";
import { MoonIcon, SunIcon } from "@/components/site/icons";

const STORAGE_KEY = "origami-theme";
const SYSTEM_DARK_QUERY = "(prefers-color-scheme: dark)";

type Theme = "light" | "dark";

function applyTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
}

function readStoredTheme() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

// The theme lives on <html data-theme>, written first by the inline script in
// the layout. Until the visitor picks one, it keeps following the system.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  const media = window.matchMedia(SYSTEM_DARK_QUERY);
  const followSystem = (event: MediaQueryListEvent) => {
    if (readStoredTheme() === null) {
      applyTheme(event.matches ? "dark" : "light");
    }
  };
  media.addEventListener("change", followSystem);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", followSystem);
  };
}

function getSnapshot(): Theme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

function getServerSnapshot(): Theme {
  return "light";
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const nextTheme: Theme = theme === "dark" ? "light" : "dark";

  const switchTheme = () => {
    applyTheme(nextTheme);
    try {
      localStorage.setItem(STORAGE_KEY, nextTheme);
    } catch {
      // Storage is blocked, so the choice lasts for this page only.
    }
  };

  return (
    <button
      type="button"
      onClick={switchTheme}
      aria-label={`Switch to ${nextTheme} theme`}
      title={`Switch to ${nextTheme} theme`}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-accent-wash hover:text-accent"
    >
      <MoonIcon className="h-[18px] w-[18px] dark:hidden" />
      <SunIcon className="hidden h-[18px] w-[18px] dark:block" />
    </button>
  );
}
