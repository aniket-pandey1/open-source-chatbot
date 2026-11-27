import { Cpu, Database, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CATEGORY_LABELS,
  SOURCE_CATALOG,
  SOURCE_PRESETS,
} from '../adapters/registry';
import { detectChromeBuiltInAi } from '../engine/chromeAi';
import { ALL_SOURCE_IDS, clearAllCache, getCacheCount } from '../storage/db';
import type {
  AiEnginePreference,
  RoutingMode,
  SourceCategory,
  SourceId,
  SynthesisMode,
  ThemePreference,
  UserSettings,
} from '../types/knowledge';
import { detectWebGpuSupport } from '../workers/workerClient';

interface SettingsModalProps {
  readonly open: boolean;
  readonly settings: UserSettings;
  readonly onChange: (next: UserSettings) => void;
  readonly onClose: () => void;
}

const AI_MODEL_OPTIONS: ReadonlyArray<{
  readonly id: string;
  readonly label: string;
}> = [
  {
    id: 'HuggingFaceTB/SmolLM2-135M-Instruct',
    label: 'SmolLM2-135M Instruct (Transformers.js · Fastest)',
  },
  {
    id: 'HuggingFaceTB/SmolLM2-360M-Instruct',
    label: 'SmolLM2-360M Instruct (Transformers.js · Balanced)',
  },
  {
    id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC',
    label: 'Llama-3.2-1B Instruct (WebLLM WebGPU JSON)',
  },
];

const AI_ENGINE_OPTIONS: ReadonlyArray<{
  readonly id: AiEnginePreference;
  readonly label: string;
}> = [
  { id: 'auto', label: 'Auto (Chrome AI if ready → Transformers.js)' },
  { id: 'webllm', label: 'WebLLM Structured JSON Schema (WebGPU)' },
  { id: 'transformers', label: 'Transformers.js (WebGPU / WASM)' },
  { id: 'chrome', label: 'Chrome Built-in AI (Gemini Nano)' },
];

