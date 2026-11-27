import {
  ArrowUp,
  Check,
  ChevronDown,
  Globe2,
  Layers,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SOURCE_CATALOG, SOURCE_PRESETS } from '../adapters/registry';
import { ALL_SOURCE_IDS } from '../storage/db';
import type { SourceId, UserSettings } from '../types/knowledge';

interface ComposerProps {
  readonly input: string;
  readonly onInputChange: (value: string) => void;
  readonly onSubmit: () => void;
  readonly onStop: () => void;
  readonly isLoading: boolean;
  readonly settings: UserSettings;
  readonly onUpdateSettings: (next: UserSettings) => void;
  readonly onOpenSettings: () => void;
  readonly centered?: boolean;
  readonly textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
}

function formatSourceSummary(settings: UserSettings): string {
  const count = settings.enabledSources.length;
  if (count === 0) return 'No source selected';
  if (count === ALL_SOURCE_IDS.length) {
    return settings.routingMode === 'all_enabled'
      ? `All ${ALL_SOURCE_IDS.length} sources`
      : `Smart (All ${ALL_SOURCE_IDS.length})`;
  }
  if (count === 1) {
    const id = settings.enabledSources[0]!;
    return `${SOURCE_CATALOG[id].name} only`;
  }
  if (count === 2) {
    const [a, b] = settings.enabledSources;
    return `${SOURCE_CATALOG[a!].name} + ${SOURCE_CATALOG[b!].name}`;
  }
  return `${count} sources selected`;
}

