import {
  BookA,
  CloudSun,
  Compass,
  Globe2,
  GraduationCap,
  Terminal,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { ALL_SOURCE_IDS } from '../storage/db';
import { SourceBadge } from './SourceBadge';

interface StarterPrompt {
  readonly label: string;
  readonly prompt: string;
  readonly category: string;
  readonly icon: typeof Globe2;
}

const STARTER_PROMPTS: readonly StarterPrompt[] = [
  {
    label: 'Encyclopedia',
    prompt: 'Tell me about Ada Lovelace and her contributions to computing',
    category: 'Wikipedia + Wikidata',
    icon: Globe2,
  },
  {
    label: 'Scholarly Research',
    prompt: 'Research papers on retrieval augmented generation',
    category: 'OpenAlex + arXiv',
    icon: GraduationCap,
  },
  {
    label: 'Developer Q&A',
    prompt: 'How to handle AbortController timeouts in TypeScript',
    category: 'Stack Exchange',
    icon: Terminal,
  },
  {
    label: 'Dictionary',
    prompt: 'Define serendipity',
    category: 'Free Dictionary',
    icon: BookA,
  },
  {
    label: 'Live Weather',
    prompt: 'What is the weather forecast in Tokyo today?',
    category: 'Open-Meteo',
    icon: CloudSun,
  },
  {
    label: 'Travel Guide',
    prompt: 'Travel guide to Kyoto attractions and transit',
    category: 'Wikivoyage',
    icon: Compass,
  },
];

export function WelcomeScreen({
  onSelectPrompt,
  composerSlot,
}: {
  readonly onSelectPrompt: (prompt: string) => void;
  readonly composerSlot: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-full max-w-3xl flex-col items-center justify-center py-8 text-center">
      <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 dark:border-[#383838] dark:bg-[#2a2a2a] dark:text-[#cccccc]">
        <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
        100% Browser-Native · Zero Backend · Cited Open Knowledge
      </div>

      <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-[32px] dark:text-[#ececec]">
        What would you like to explore?
      </h2>

      <p className="mt-2 max-w-lg text-sm text-slate-500 dark:text-[#a0a0a0]">
        Parallel search across 9 open-knowledge sources, ranked locally via BM25 with clickable
        citations.
      </p>

      {/* Centered ChatGPT-style Composer */}
      <div className="mt-6 flex w-full justify-center">{composerSlot}</div>

      {/* Starter Prompt Pills */}
      <div className="mt-5 grid w-full max-w-2xl gap-2 text-left sm:grid-cols-2 lg:grid-cols-3">
        {STARTER_PROMPTS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.prompt}
              type="button"
              onClick={() => onSelectPrompt(item.prompt)}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-3 text-left transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-[#333] dark:bg-[#262626] dark:hover:border-[#4c4c4c] dark:hover:bg-[#2f2f2f]"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-[#d4d4d4]">
                <Icon className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>{item.label}</span>
              </div>
              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 group-hover:text-slate-900 dark:text-[#a8a8a8] dark:group-hover:text-[#ececec]">
                {item.prompt}
              </p>
            </button>
          );
        })}
      </div>

      <div className="mt-6 flex flex-wrap justify-center gap-1.5 opacity-90">
        {ALL_SOURCE_IDS.map((id) => (
          <SourceBadge key={id} sourceId={id} />
        ))}
      </div>
    </div>
  );
}
