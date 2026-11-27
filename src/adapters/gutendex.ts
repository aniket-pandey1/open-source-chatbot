import type { RetrievedPassage } from '../types/knowledge';
import { fetchJson } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

interface GutendexBook {
  readonly id: number;
  readonly title: string;
  readonly authors?: ReadonlyArray<{
    readonly name: string;
    readonly birth_year?: number | null;
    readonly death_year?: number | null;
  }>;
  readonly subjects?: readonly string[];
  readonly bookshelves?: readonly string[];
  readonly download_count?: number;
  readonly formats?: Readonly<Record<string, string>>;
}

interface GutendexResponse {
  readonly results?: readonly GutendexBook[];
}

export const gutendexAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.gutendex,
  async search(query, context) {
    const cleaned =
      query
        .replace(
          /\b(project\s+gutenberg|gutenberg|ebook|ebooks|public\s+domain\s+book)\b/gi,
          ' ',
        )
        .replace(/\s+/g, ' ')
        .trim() || query;

    const params = new URLSearchParams({
      search: cleaned,
    });

    const data = await fetchJson<GutendexResponse>(
      `https://gutendex.com/books/?${params.toString()}`,
      { timeoutMs: context.timeoutMs, signal: context.signal },
    );

    const passages: RetrievedPassage[] = [];
    for (const book of (data?.results ?? []).slice(0, 4)) {
      const authors = (book.authors ?? [])
        .map((a) => a.name)
        .slice(0, 2)
        .join(', ');
      const topics = (book.subjects ?? []).slice(0, 3).join('; ');
      const snippet = [
        authors ? `Author: ${authors}` : '',
        typeof book.download_count === 'number'
          ? `${book.download_count.toLocaleString('en-US')} downloads`
          : '',
        topics ? `Topics: ${topics}` : '',
      ]
        .filter(Boolean)
        .join(' • ');

      const url =
        book.formats?.['text/html'] ??
        `https://www.gutenberg.org/ebooks/${book.id}`;

      passages.push({
        id: `gutendex:${book.id}`,
        sourceId: 'gutendex',
        sourceName: SOURCE_CATALOG.gutendex.name,
        title: book.title,
        snippet: snippet || 'Public-domain classic eBook in Project Gutenberg.',
        url,
        license: SOURCE_CATALOG.gutendex.license,
        metadata: {
          ...(authors ? { author: authors } : {}),
          ...(typeof book.download_count === 'number'
            ? { downloads: book.download_count }
            : {}),
        },
      });
    }

    return passages;
  },
};