export function Composer({
  input,
  onInputChange,
  onSubmit,
  onStop,
  isLoading,
  settings,
  onUpdateSettings,
  onOpenSettings,
  centered = false,
  textareaRef,
}: ComposerProps) {
  const [sourceMenuOpen, setSourceMenuOpen] = useState(false);
  const [sourceFilter, setSourceFilter] = useState('');
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sourceMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setSourceMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSourceMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [sourceMenuOpen]);

  const filteredSources = useMemo(() => {
    const q = sourceFilter.trim().toLowerCase();
    if (!q) return ALL_SOURCE_IDS;
    return ALL_SOURCE_IDS.filter((id) => {
      const meta = SOURCE_CATALOG[id];
      return (
        meta.name.toLowerCase().includes(q) ||
        meta.description.toLowerCase().includes(q) ||
        meta.category.toLowerCase().includes(q)
      );
    });
  }, [sourceFilter]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (settings.enabledSources.length > 0) {
        onSubmit();
      }
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onInputChange(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 176)}px`;
  };

  const selectAllSources = (routingMode: 'all_enabled' | 'auto') => {
    onUpdateSettings({
      ...settings,
      enabledSources: [...ALL_SOURCE_IDS],
      routingMode,
    });
    setSourceMenuOpen(false);
  };

  const selectSingleSource = (id: SourceId) => {
    onUpdateSettings({
      ...settings,
      enabledSources: [id],
      routingMode: 'all_enabled',
    });
    setSourceMenuOpen(false);
  };

  const toggleSingleSource = (id: SourceId) => {
    const exists = settings.enabledSources.includes(id);
    const next = exists
      ? settings.enabledSources.filter((s) => s !== id)
      : [...settings.enabledSources, id];
    onUpdateSettings({
      ...settings,
      enabledSources: next,
      routingMode: next.length === ALL_SOURCE_IDS.length ? settings.routingMode : 'all_enabled',
    });
  };

  const applyPreset = (sources: readonly SourceId[]) => {
    onUpdateSettings({
      ...settings,
      enabledSources: [...sources],
      routingMode: 'all_enabled',
    });
    setSourceMenuOpen(false);
  };

  const isUsingAllSources =
    settings.enabledSources.length === ALL_SOURCE_IDS.length &&
    settings.routingMode === 'all_enabled';
  const isSmartAutoAll =
    settings.enabledSources.length === ALL_SOURCE_IDS.length &&
    settings.routingMode === 'auto';
  const summaryLabel = formatSourceSummary(settings);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (settings.enabledSources.length > 0) {
          onSubmit();
        }
      }}
      className={`w-full ${centered ? 'max-w-2xl' : 'mx-auto max-w-3xl'}`}
    >
      <div className="relative rounded-[26px] border border-slate-200/90 bg-white px-3.5 pt-3 pb-2.5 shadow-[0_4px_24px_rgba(15,23,42,0.06)] transition focus-within:border-slate-300 focus-within:shadow-[0_6px_28px_rgba(15,23,42,0.1)] dark:border-[#3c3c3c] dark:bg-[#2f2f2f] dark:shadow-[0_4px_24px_rgba(0,0,0,0.28)] dark:focus-within:border-[#555555]">
        <textarea
          id="chat-composer"
          ref={textareaRef}
          rows={centered ? 2 : 1}
          value={input}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder="Ask anything across 19 open sources (Wikipedia, OpenAlex, Crossref, World Bank, Open Library…)"
          aria-label="Ask a question"
          className="max-h-44 min-h-[40px] w-full resize-none bg-transparent px-1.5 py-1 text-[15px] leading-relaxed text-slate-900 placeholder-slate-400 focus:outline-none dark:text-[#ececec] dark:placeholder-[#9b9b9b]"
        />

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" ref={menuRef}>
            <div className="relative">
              <button
                type="button"
                onClick={() => setSourceMenuOpen((prev) => !prev)}
                aria-expanded={sourceMenuOpen}
                aria-haspopup="dialog"
                aria-label="Choose which knowledge sources answer"
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-sky-600 ${
                  settings.enabledSources.length === 0
                    ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#454545] dark:bg-[#383838] dark:text-[#e2e2e2] dark:hover:bg-[#424242]'
                }`}
              >
                <Globe2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>{summaryLabel}</span>
                <ChevronDown className="h-3 w-3 opacity-70" aria-hidden="true" />
              </button>

              {sourceMenuOpen && (
                <div
                  role="dialog"
                  aria-label="Select which source answers"
                  className={`absolute left-0 z-40 w-[330px] sm:w-[390px] rounded-2xl border border-slate-200 bg-white p-2.5 shadow-2xl dark:border-[#444] dark:bg-[#262626] ${
                    centered ? 'top-full mt-2' : 'bottom-full mb-2'
                  }`}
                >
                  <div className="mb-2 px-1 text-[11px] font-semibold tracking-wide text-slate-400 uppercase dark:text-[#9a9a9a]">
                    Choose which source(s) should answer
                  </div>

                  {/* Primary Modes: Use All Sources vs Smart Auto */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => selectAllSources('all_enabled')}
                      className={`flex items-start gap-2 rounded-xl border p-2 text-left transition ${
                        isUsingAllSources
                          ? 'border-sky-500 bg-sky-50/70 dark:border-sky-500 dark:bg-sky-950/40'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-[#3c3c3c] dark:hover:bg-[#303030]'
                      }`}
                    >
                      <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 text-xs font-semibold text-slate-900 dark:text-[#ececec]">
                          <span>Use All {ALL_SOURCE_IDS.length}</span>
                          {isUsingAllSources && (
                            <Check className="h-3 w-3 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-[#a0a0a0]">
                          Query every source
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => selectAllSources('auto')}
                      className={`flex items-start gap-2 rounded-xl border p-2 text-left transition ${
                        isSmartAutoAll
                          ? 'border-sky-500 bg-sky-50/70 dark:border-sky-500 dark:bg-sky-950/40'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-[#3c3c3c] dark:hover:bg-[#303030]'
                      }`}
                    >
                      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 text-xs font-semibold text-slate-900 dark:text-[#ececec]">
                          <span>Smart Auto</span>
                          {isSmartAutoAll && (
                            <Check className="h-3 w-3 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-[#a0a0a0]">
                          Best 1–3 per topic
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* Quick Category Presets */}
                  <div className="mt-2 flex flex-wrap gap-1 px-0.5">
                    {SOURCE_PRESETS.filter((p) => p.id !== 'all').map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.sources)}
                        className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 transition hover:border-sky-400 hover:bg-sky-50 dark:border-[#3d3d3d] dark:bg-[#323232] dark:text-[#d4d4d4] dark:hover:border-sky-500"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  {/* Quick filter */}
                  <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-[#3a3a3a] dark:bg-[#1f1f1f]">
                    <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <input
                      type="search"
                      value={sourceFilter}
                      onChange={(e) => setSourceFilter(e.target.value)}
                      placeholder="Filter 19 sources…"
                      aria-label="Filter knowledge sources"
                      className="w-full bg-transparent text-xs text-slate-800 placeholder-slate-400 focus:outline-none dark:text-[#ececec] dark:placeholder-[#888]"
                    />
                  </div>

                  {/* Individual Source Picker */}
                  <div className="mt-2 max-h-56 space-y-1 overflow-y-auto border-t border-slate-100 pt-2 dark:border-[#383838]">
                    {filteredSources.map((id) => {
                      const meta = SOURCE_CATALOG[id];
                      const checked = settings.enabledSources.includes(id);
                      const isOnlyThis =
                        checked && settings.enabledSources.length === 1;
                      return (
                        <div
                          key={id}
                          className={`group flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 transition ${
                            checked
                              ? 'bg-slate-50 dark:bg-[#303030]'
                              : 'hover:bg-slate-50 dark:hover:bg-[#2d2d2d]'
                          }`}
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSingleSource(id)}
                              className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-slate-800 dark:text-[#ececec]">
                                {meta.name}
                              </div>
                              <div className="truncate text-[10px] text-slate-500 dark:text-[#9a9a9a]">
                                {meta.description}
                              </div>
                            </div>
                          </label>
                          <button
                            type="button"
                            onClick={() => selectSingleSource(id)}
                            aria-label={`Use only ${meta.name}`}
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                              isOnlyThis
                                ? 'bg-sky-600 text-white'
                                : 'bg-slate-200/80 text-slate-700 hover:bg-sky-600 hover:text-white dark:bg-[#3d3d3d] dark:text-[#d4d4d4] dark:hover:bg-sky-600 dark:hover:text-white'
                            }`}
                          >
                            {isOnlyThis ? 'Selected' : 'Only'}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 dark:border-[#383838]">
                    <button
                      type="button"
                      onClick={() => {
                        setSourceMenuOpen(false);
                        onOpenSettings();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:text-[#b8b8b8] dark:hover:bg-[#333]"
                    >
                      <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                      Engine & Cache Settings
                    </button>
                    <button
                      type="button"
                      onClick={() => setSourceMenuOpen(false)}
                      className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700 dark:bg-[#ececec] dark:text-[#171717]"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>

            {!isUsingAllSources ? (
              <button
                type="button"
                onClick={() => selectAllSources('all_enabled')}
                title={`Query all ${ALL_SOURCE_IDS.length} knowledge sources for the next question`}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-sky-400 hover:bg-sky-50 hover:text-sky-800 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-[#454545] dark:bg-[#383838] dark:text-[#d4d4d4] dark:hover:border-sky-500 dark:hover:text-sky-300"
              >
                <Layers className="h-3 w-3" aria-hidden="true" />
                <span>Use all sources</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => selectAllSources('auto')}
                title="Switch back to Smart Auto-Route (top 1–3 relevant APIs)"
                className="inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 transition hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-900/50"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>All {ALL_SOURCE_IDS.length} active</span>
              </button>
            )}
          </div>

          {isLoading ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop request"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white transition hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:bg-[#ececec] dark:text-[#171717] dark:hover:bg-white"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim() || settings.enabledSources.length === 0}
              aria-label="Send message"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:bg-[#ececec] dark:text-[#171717] dark:hover:bg-white"
            >
              <ArrowUp className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {(!centered || settings.enabledSources.length === 0) && (
        <div className="mt-1.5 flex items-center justify-between px-2 text-[11px] text-slate-400 dark:text-[#8e8e8e]">
          <span>
            {settings.enabledSources.length === 0
              ? 'Select at least one source above to send a question'
              : 'Enter to send · Shift+Enter for new line'}
          </span>
          <span>Open-source live answers · Structured synthesis + citations</span>
        </div>
      )}
    </form>
  );
}
