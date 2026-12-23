import { useState, useCallback } from "react";
import UploadDropzone from "./upload-dropzone";
import ChromaDocumentList from "./chroma-document-list";
import NoteList from "./note-list";
import SnippetCapture from "./snippet-capture";
import type { NoteFile } from "@/types";

interface DocumentDrawerProps {
  notes: NoteFile[];
  activeNoteId: string | null;
  onSelectNote: (id: string) => void;
  onCreateNote: () => void;
  onDeleteNote: (id: string) => void;
  onRefreshNotes: () => void;
  onOpenReader?: (name: string) => void;
}

const SECTION_LABEL = "px-4 pb-1 text-[11px] font-semibold text-muted-foreground";

export interface PendingIngestion {
  fileId: string;
  filename: string;
  totalChunks: number;
}

export default function DocumentDrawer({
  notes,
  activeNoteId,
  onSelectNote,
  onCreateNote,
  onDeleteNote,
  onRefreshNotes,
  onOpenReader,
}: DocumentDrawerProps) {
  const [pendingIngestions, setPendingIngestions] = useState<PendingIngestion[]>([]);

  const handleIngestionStarted = useCallback((fileId: string, filename: string, totalChunks: number) => {
    setPendingIngestions((prev) => [...prev, { fileId, filename, totalChunks }]);
  }, []);

  const handleIngestionComplete = useCallback((fileId: string) => {
    setPendingIngestions((prev) => prev.filter((p) => p.fileId !== fileId));
  }, []);

  return (
    <div className="flex flex-col gap-4 pb-3">
      <section>
        <h2 className={SECTION_LABEL}>Notes</h2>
        <NoteList
          notes={notes}
          activeNoteId={activeNoteId}
          onSelect={onSelectNote}
          onCreate={onCreateNote}
          onDelete={onDeleteNote}
          onRefresh={onRefreshNotes}
        />
      </section>

      <section>
        <h2 className={SECTION_LABEL}>Add to the library</h2>
        <div className="flex flex-col gap-2 px-2">
          <SnippetCapture onIngestionStarted={handleIngestionStarted} />
          <UploadDropzone onIngestionStarted={handleIngestionStarted} />
        </div>
      </section>

      <section>
        <h2 className={SECTION_LABEL}>Documents</h2>
        <ChromaDocumentList
          pendingIngestions={pendingIngestions}
          onIngestionComplete={handleIngestionComplete}
          onOpenReader={onOpenReader}
        />
      </section>
    </div>
  );
}
