import { useEffect } from "react";
import { AppShell, PageHeader } from "@/components/layout/app-shell";
import { useNavigate } from "@/lib/router";

import { fetchChats, createChat } from "@/lib/api/chats";

export default function HomePage() {
  const navigate = useNavigate();

  useEffect(() => {
    async function init() {
      try {
        const chats = await fetchChats();
        if (chats.length > 0) {
          navigate(`/c/${chats[0].id}`, { replace: true });
          return;
        }
      } catch {
        // Backend unreachable — fall through and try to create a chat
      }
      try {
        const created = await createChat();
        navigate(`/c/${created.id}`, { replace: true });
      } catch {
        // Fully offline — stay on this page
      }
    }
    init();
  }, [navigate]);

  return (
    <AppShell>
      <PageHeader title="Workspace" />
      <p className="p-8 text-sm text-muted-foreground">Opening your last chat…</p>
    </AppShell>
  );
}
