import { Compass, Globe2, GraduationCap, Terminal, BookA, CloudSun } from 'lucide-react';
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
    label: 'Encyclopedia & Facts',
    prompt: 'Tell me about Ada Lovelace and her contributions to computing',
    category: 'Wikipedia + Wikidata',
    icon: Globe2,
  },
  {
    label: 'Scholarly Research',
    prompt: 'Recent research papers on retrieval augmented generation',
    category: 'OpenAlex + arXiv',
    icon: GraduationCap,
  },
  {
    label: 'Developer Q&A',
    prompt: 'How to handle AbortController timeouts with fetch in TypeScript',
    category: 'Stack Exchange',
    icon: Terminal,
  },
  {
    label: 'Word Definition',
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
}: {
  readonly onSelectPrompt: (prompt: string) => void;
}) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center py-6 text-center sm:py-10">
      <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-900 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-200">
        100% Client-Side · Zero Backend · Cited Open Knowledge
      </div>
      <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-100">
        Ask any question, verified across open sources
      </h2>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
        Queries run directly from your browser using CORS-enabled public APIs, ranked client-side
        with BM25 in a Web Worker, and stored privately in IndexedDB.
      </p>

      <div className="mt-4 flex flex-wrap justify-center gap-1.5">
        {ALL_SOURCE_IDS.map((id) => (
          <SourceBadge key={id} sourceId={id} />
        ))}
      </div>

      <div className="mt-8 grid w-full gap-3 text-left sm:grid-cols-2">
        {STARTER_PROMPTS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.prompt}
              type="button"
              onClick={() => onSelectPrompt(item.prompt)}
              className="group flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-sky-400 hover:bg-sky-50/40 focus-visible:outline-2 focus-visible:outline-sky-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-700 dark:hover:bg-slate-800/80"
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-sky-700 group-hover:bg-sky-100 dark:bg-slate-800 dark:text-sky-400 dark:group-hover:bg-sky-950">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 dark:text-sky-400">
                  <span>{item.label}</span>
                  <span className="text-slate-400">·</span>
                  <span className="font-normal text-slate-500 dark:text-slate-400">
                    {item.category}
                  </span>
                </div>
                <p className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                  {item.prompt}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
