import {
  Check,
  Download,
  FileJson,
  MessageSquarePlus,
  PanelLeftClose,
  Pencil,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { exportThreadAsJson, exportThreadAsMarkdown } from '../engine/markdown';
import type { ChatThread } from '../types/knowledge';

interface SidebarProps {
  readonly open: boolean;
  readonly collapsed: boolean;
  readonly onClose: () => void;
  readonly onToggleCollapse: () => void;
  readonly threads: readonly ChatThread[];
  readonly activeThreadId: string | null;
  readonly onSelectThread: (id: string) => void;
  readonly onNewChat: () => void;
  readonly onRenameThread: (id: string, title: string) => void;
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

type ThreadGroup = 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Older';

function getThreadGroup(updatedAt: number, now: number): ThreadGroup {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const oneDayMs = 24 * 60 * 60 * 1000;

  if (updatedAt >= todayMs) return 'Today';
  if (updatedAt >= todayMs - oneDayMs) return 'Yesterday';
  if (updatedAt >= todayMs - 7 * oneDayMs) return 'Previous 7 Days';
  return 'Older';
}

const GROUP_ORDER: readonly ThreadGroup[] = [
  'Today',
  'Yesterday',
  'Previous 7 Days',
  'Older',
];

export function Sidebar({
  open,
  collapsed,
  onClose,
  onToggleCollapse,
  threads,
  activeThreadId,
  onSelectThread,
  onNewChat,
  onRenameThread,
  onDeleteThread,
  onOpenSettings,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;

  const groupedThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? threads.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.messages.some((m) => m.content.toLowerCase().includes(q)),
        )
      : threads;

    const now = Date.now();
    const map = new Map<ThreadGroup, ChatThread[]>();
    for (const group of GROUP_ORDER) map.set(group, []);
    for (const thread of filtered) {
      const group = getThreadGroup(thread.updatedAt, now);
      map.get(group)?.push(thread);
    }
    return GROUP_ORDER.map((group) => ({
      group,
      items: map.get(group) ?? [],
    })).filter((entry) => entry.items.length > 0);
  }, [threads, searchQuery]);

  const startRename = (thread: ChatThread) => {
    setEditingId(thread.id);
    setDraftTitle(thread.title);
  };

  const commitRename = (threadId: string) => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRenameThread(threadId, trimmed);
    }
    setEditingId(null);
  };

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
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-200/80 bg-[#f9fafb] transition-all duration-200 lg:static dark:border-[#2e2e2e] dark:bg-[#171717] ${
          open ? 'w-72 translate-x-0' : 'w-72 -translate-x-full'
        } ${
          collapsed
            ? 'lg:w-0 lg:overflow-hidden lg:border-r-0 lg:opacity-0'
            : 'lg:w-72 lg:translate-x-0 lg:opacity-100'
        }`}
      >
        <div className="flex items-center justify-between px-3 pt-3 pb-2">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="flex flex-1 items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-sky-600 dark:text-[#ececec] dark:hover:bg-[#262626]"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white dark:bg-[#ececec] dark:text-[#171717]">
              OK
            </span>
            <span className="truncate">New chat</span>
            <MessageSquarePlus className="ml-auto h-4 w-4 text-slate-500 dark:text-[#a3a3a3]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden rounded-lg p-2 text-slate-500 transition hover:bg-slate-200/70 lg:inline-flex dark:text-[#a3a3a3] dark:hover:bg-[#262626]"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-200/70 lg:hidden dark:text-[#a3a3a3] dark:hover:bg-[#262626]"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search Threads */}
        {threads.length > 0 && (
          <div className="px-3 pb-2">
            <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs focus-within:border-slate-400 dark:border-[#2e2e2e] dark:bg-[#212121]">
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chats…"
                aria-label="Search conversations"
                className="w-full bg-transparent text-slate-800 placeholder-slate-400 focus:outline-none dark:text-[#ececec] dark:placeholder-[#888]"
              />
            </div>
          </div>
        )}

        <nav
          aria-label="Saved threads"
          className="flex-1 space-y-4 overflow-y-auto px-2.5 py-1"
        >
          {threads.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs leading-relaxed text-slate-500 dark:text-[#8e8e8e]">
              Your conversations are saved privately on this device in IndexedDB.
            </p>
          ) : groupedThreads.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-slate-500 dark:text-[#8e8e8e]">
              No matching conversations.
            </p>
          ) : (
            groupedThreads.map(({ group, items }) => (
              <div key={group}>
                <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 dark:text-[#7e7e7e]">
                  {group}
                </div>
                <div className="space-y-0.5">
                  {items.map((thread) => {
                    const isActive = thread.id === activeThreadId;
                    const isEditing = editingId === thread.id;

                    if (isEditing) {
                      return (
                        <div
                          key={thread.id}
                          className="flex items-center gap-1 rounded-xl bg-slate-200/70 px-2 py-1.5 dark:bg-[#2a2a2a]"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={draftTitle}
                            onChange={(e) => setDraftTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename(thread.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            aria-label="Rename conversation"
                            className="min-w-0 flex-1 rounded bg-white px-2 py-0.5 text-xs text-slate-900 focus:outline-none dark:bg-[#171717] dark:text-[#ececec]"
                          />
                          <button
                            type="button"
                            onClick={() => commitRename(thread.id)}
                            aria-label="Save thread title"
                            className="rounded p-1 text-emerald-600 hover:bg-emerald-100 dark:text-emerald-400 dark:hover:bg-emerald-950/60"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={thread.id}
                        className={`group flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 text-[13px] transition ${
                          isActive
                            ? 'bg-slate-200/80 font-medium text-slate-900 dark:bg-[#2a2a2a] dark:text-white'
                            : 'text-slate-700 hover:bg-slate-200/50 dark:text-[#d4d4d4] dark:hover:bg-[#232323]'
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
                        </button>
                        <div className="flex shrink-0 items-center opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={() => startRename(thread)}
                            aria-label={`Rename conversation ${thread.title}`}
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-300/60 hover:text-slate-800 dark:hover:bg-[#3a3a3a] dark:hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteThread(thread.id)}
                            aria-label={`Delete conversation ${thread.title}`}
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-700 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </nav>

        <div className="space-y-2 border-t border-slate-200/80 p-3 dark:border-[#2e2e2e]">
          {activeThread && activeThread.messages.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={handleExportMd}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-[#333] dark:bg-[#212121] dark:text-[#e5e5e5] dark:hover:bg-[#2c2c2c]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export MD
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-[#333] dark:bg-[#212121] dark:text-[#e5e5e5] dark:hover:bg-[#2c2c2c]"
              >
                <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
                Export JSON
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-[#333] dark:bg-[#212121] dark:text-[#ececec] dark:hover:bg-[#2c2c2c]"
          >
            <Settings2 className="h-4 w-4" aria-hidden="true" />
            Source Controls & Settings
          </button>

          <div className="flex items-center gap-1.5 px-1 text-[11px] text-slate-500 dark:text-[#8e8e8e]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Zero backend · History stays local</span>
          </div>
        </div>
      </aside>
    </>
  );
}
