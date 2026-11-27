import type { RetrievedPassage } from '../types/knowledge';
import { fetchJson } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

interface DictionaryDefinition {
  readonly definition: string;
  readonly example?: string;
  readonly synonyms?: readonly string[];
}

interface DictionaryMeaning {
  readonly partOfSpeech: string;
  readonly definitions: readonly DictionaryDefinition[];
  readonly synonyms?: readonly string[];
}

interface DictionaryEntry {
  readonly word: string;
  readonly phonetic?: string;
  readonly phonetics?: ReadonlyArray<{ readonly text?: string }>;
  readonly meanings: readonly DictionaryMeaning[];
  readonly sourceUrls?: readonly string[];
}

export function extractTargetWord(rawQuery: string): string {
  const cleaned = rawQuery
    .toLowerCase()
    .replace(
      /^(?:please\s+)?(?:define|definition\s+of|meaning\s+of|synonyms?\s+(?:of|for)|etymology\s+of|what\s+does|what\s+is\s+the\s+(?:definition|meaning)\s+of)\s+/i,
      '',
    )
    .replace(/\bmean\b[?.!]*$/i, '')
    .replace(/["'`?!.,:;()]/g, ' ')
    .trim();

  const words = cleaned.split(/\s+/).filter(Boolean);
  return words[0] ?? rawQuery.trim();
}

export const dictionaryAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.dictionary,
  async search(query, context) {
    const word = extractTargetWord(query);
    if (!word) return [];

    const entries = await fetchJson<readonly DictionaryEntry[]>(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
      { timeoutMs: context.timeoutMs, signal: context.signal, allow404: true },
    );

    if (!entries || entries.length === 0) {
      return [];
    }

    const passages: RetrievedPassage[] = [];
    for (const [idx, entry] of entries.slice(0, 2).entries()) {
      const phonetic =
        entry.phonetic ??
        entry.phonetics?.find((p) => Boolean(p.text))?.text ??
        '';

      const meaningLines: string[] = [];
      const synonymSet = new Set<string>();

      for (const meaning of entry.meanings.slice(0, 3)) {
        for (const s of meaning.synonyms ?? []) synonymSet.add(s);
        const defs = meaning.definitions.slice(0, 2).map((d) => {
          for (const s of d.synonyms ?? []) synonymSet.add(s);
          return d.example ? `${d.definition} (e.g., "${d.example}")` : d.definition;
        });
        if (defs.length > 0) {
          meaningLines.push(`[${meaning.partOfSpeech}] ${defs.join(' ')}`);
        }
      }

      if (meaningLines.length === 0) continue;

      const synonyms = Array.from(synonymSet).slice(0, 5);
      const snippet = [
        phonetic ? `Pronunciation: ${phonetic}.` : '',
        meaningLines.join(' '),
        synonyms.length > 0 ? `Synonyms: ${synonyms.join(', ')}.` : '',
      ]
        .filter(Boolean)
        .join(' ');

      const url =
        entry.sourceUrls?.[0] ??
        `https://en.wiktionary.org/wiki/${encodeURIComponent(entry.word)}`;

      passages.push({
        id: `dictionary:${entry.word}:${idx}`,
        sourceId: 'dictionary',
        sourceName: SOURCE_CATALOG.dictionary.name,
        title: `${entry.word}${phonetic ? ` (${phonetic})` : ''}`,
        snippet,
        url,
        license: SOURCE_CATALOG.dictionary.license,
        metadata: {
          word: entry.word,
          ...(phonetic ? { phonetic } : {}),
        },
      });
    }

    return passages;
  },
};
