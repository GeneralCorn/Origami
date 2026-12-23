import DatabaseViewer from "@/components/database/database-viewer";
import { AppShell } from "@/components/layout/app-shell";

export default function DatabasePage() {
  return (
    <AppShell>
      <DatabaseViewer />
    </AppShell>
  );
}
