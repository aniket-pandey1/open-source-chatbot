import {
  ArrowUp,
  Cpu,
  Menu,
  Moon,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MessageItem } from './components/MessageItem';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { WelcomeScreen } from './components/WelcomeScreen';
import { executeChatTurn } from './engine/pipeline';
import {
  ALL_SOURCE_IDS,
  clearExpiredCache,
  DEFAULT_SETTINGS,
  deleteThread,
  getSettings,
  getThreads,
  saveSettings,
  saveThread,
} from './storage/db';
import type {
  AiProgressEvent,
  ChatMessage,
  ChatThread,
  SynthesisMode,
  UserSettings,
} from './types/knowledge';

function createThreadTitle(firstPrompt: string): string {
  const clean = firstPrompt.trim().replace(/\s+/g, ' ');
  return clean.length > 48 ? `${clean.slice(0, 47)}…` : clean;
}

export default function App() {
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [stageText, setStageText] = useState('');
  const [aiProgress, setAiProgress] = useState<AiProgressEvent | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const endOfMessagesRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Load persisted threads & settings from IndexedDB on startup
  useEffect(() => {
    let active = true;
    void (async () => {
      await clearExpiredCache();
      const [loadedThreads, loadedSettings] = await Promise.all([
        getThreads(),
        getSettings(),
      ]);
      if (!active) return;
      setThreads(loadedThreads);
      setSettings(loadedSettings);
      if (loadedThreads[0]) {
        setActiveThreadId(loadedThreads[0].id);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Apply light/dark/system theme class
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const useDark =
        settings.theme === 'dark' ||
        (settings.theme === 'system' && media.matches);
      root.classList.toggle('dark', useDark);
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [settings.theme]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId],
  );

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length, isLoading]);

  const updateSettings = useCallback((next: UserSettings) => {
    setSettings(next);
    void saveSettings(next);
  }, []);

  const handleToggleMode = (mode: SynthesisMode) => {
    updateSettings({ ...settings, synthesisMode: mode });
  };

  const handleCycleTheme = () => {
    const nextTheme =
      settings.theme === 'light'
        ? 'dark'
        : settings.theme === 'dark'
          ? 'system'
          : 'light';
    updateSettings({ ...settings, theme: nextTheme });
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setActiveThreadId(null);
    setInput('');
    setIsLoading(false);
    setStageText('');
    setAiProgress(null);
    textareaRef.current?.focus();
  };

  const handleDeleteThread = async (threadId: string) => {
    await deleteThread(threadId);
    setThreads((prev) => {
      const next = prev.filter((t) => t.id !== threadId);
      if (activeThreadId === threadId) {
        setActiveThreadId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleSubmitQuery = async (overrideText?: string) => {
    const query = (overrideText ?? input).trim();
    if (!query || isLoading) return;

    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: query,
      createdAt: Date.now(),
    };

    const existingThread = threads.find((t) => t.id === activeThreadId) ?? null;
    const threadId = existingThread?.id ?? crypto.randomUUID();
    const priorHistory = existingThread?.messages ?? [];

    const optimisticThread: ChatThread = existingThread
      ? {
          ...existingThread,
          updatedAt: Date.now(),
          messages: [...existingThread.messages, userMsg],
        }
      : {
          id: threadId,
          title: createThreadTitle(query),
          createdAt: Date.now(),
          updatedAt: Date.now(),
          messages: [userMsg],
        };

    setActiveThreadId(threadId);
    setThreads((prev) => [
      optimisticThread,
      ...prev.filter((t) => t.id !== threadId),
    ]);
    await saveThread(optimisticThread);

    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setStageText('Classifying query intent…');
    setAiProgress(null);

    try {
      const { assistantMessage } = await executeChatTurn(
        query,
        priorHistory,
        settings,
        {
          onStageChange: setStageText,
          onAiProgress: setAiProgress,
        },
        controller.signal,
      );

      if (controller.signal.aborted) return;

      const updatedThread: ChatThread = {
        ...optimisticThread,
        updatedAt: Date.now(),
        messages: [...optimisticThread.messages, assistantMessage],
      };

      setThreads((prev) => [
        updatedThread,
        ...prev.filter((t) => t.id !== threadId),
      ]);
      await saveThread(updatedThread);
    } catch (error) {
      if (controller.signal.aborted) return;
      const fallbackErrorMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        createdAt: Date.now(),
        modeUsed: 'extractive',
        content: `Unable to complete request: ${error instanceof Error ? error.message : 'Unexpected error'}.`,
      };
      const updatedThread: ChatThread = {
        ...optimisticThread,
        updatedAt: Date.now(),
        messages: [...optimisticThread.messages, fallbackErrorMsg],
      };
      setThreads((prev) => [
        updatedThread,
        ...prev.filter((t) => t.id !== threadId),
      ]);
      await saveThread(updatedThread);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsLoading(false);
      setStageText('');
      setAiProgress(null);
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
    setStageText('');
    setAiProgress(null);
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmitQuery();
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
  };

  return (
    <div className="flex h-full bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <a
        href="#chat-composer"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-sky-700 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to message input
      </a>

      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        threads={threads}
        activeThreadId={activeThreadId}
        onSelectThread={(id) => setActiveThreadId(id)}
        onNewChat={handleNewChat}
        onDeleteThread={(id) => void handleDeleteThread(id)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/90 px-4 py-2.5 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Open conversation sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeThread?.title ?? 'New Conversation'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {settings.enabledSources.length}/{ALL_SOURCE_IDS.length} sources active ·{' '}
                {settings.routingMode === 'auto' ? 'Smart routing' : 'All enabled'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Mode Switcher */}
            <div
              role="group"
              aria-label="Synthesis mode"
              className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
            >
              <button
                type="button"
                onClick={() => handleToggleMode('extractive')}
                aria-pressed={settings.synthesisMode === 'extractive'}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  settings.synthesisMode === 'extractive'
                    ? 'bg-white text-sky-800 shadow-xs dark:bg-slate-900 dark:text-sky-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Fast Extractive</span>
                <span className="sm:hidden">Fast</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleMode('ai')}
                aria-pressed={settings.synthesisMode === 'ai'}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  settings.synthesisMode === 'ai'
                    ? 'bg-white text-indigo-800 shadow-xs dark:bg-slate-900 dark:text-indigo-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">In-Browser AI</span>
                <span className="sm:hidden">Local AI</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              aria-label="Open source controls and settings"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Sources</span>
            </button>

            <button
              type="button"
              onClick={handleCycleTheme}
              title={`Theme: ${settings.theme}`}
              aria-label={`Switch theme (current: ${settings.theme})`}
              className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {settings.theme === 'dark' ? (
                <Moon className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Sun className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* Chat Log Region */}
        <main
          role="log"
          aria-live="polite"
          aria-relevant="additions text"
          className="flex-1 overflow-y-auto px-4 py-6 sm:px-6"
        >
          <div className="mx-auto max-w-4xl space-y-5">
            {!activeThread || activeThread.messages.length === 0 ? (
              <WelcomeScreen onSelectPrompt={(prompt) => void handleSubmitQuery(prompt)} />
            ) : (
              activeThread.messages.map((msg) => (
                <MessageItem key={msg.id} message={msg} />
              ))
            )}

            {isLoading && (
              <div
                role="status"
                className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-sm text-sky-950 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100"
              >
                <div className="flex items-center gap-2.5 font-medium">
                  <span
                    className="h-2.5 w-2.5 animate-pulse rounded-full bg-sky-600 dark:bg-sky-400"
                    aria-hidden="true"
                  />
                  <span>{stageText || 'Retrieving open-knowledge sources…'}</span>
                </div>
                {aiProgress && (
                  <div className="mt-2 text-xs text-sky-800 dark:text-sky-300">
                    Model {aiProgress.status}
                    {aiProgress.file ? `: ${aiProgress.file}` : ''}
                    {typeof aiProgress.progress === 'number'
                      ? ` (${aiProgress.progress}%)`
                      : ''}
                  </div>
                )}
              </div>
            )}

            <div ref={endOfMessagesRef} />
          </div>
        </main>

        {/* Composer */}
        <footer className="border-t border-slate-200 bg-white px-4 py-3 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmitQuery();
            }}
            className="mx-auto max-w-4xl"
          >
            <div className="flex items-end gap-2 rounded-2xl border border-slate-300 bg-slate-50 p-2 shadow-xs focus-within:border-sky-600 focus-within:ring-2 focus-within:ring-sky-600/20 dark:border-slate-700 dark:bg-slate-950">
              <textarea
                id="chat-composer"
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={handleTextareaChange}
                onKeyDown={handleTextareaKeyDown}
                placeholder="Ask any question across Wikipedia, Wikidata, OpenAlex, arXiv, Stack Exchange…"
                aria-label="Ask a question"
                className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-sm text-slate-900 placeholder-slate-500 focus:outline-none dark:text-slate-100 dark:placeholder-slate-400"
              />
              {isLoading ? (
                <button
                  type="button"
                  onClick={handleStop}
                  aria-label="Stop request"
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white transition hover:bg-rose-700 focus-visible:outline-2 focus-visible:outline-rose-600"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  aria-label="Send message"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-700 text-white transition hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-sky-600 dark:bg-sky-600 dark:hover:bg-sky-500"
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Press Enter to send · Shift+Enter for new line</span>
              <span>
                Mode:{' '}
                <strong className="font-medium text-slate-700 dark:text-slate-300">
                  {settings.synthesisMode === 'ai' ? 'In-Browser AI' : 'Fast Extractive'}
                </strong>
              </span>
            </div>
          </form>
        </footer>
      </div>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onChange={updateSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
