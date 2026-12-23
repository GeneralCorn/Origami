import { useState, useRef, useCallback, useEffect } from "react";
import { ArrowLeft, Columns2, MessageSquare } from "lucide-react";
import { AppShell, HeaderButton, PageHeader } from "@/components/layout/app-shell";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { type PanelImperativeHandle } from "react-resizable-panels";
import MarkdownEditor, { useEditorMode } from "@/components/editor/markdown-editor";
import ChatPanel from "@/components/chat/chat-panel";
import DocumentDrawer from "@/components/sidebar/document-drawer";
import PdfReader from "@/components/reader/pdf-reader";
import type { NoteFile } from "@/types";
import {
  fetchNotes,
  fetchNote,
  createNote,
  updateNote,
  deleteNote,
} from "@/lib/api/notes";

interface WorkspaceLayoutProps {
  chatId?: string;
}

export default function WorkspaceLayout({ chatId }: WorkspaceLayoutProps) {
  const [editorContent, setEditorContent] = useState("");
  const [editorMode, setEditorMode] = useEditorMode();
  const [viewMode, setViewMode] = useState<"research" | "reader">("research");
  const [readerPdfName, setReaderPdfName] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(true);
  const chatPanelRef = useRef<PanelImperativeHandle>(null);

  const toggleChat = useCallback(() => {
    const panel = chatPanelRef.current;
    if (!panel) return;
    if (panel.isCollapsed()) {
      panel.expand();
    } else {
      panel.collapse();
    }
  }, []);

  // Notes state
  const [notes, setNotes] = useState<NoteFile[]>([]);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [activeTitle, setActiveTitle] = useState("Untitled");

  // Debounced editor content for passing to chat
  const chatDebounceRef = useRef<ReturnType<typeof setTimeout>>(null);
  const [debouncedContent, setDebouncedContent] = useState("");

  // Auto-save debounce
  const saveDebounceRef = useRef<ReturnType<typeof setTimeout>>(null);
  const activeNoteRef = useRef<string | null>(null);
  useEffect(() => {
    activeNoteRef.current = activeNoteId;
  }, [activeNoteId]);

  // Load notes on mount
  useEffect(() => {
    async function init() {
      try {
        const list = await fetchNotes();
        setNotes(list);
        if (list.length > 0) {
          // Load the most recent note
          const first = list[0];
          setActiveNoteId(first.id);
          setActiveTitle(first.title);
          const data = await fetchNote(first.id);
          setEditorContent(data.content);
        } else {
          // Create a blank note
          const created = await createNote("Untitled");
          setActiveNoteId(created.id);
          setActiveTitle(created.title);
          setEditorContent(`# ${created.title}\n\n`);
          setNotes([{ id: created.id, title: created.title, updated_at: new Date().toISOString() }]);
        }
      } catch {
        // Backend might not be running, start with empty state
        setEditorContent("");
      }
    }
    init();
  }, []);

  // Poll notes list to pick up backend-created notes (e.g. from AI)
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const list = await fetchNotes();
        setNotes(list);
      } catch {
        // Backend unavailable — skip
      }
    }, 5_000);
    return () => clearInterval(interval);
  }, []);

  // Auto-save note content (1s after last edit)
  const saveNote = useCallback(async (noteId: string, content: string) => {
    try {
      const result = await updateNote(noteId, content);
      setNotes((prev) =>
        prev.map((n) =>
          n.id === noteId
            ? { ...n, title: result.title, updated_at: new Date().toISOString() }
            : n
        )
      );
      setActiveTitle(result.title);
    } catch {
      // Silently fail — note will persist on next save
    }
  }, []);

  const handleEditorChange = useCallback(
    (value: string) => {
      setEditorContent(value);

      // Debounce chat content sync
      if (chatDebounceRef.current) clearTimeout(chatDebounceRef.current);
      chatDebounceRef.current = setTimeout(() => {
        setDebouncedContent(value);
      }, 300);

      // Debounce auto-save
      if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
      saveDebounceRef.current = setTimeout(() => {
        const noteId = activeNoteRef.current;
        if (noteId) saveNote(noteId, value);
      }, 1000);
    },
    [saveNote]
  );

  // Title change → update the first line of content and save
  const handleTitleChange = useCallback(
    (newTitle: string) => {
      setActiveTitle(newTitle);
      setEditorContent((prev) => {
        // Replace first # heading line, or prepend one
        const lines = prev.split("\n");
        if (lines[0]?.startsWith("# ")) {
          lines[0] = `# ${newTitle}`;
        } else {
          lines.unshift(`# ${newTitle}`);
        }
        const updated = lines.join("\n");

        // Schedule save
        if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
        saveDebounceRef.current = setTimeout(() => {
          const noteId = activeNoteRef.current;
          if (noteId) saveNote(noteId, updated);
        }, 1000);

        return updated;
      });
    },
    [saveNote]
  );

  // Select a note
  const handleSelectNote = useCallback(
    async (id: string) => {
      if (id === activeNoteId) return;

      // Save current note first
      if (activeNoteId) {
        if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
        await saveNote(activeNoteId, editorContent);
      }

      // Load new note
      try {
        const data = await fetchNote(id);
        setActiveNoteId(id);
        setEditorContent(data.content);
        const note = notes.find((n) => n.id === id);
        setActiveTitle(note?.title ?? "Untitled");
      } catch {
        // Failed to load
      }
    },
    [activeNoteId, editorContent, notes, saveNote]
  );

  // Create a new note
  const handleCreateNote = useCallback(async () => {
    // Save current note first
    if (activeNoteId) {
      if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
      await saveNote(activeNoteId, editorContent);
    }

    try {
      const created = await createNote("Untitled");
      const newNote: NoteFile = {
        id: created.id,
        title: created.title,
        updated_at: new Date().toISOString(),
      };
      setNotes((prev) => [newNote, ...prev]);
      setActiveNoteId(created.id);
      setActiveTitle(created.title);
      setEditorContent(`# ${created.title}\n\n`);
      setViewMode("research");
    } catch {
      // Failed to create
    }
  }, [activeNoteId, editorContent, saveNote]);

  // Refresh notes list manually
  const handleRefreshNotes = useCallback(async () => {
    try {
      const list = await fetchNotes();
      setNotes(list);
    } catch {
      // Backend unavailable
    }
  }, []);

  // Chat action: backend already wrote the file, just sync UI state
  const handleFileAction = useCallback(
    async (data: { action: string; note_id: string; title: string; markdown: string; updated_at: string }) => {
      if (data.action === "create_new") {
        // Add the new note to our list and switch to it
        const newNote: NoteFile = {
          id: data.note_id,
          title: data.title,
          updated_at: data.updated_at,
        };
        setNotes((prev) => [newNote, ...prev]);
        setActiveNoteId(data.note_id);
        setActiveTitle(data.title);
        // Load the full content from backend (already written)
        try {
          const note = await fetchNote(data.note_id);
          setEditorContent(note.content);
        } catch {
          setEditorContent(`# ${data.title}\n\n${data.markdown}`);
        }
      } else if (data.action === "edit_current") {
        // Reload the note content from backend (already appended)
        try {
          const note = await fetchNote(data.note_id);
          setEditorContent(note.content);
          setActiveTitle(data.title);
        } catch {
          // Fallback: append locally
          setEditorContent((prev) => prev.trimEnd() + "\n\n" + data.markdown);
        }
      }
      // Switch to research view if in reader mode
      if (viewMode === "reader") setViewMode("research");
    },
    [viewMode]
  );

  // Chat action: navigate to a note by id (from ActionCard click)
  const handleNavigateToNote = useCallback(
    (noteId: string) => {
      handleSelectNote(noteId);
      if (viewMode === "reader") setViewMode("research");
    },
    [handleSelectNote, viewMode]
  );

  // Open PDF reader mode
  const handleOpenReader = useCallback((name: string) => {
    setReaderPdfName(name);
    setViewMode("reader");
  }, []);

  // Delete a note — optimistic: remove from UI first, backend in background
  const handleDeleteNote = useCallback(
    (id: string) => {
      const remaining = notes.filter((n) => n.id !== id);
      setNotes(remaining);

      // Switch away from deleted note immediately
      if (id === activeNoteId) {
        if (remaining.length > 0) {
          handleSelectNote(remaining[0].id);
        } else {
          handleCreateNote();
        }
      }

      // Backend delete in background — resync on failure
      deleteNote(id).catch(() => handleRefreshNotes());
    },
    [activeNoteId, notes, handleSelectNote, handleCreateNote, handleRefreshNotes]
  );

  const isReading = viewMode === "reader" && readerPdfName !== null;

  return (
    <AppShell
      sidebar={
        <DocumentDrawer
          notes={notes}
          activeNoteId={activeNoteId}
          onSelectNote={handleNavigateToNote}
          onCreateNote={handleCreateNote}
          onDeleteNote={handleDeleteNote}
          onRefreshNotes={handleRefreshNotes}
          onOpenReader={handleOpenReader}
        />
      }
    >
      <PageHeader
        title={
          isReading ? (
            readerPdfName
          ) : (
            <input
              type="text"
              value={activeTitle}
              onChange={(event) => handleTitleChange(event.target.value)}
              placeholder="Untitled"
              aria-label="Note title"
              className="titlebar-interactive field-sizing-content -ml-1.5 min-w-24 max-w-[70%] truncate rounded-md bg-transparent px-1.5 py-0.5 text-sm font-semibold text-foreground outline-none placeholder:text-muted-foreground/50 focus-visible:ring-1 focus-visible:ring-ring"
            />
          )
        }
      >
        {isReading ? (
          <HeaderButton icon={ArrowLeft} label="Back to notes" onClick={() => setViewMode("research")} />
        ) : (
          <>
            <HeaderButton
              icon={Columns2}
              label="Source + preview"
              onClick={() => setEditorMode(editorMode === "split" ? "live" : "split")}
              isPressed={editorMode === "split"}
            />
            <HeaderButton icon={MessageSquare} label="Chat" onClick={toggleChat} isPressed={chatOpen} />
          </>
        )}
      </PageHeader>

      <div className="relative min-h-0 flex-1">
        {isReading && (
          <div className="absolute inset-0 z-10 bg-background">
            <PdfReader name={readerPdfName} />
          </div>
        )}

        <ResizablePanelGroup orientation="horizontal" className="h-full">
          <ResizablePanel defaultSize="58%" minSize="30%">
            <MarkdownEditor value={editorContent} onChange={handleEditorChange} mode={editorMode} />
          </ResizablePanel>

          <ResizableHandle className="w-px bg-border/70 transition-colors duration-150 hover:bg-ring" />

          <ResizablePanel
            defaultSize="42%"
            minSize="340px"
            collapsible
            collapsedSize={0}
            panelRef={chatPanelRef}
            onResize={(size) => setChatOpen(size.asPercentage > 0)}
          >
            <ChatPanel
              currentNote={debouncedContent}
              chatId={chatId}
              activeTitle={activeTitle}
              activeNoteId={activeNoteId}
              onFileAction={handleFileAction}
              onNavigate={handleNavigateToNote}
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </AppShell>
  );
}
