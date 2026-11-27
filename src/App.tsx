import {
  ArrowDown,
  Check,
  ChevronDown,
  Cpu,
  Menu,
  MessageSquarePlus,
  Moon,
  PanelLeftOpen,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Composer } from './components/Composer';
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
import { detectWebGpuSupport } from './workers/workerClient';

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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [webGpuReady, setWebGpuReady] = useState<boolean | null>(null);
  const [freshMessageIds, setFreshMessageIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const endOfMessagesRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const modeMenuRef = useRef<HTMLDivElement | null>(null);

  // Load persisted threads & settings from IndexedDB on startup
  useEffect(() => {
    let active = true;
    void (async () => {
      await clearExpiredCache();
      const [loadedThreads, loadedSettings, hasGpu] = await Promise.all([
        getThreads(),
        getSettings(),
        detectWebGpuSupport(),
      ]);
      if (!active) return;
      setThreads(loadedThreads);
      setSettings(loadedSettings);
      setWebGpuReady(hasGpu);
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

  // Close mode dropdown on outside click or Escape
  useEffect(() => {
    if (!modeMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (modeMenuRef.current && !modeMenuRef.current.contains(e.target as Node)) {
        setModeMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModeMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [modeMenuOpen]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId],
  );

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length, isLoading]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 140);
  };

  const scrollToBottom = () => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const updateSettings = useCallback((next: UserSettings) => {
    setSettings(next);
    void saveSettings(next);
  }, []);

  const handleToggleMode = (mode: SynthesisMode) => {
    updateSettings({ ...settings, synthesisMode: mode });
    setModeMenuOpen(false);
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
    setTimeout(() => textareaRef.current?.focus(), 20);
  };

  const handleRenameThread = async (threadId: string, title: string) => {
    const target = threads.find((t) => t.id === threadId);
    if (!target) return;
    const updated: ChatThread = { ...target, title };
    setThreads((prev) => prev.map((t) => (t.id === threadId ? updated : t)));
    await saveThread(updated);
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

  const runTurn = async (
    query: string,
    baseThread: ChatThread | null,
    truncatedMessages: readonly ChatMessage[],
    bypassCache = false,
  ) => {
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: query,
      createdAt: Date.now(),
    };

    const threadId = baseThread?.id ?? crypto.randomUUID();
    const optimisticThread: ChatThread = baseThread
      ? {
          ...baseThread,
          updatedAt: Date.now(),
          messages: [...truncatedMessages, userMsg],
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
        truncatedMessages,
        settings,
        {
          onStageChange: setStageText,
          onAiProgress: setAiProgress,
          bypassCache,
        },
        controller.signal,
      );

      if (controller.signal.aborted) return;

      setFreshMessageIds((prev) => {
        const next = new Set(prev);
        next.add(assistantMessage.id);
        return next;
      });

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

  const handleSubmitQuery = async (overrideText?: string) => {
    const query = (overrideText ?? input).trim();
    if (!query || isLoading || settings.enabledSources.length === 0) return;

    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    const existingThread = threads.find((t) => t.id === activeThreadId) ?? null;
    await runTurn(query, existingThread, existingThread?.messages ?? [], false);
  };

  const handleEditPrompt = async (userMessageId: string, updatedContent: string) => {
    if (!activeThread || isLoading) return;
    const idx = activeThread.messages.findIndex((m) => m.id === userMessageId);
    if (idx === -1) return;
    const prior = activeThread.messages.slice(0, idx);
    await runTurn(updatedContent, activeThread, prior, false);
  };

  const handleRegenerate = async (assistantMessageId: string) => {
    if (!activeThread || isLoading) return;
    const idx = activeThread.messages.findIndex((m) => m.id === assistantMessageId);
    if (idx <= 0) return;

    // Locate the preceding user message
    let userIdx = idx - 1;
    while (userIdx >= 0 && activeThread.messages[userIdx]?.role !== 'user') {
      userIdx -= 1;
    }
    const userMsg = activeThread.messages[userIdx];
    if (!userMsg) return;

    const prior = activeThread.messages.slice(0, userIdx);
    await runTurn(userMsg.content, activeThread, prior, true);
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
    setStageText('');
    setAiProgress(null);
  };

  const isEmptyThread = !activeThread || activeThread.messages.length === 0;

  return (
    <div className="flex h-full bg-white text-slate-900 dark:bg-[#212121] dark:text-[#ececec]">
      <a
        href="#chat-composer"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-sky-700 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to message input
      </a>

      <Sidebar
        open={sidebarOpen}
        collapsed={sidebarCollapsed}
        onClose={() => setSidebarOpen(false)}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        threads={threads}
        activeThreadId={activeThreadId}
        onSelectThread={(id) => setActiveThreadId(id)}
        onNewChat={handleNewChat}
        onRenameThread={(id, title) => void handleRenameThread(id, title)}
        onDeleteThread={(id) => void handleDeleteThread(id)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Minimal ChatGPT-style Top Bar */}
        <header className="flex items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-[#b4b4b4] dark:hover:bg-[#2f2f2f]"
              aria-label="Open conversation sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>

            {sidebarCollapsed && (
              <>
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(false)}
                  className="hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:inline-flex dark:text-[#b4b4b4] dark:hover:bg-[#2f2f2f]"
                  aria-label="Expand sidebar"
                  title="Expand sidebar"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNewChat}
                  className="hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:inline-flex dark:text-[#b4b4b4] dark:hover:bg-[#2f2f2f]"
                  aria-label="New chat"
                  title="New chat"
                >
                  <MessageSquarePlus className="h-4 w-4" />
                </button>
              </>
            )}

            {/* ChatGPT-style Interactive Mode Selector */}
            <div className="relative" ref={modeMenuRef}>
              <button
                type="button"
                onClick={() => setModeMenuOpen((prev) => !prev)}
                aria-expanded={modeMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:text-[#ececec] dark:hover:bg-[#2f2f2f]"
              >
                <span>OpenKnowledge</span>
                <span className="font-normal text-slate-500 dark:text-[#9a9a9a]">
                  {settings.synthesisMode === 'ai' ? 'Local AI' : 'Fast'}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              </button>

              {modeMenuOpen && (
                <div
                  role="menu"
                  aria-label="Synthesis mode selector"
                  className="absolute top-full left-0 z-30 mt-1.5 w-72 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-[#444] dark:bg-[#2a2a2a]"
                >
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={settings.synthesisMode === 'extractive'}
                    onClick={() => handleToggleMode('extractive')}
                    className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-100 dark:hover:bg-[#353535]"
                  >
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-[#ececec]">
                        <span>Fast Extractive</span>
                        {settings.synthesisMode === 'extractive' && (
                          <Check className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#a0a0a0]">
                        Instant BM25 passage synthesis with zero model downloads.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={settings.synthesisMode === 'ai'}
                    onClick={() => handleToggleMode('ai')}
                    className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-100 dark:hover:bg-[#353535]"
                  >
                    <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-[#ececec]">
                        <span>
                          In-Browser AI{' '}
                          <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-[#3a3a3a] dark:text-[#cfcfcf]">
                            {webGpuReady ? 'WebGPU' : 'WASM'}
                          </span>
                        </span>
                        {settings.synthesisMode === 'ai' && (
                          <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#a0a0a0]">
                        On-device grounded RAG via Transformers.js with Tier 1 fallback.
                      </p>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-[#3a3a3a] dark:bg-[#2a2a2a] dark:text-[#e2e2e2] dark:hover:bg-[#343434]"
              aria-label="Open source controls and settings"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                Sources ({settings.enabledSources.length}/{ALL_SOURCE_IDS.length})
              </span>
            </button>

            <button
              type="button"
              onClick={handleCycleTheme}
              title={`Theme: ${settings.theme}`}
              aria-label={`Switch theme (current: ${settings.theme})`}
              className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-[#3a3a3a] dark:bg-[#2a2a2a] dark:text-[#e2e2e2] dark:hover:bg-[#343434]"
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
          ref={scrollContainerRef}
          onScroll={handleScroll}
          role="log"
          aria-live="polite"
          aria-relevant="additions text"
          className="flex-1 overflow-y-auto px-4 pt-2 pb-6 sm:px-6"
        >
          {isEmptyThread ? (
            <WelcomeScreen
              onSelectPrompt={(prompt) => void handleSubmitQuery(prompt)}
              composerSlot={
                <Composer
                  centered
                  input={input}
                  onInputChange={setInput}
                  onSubmit={() => void handleSubmitQuery()}
                  onStop={handleStop}
                  isLoading={isLoading}
                  settings={settings}
                  onUpdateSettings={updateSettings}
                  onOpenSettings={() => setSettingsOpen(true)}
                  textareaRef={textareaRef}
                />
              }
            />
          ) : (
            <div className="mx-auto max-w-3xl space-y-6 pt-3">
              {activeThread.messages.map((msg, idx) => {
                const previousUser =
                  msg.role === 'assistant'
                    ? activeThread.messages
                        .slice(0, idx)
                        .reverse()
                        .find((m) => m.role === 'user')?.content
                    : undefined;
                const isLatestAssistant =
                  msg.role === 'assistant' &&
                  idx === activeThread.messages.length - 1;

                return (
                  <MessageItem
                    key={msg.id}
                    message={msg}
                    previousUserQuery={previousUser}
                    isLatestAssistant={isLatestAssistant}
                    isStreamingNew={freshMessageIds.has(msg.id)}
                    isBusy={isLoading}
                    onEditPrompt={(id, updated) => void handleEditPrompt(id, updated)}
                    onRegenerate={(id) => void handleRegenerate(id)}
                    onFollowUp={(prompt) => void handleSubmitQuery(prompt)}
                  />
                );
              })}

              {isLoading && (
                <div
                  role="status"
                  className="animate-fade-in-up flex items-start gap-3.5"
                >
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white dark:border-[#383838] dark:bg-[#2b2b2b]">
                    <span
                      className="animate-pulse-ring h-3 w-3 rounded-full bg-sky-500"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="flex-1 space-y-2.5 pt-1">
                    <div className="text-sm font-medium text-slate-700 dark:text-[#d4d4d4]">
                      {stageText || 'Searching open-knowledge sources…'}
                    </div>
                    <div className="space-y-2">
                      <div className="h-2.5 w-3/4 animate-pulse rounded-full bg-slate-200/80 dark:bg-[#2f2f2f]" />
                      <div className="h-2.5 w-1/2 animate-pulse rounded-full bg-slate-200/60 dark:bg-[#2a2a2a]" />
                    </div>
                    {aiProgress && (
                      <div className="text-xs text-sky-700 dark:text-sky-400">
                        Model {aiProgress.status}
                        {aiProgress.file ? `: ${aiProgress.file}` : ''}
                        {typeof aiProgress.progress === 'number'
                          ? ` (${aiProgress.progress}%)`
                          : ''}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div ref={endOfMessagesRef} />
            </div>
          )}
        </main>

        {/* Scroll to Bottom Floating Button */}
        {!isEmptyThread && showScrollBottom && (
          <button
            type="button"
            onClick={scrollToBottom}
            aria-label="Scroll to latest message"
            className="absolute right-1/2 bottom-28 z-20 translate-x-1/2 rounded-full border border-slate-200 bg-white p-2 text-slate-700 shadow-lg transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-[#404040] dark:bg-[#2f2f2f] dark:text-[#ececec] dark:hover:bg-[#3a3a3a]"
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        {/* Docked Bottom Composer during active conversation */}
        {!isEmptyThread && (
          <footer className="bg-gradient-to-t from-white via-white to-white/80 px-4 pt-2 pb-3 sm:px-6 dark:from-[#212121] dark:via-[#212121] dark:to-[#212121]/80">
            <Composer
              input={input}
              onInputChange={setInput}
              onSubmit={() => void handleSubmitQuery()}
              onStop={handleStop}
              isLoading={isLoading}
              settings={settings}
              onUpdateSettings={updateSettings}
              onOpenSettings={() => setSettingsOpen(true)}
              textareaRef={textareaRef}
            />
          </footer>
        )}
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