export function SettingsModal({
  open,
  settings,
  onChange,
  onClose,
}: SettingsModalProps) {
  const [cacheCount, setCacheCount] = useState<number>(0);
  const [webGpuReady, setWebGpuReady] = useState<boolean | null>(null);
  const [chromeAiReady, setChromeAiReady] = useState<boolean | null>(null);
  const [cacheClearedMsg, setCacheClearedMsg] = useState(false);

  useEffect(() => {
    if (!open) return;
    void getCacheCount().then(setCacheCount);
    void detectWebGpuSupport().then(setWebGpuReady);
    void detectChromeBuiltInAi().then(setChromeAiReady);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const sourcesByCategory = useMemo(() => {
    const groups = new Map<SourceCategory, SourceId[]>();
    for (const id of ALL_SOURCE_IDS) {
      const cat = SOURCE_CATALOG[id].category;
      const list = groups.get(cat) ?? [];
      list.push(id);
      groups.set(cat, list);
    }
    return Array.from(groups.entries());
  }, []);

  if (!open) return null;

  const toggleSource = (id: SourceId) => {
    const exists = settings.enabledSources.includes(id);
    const next = exists
      ? settings.enabledSources.filter((s) => s !== id)
      : [...settings.enabledSources, id];
    onChange({ ...settings, enabledSources: next });
  };

  const applyPreset = (sources: readonly SourceId[]) => {
    onChange({ ...settings, enabledSources: [...sources] });
  };

  const handleClearCache = async () => {
    await clearAllCache();
    setCacheCount(0);
    setCacheClearedMsg(true);
    setTimeout(() => setCacheClearedMsg(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-[#363636] dark:bg-[#212121]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#333]">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-sky-700 dark:text-sky-400" aria-hidden="true" />
            <h2
              id="settings-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              Source Controls & Engine Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* Presets & Source Toggles */}
          <section aria-labelledby="sources-heading">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3
                id="sources-heading"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Open-Knowledge Sources ({settings.enabledSources.length}/{ALL_SOURCE_IDS.length} active)
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {SOURCE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.sources)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-sky-50 hover:text-sky-800 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              {sourcesByCategory.map(([category, ids]) => (
                <div key={category}>
                  <h4 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-[#9c9c9c]">
                    {CATEGORY_LABELS[category]}
                  </h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {ids.map((id) => {
                      const meta = SOURCE_CATALOG[id];
                      const checked = settings.enabledSources.includes(id);
                      return (
                        <label
                          key={id}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition ${
                            checked
                              ? 'border-sky-300 bg-sky-50/60 dark:border-sky-800 dark:bg-sky-950/30'
                              : 'border-slate-200 bg-white dark:border-[#333] dark:bg-[#1a1a1a]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSource(id)}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-600"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {meta.name}
                              </span>
                              <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-[#2d2d2d] dark:text-slate-300">
                                {meta.license}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                              {meta.description}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Routing & Synthesis */}
          <section className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-3.5 dark:border-[#343434]">
              <h3 className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                Query Routing Mode
              </h3>
              <div className="space-y-2 text-xs">
                {(
                  [
                    {
                      value: 'auto',
                      label: 'Smart Auto-Route (Top 1–3 APIs)',
                      desc: 'Classifies intent and fans out to the most relevant sources.',
                    },
                    {
                      value: 'all_enabled',
                      label: 'Query All Enabled Sources',
                      desc: 'Queries every checked source concurrently for broad coverage.',
                    },
                  ] as ReadonlyArray<{ value: RoutingMode; label: string; desc: string }>
                ).map((opt) => (
                  <label key={opt.value} className="flex cursor-pointer items-start gap-2">
                    <input
                      type="radio"
                      name="routingMode"
                      checked={settings.routingMode === opt.value}
                      onChange={() => onChange({ ...settings, routingMode: opt.value })}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {opt.label}
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">{opt.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 dark:border-[#343434]">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Synthesis Mode
                </h3>
                <div className="flex items-center gap-1">
                  {chromeAiReady && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
                      Chrome AI Ready
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-[#2d2d2d] dark:text-slate-300">
                    <Cpu className="h-3 w-3" aria-hidden="true" />
                    {webGpuReady === null
                      ? 'Checking…'
                      : webGpuReady
                        ? 'WebGPU Ready'
                        : 'WASM'}
                  </span>
                </div>
              </div>
              <div className="space-y-2 text-xs">
                {(
                  [
                    {
                      value: 'extractive',
                      label: 'Tier 1: Fast Structured Extractive',
                      desc: 'NLP sentence clustering + comparison tables, zero model downloads.',
                    },
                    {
                      value: 'ai',
                      label: 'Tier 2: In-Browser AI Synthesis',
                      desc: 'Uses Chrome AI, WebLLM JSON Schema, or Transformers.js locally.',
                    },
                  ] as ReadonlyArray<{ value: SynthesisMode; label: string; desc: string }>
                ).map((opt) => (
                  <label key={opt.value} className="flex cursor-pointer items-start gap-2">
                    <input
                      type="radio"
                      name="synthesisMode"
                      checked={settings.synthesisMode === opt.value}
                      onChange={() => onChange({ ...settings, synthesisMode: opt.value })}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {opt.label}
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">{opt.desc}</div>
                    </div>
                  </label>
                ))}
              </div>

              {settings.synthesisMode === 'ai' && (
                <div className="mt-3 space-y-2 border-t border-slate-100 pt-2.5 dark:border-[#343434]">
                  <div>
                    <label
                      htmlFor="ai-engine-select"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Local AI Runtime
                    </label>
                    <select
                      id="ai-engine-select"
                      value={settings.aiEngine}
                      onChange={(e) =>
                        onChange({
                          ...settings,
                          aiEngine: e.target.value as AiEnginePreference,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#444] dark:bg-[#2a2a2a] dark:text-slate-100"
                    >
                      {AI_ENGINE_OPTIONS.map((eng) => (
                        <option key={eng.id} value={eng.id}>
                          {eng.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="ai-model-select"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Quantized Local Model
                    </label>
                    <select
                      id="ai-model-select"
                      value={settings.aiModelId}
                      onChange={(e) => onChange({ ...settings, aiModelId: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#444] dark:bg-[#2a2a2a] dark:text-slate-100"
                    >
                      {AI_MODEL_OPTIONS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Timeouts, Cache & Theme */}
          <section className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 p-3.5 dark:border-[#343434]">
              <label
                htmlFor="timeout-range"
                className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100"
              >
                <span>Per-Source Timeout</span>
                <span className="text-sky-700 dark:text-sky-400">
                  {(settings.timeoutMs / 1000).toFixed(1)}s
                </span>
              </label>
              <input
                id="timeout-range"
                type="range"
                min={2000}
                max={15000}
                step={500}
                value={settings.timeoutMs}
                onChange={(e) =>
                  onChange({ ...settings, timeoutMs: Number(e.target.value) })
                }
                className="mt-2 w-full accent-sky-700"
              />
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 dark:border-[#343434]">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                <span className="inline-flex items-center gap-1">
                  <Database className="h-3.5 w-3.5" aria-hidden="true" />
                  IndexedDB Cache
                </span>
                <span>{cacheCount} items</span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <select
                  aria-label="Cache TTL"
                  value={settings.cacheTtlMs}
                  onChange={(e) =>
                    onChange({ ...settings, cacheTtlMs: Number(e.target.value) })
                  }
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-[#444] dark:bg-[#2a2a2a]"
                >
                  <option value={0}>Off</option>
                  <option value={5 * 60 * 1000}>5 min</option>
                  <option value={15 * 60 * 1000}>15 min</option>
                  <option value={60 * 60 * 1000}>1 hour</option>
                </select>
                <button
                  type="button"
                  onClick={handleClearCache}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#444] dark:text-slate-200 dark:hover:bg-[#333]"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  {cacheClearedMsg ? 'Cleared' : 'Clear'}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 dark:border-[#343434]">
              <label
                htmlFor="theme-select"
                className="block text-xs font-semibold text-slate-900 dark:text-slate-100"
              >
                Theme
              </label>
              <select
                id="theme-select"
                value={settings.theme}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    theme: e.target.value as ThemePreference,
                  })
                }
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-[#444] dark:bg-[#2a2a2a]"
              >
                <option value="system">System Default</option>
                <option value="light">Light Mode</option>
                <option value="dark">Dark Mode</option>
              </select>
            </div>
          </section>
        </div>

        <div className="flex justify-end border-t border-slate-200 px-5 py-3 dark:border-[#333]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-sky-600 dark:bg-[#ececec] dark:text-[#171717] dark:hover:bg-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
