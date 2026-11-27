import {
  Download,
  FileJson,
  MessageSquarePlus,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { exportThreadAsJson, exportThreadAsMarkdown } from '../engine/markdown';
import type { ChatThread } from '../types/knowledge';

interface SidebarProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly threads: readonly ChatThread[];
  readonly activeThreadId: string | null;
  readonly onSelectThread: (id: string) => void;
  readonly onNewChat: () => void;
  readonly onDeleteThread: (id: string) => void;
  readonly onOpenSettings: () => void;
}

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function Sidebar({
  open,
  onClose,
  threads,
  activeThreadId,
  onSelectThread,
  onNewChat,
  onDeleteThread,
  onOpenSettings,
}: SidebarProps) {
  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;

  const handleExportMd = () => {
    if (!activeThread) return;
    const slug = activeThread.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'chat';
    downloadTextFile(`${slug}.md`, exportThreadAsMarkdown(activeThread), 'text/markdown;charset=utf-8');
  };

  const handleExportJson = () => {
    if (!activeThread) return;
    const slug = activeThread.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'chat';
    downloadTextFile(`${slug}.json`, exportThreadAsJson(activeThread), 'application/json;charset=utf-8');
  };

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-xs lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        aria-label="Conversation history and exports"
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 dark:border-slate-800 dark:bg-slate-900 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-700 text-sm font-bold text-white dark:bg-sky-600">
              OK
            </span>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                OpenKnowledge
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                100% Browser · GitHub Pages
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-700 px-3.5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
            New Chat
          </button>
        </div>

        <nav
          aria-label="Saved threads"
          className="flex-1 space-y-1 overflow-y-auto px-3 py-1"
        >
          {threads.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Conversations are stored privately on your device in IndexedDB.
            </p>
          ) : (
            threads.map((thread) => {
              const isActive = thread.id === activeThreadId;
              return (
                <div
                  key={thread.id}
                  className={`group flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 text-sm transition ${
                    isActive
                      ? 'bg-sky-50 font-semibold text-sky-900 dark:bg-sky-950/50 dark:text-sky-200'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectThread(thread.id);
                      onClose();
                    }}
                    className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-sky-600"
                  >
                    <div className="truncate">{thread.title}</div>
                    <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                      {thread.messages.length} msg{thread.messages.length === 1 ? '' : 's'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteThread(thread.id)}
                    aria-label={`Delete conversation ${thread.title}`}
                    className="rounded-lg p-1.5 text-slate-400 opacity-70 transition hover:bg-rose-100 hover:text-rose-700 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}
        </nav>

        <div className="space-y-2 border-t border-slate-200 p-3 dark:border-slate-800">
          {activeThread && activeThread.messages.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportMd}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export MD
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
                Export JSON
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Settings2 className="h-4 w-4" aria-hidden="true" />
            Source Controls & Settings
          </button>

          <div className="flex items-center gap-1.5 px-1 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Zero backend · History stays local</span>
          </div>
        </div>
      </aside>
    </>
  );
}
