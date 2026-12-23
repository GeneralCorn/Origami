import { Suspense, lazy, type ReactNode } from "react";

import { ThemeProvider } from "@/lib/theme";
import { Router } from "@/lib/router";

import { AppShell, PageHeader } from "@/components/layout/app-shell";

import ChatPage from "./pages/chat";
import HomePage from "./pages/home";

// Every screen but the workspace loads on first visit, so the graph's 3D
// library and the other views stay out of the chunk the window opens with.
const CapturePage = lazy(() => import("./pages/capture"));
const DatabasePage = lazy(() => import("./pages/database"));
const DigestPage = lazy(() => import("./pages/digest"));
const GraphPage = lazy(() => import("./pages/graph"));
const LibraryPage = lazy(() => import("./pages/library"));

const PAGE_FALLBACK = (
  <AppShell>
    <PageHeader title={null} />
  </AppShell>
);

function lazyPage(page: ReactNode) {
  return <Suspense fallback={PAGE_FALLBACK}>{page}</Suspense>;
}

// Dev-only CodeMirror 6 spike. The lazy() call has to sit inside the DEV
// branch, not outside it: import.meta.env.DEV is replaced with a literal at
// build time, and only then can Rollup drop the arrow function and with it the
// dynamic import, so no CodeMirror chunk is emitted for a production build.
const SPIKE_ROUTES = import.meta.env.DEV
  ? (() => {
      const SpikeCm6Page = lazy(() => import("./pages/spike-cm6"));
      const DesignPage = lazy(() => import("./pages/design"));
      return [
        {
          path: "/spike/cm6",
          element: (
            <Suspense fallback={<div className="p-4 text-sm">loading spike…</div>}>
              <SpikeCm6Page />
            </Suspense>
          ),
        },
        {
          path: "/design",
          element: (
            <Suspense fallback={<div className="p-4 text-sm">loading treatments…</div>}>
              <DesignPage />
            </Suspense>
          ),
        },
      ];
    })()
  : [];

const ROUTES = [
  { path: "/", element: <HomePage /> },
  { path: "/c/:id", element: <ChatPage /> },
  { path: "/database", element: lazyPage(<DatabasePage />) },
  { path: "/library", element: lazyPage(<LibraryPage />) },
  { path: "/graph", element: lazyPage(<GraphPage />) },
  { path: "/digest", element: lazyPage(<DigestPage />) },
  { path: "/capture", element: lazyPage(<CapturePage />) },
  ...SPIKE_ROUTES,
];

export default function App() {
  return (
    <ThemeProvider>
      <Router routes={ROUTES} fallback={<HomePage />} />
    </ThemeProvider>
  );
}
