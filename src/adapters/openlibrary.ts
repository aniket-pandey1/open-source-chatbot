import type { RetrievedPassage } from '../types/knowledge';
import { fetchJson } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

interface OpenLibraryDoc {
  readonly key?: string;
  readonly title?: string;
  readonly author_name?: readonly string[];
  readonly first_publish_year?: number;
  readonly edition_count?: number;
  readonly subject?: readonly string[];
}

interface OpenLibraryResponse {
  readonly docs?: readonly OpenLibraryDoc[];
}

function cleanBookQuery(raw: string): string {
  return (
    raw
      .replace(
        /^(?:books?\s+(?:about|on|by)|find\s+books?\s+(?:about|on|by)|recommend\s+books?\s+(?:about|on))\s+/i,
        '',
      )
      .trim() || raw
  );
}

export const openlibraryAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.openlibrary,
  async search(query, context) {
    const params = new URLSearchParams({
      q: cleanBookQuery(query),
      limit: '4',
      fields: 'key,title,author_name,first_publish_year,subject,edition_count',
    });

    const data = await fetchJson<OpenLibraryResponse>(
      `https://openlibrary.org/search.json?${params.toString()}`,
      { timeoutMs: context.timeoutMs, signal: context.signal },
    );

    const passages: RetrievedPassage[] = [];
    for (const doc of data?.docs ?? []) {
      const title = doc.title?.trim();
      if (!title || !doc.key) continue;

      const authors = (doc.author_name ?? []).slice(0, 3).join(', ');
      const subjects = (doc.subject ?? []).slice(0, 4).join(', ');
      const parts = [
        authors ? `By ${authors}` : '',
        doc.first_publish_year ? `First published ${doc.first_publish_year}` : '',
        typeof doc.edition_count === 'number'
          ? `${doc.edition_count} editions`
          : '',
        subjects ? `Subjects: ${subjects}` : '',
      ].filter(Boolean);

      passages.push({
        id: `openlibrary:${doc.key}`,
        sourceId: 'openlibrary',
        sourceName: SOURCE_CATALOG.openlibrary.name,
        title,
        snippet:
          parts.join(' • ') || 'Book record cataloged in Open Library.',
        url: `https://openlibrary.org${doc.key}`,
        license: SOURCE_CATALOG.openlibrary.license,
        publishedAt: doc.first_publish_year
          ? String(doc.first_publish_year)
          : undefined,
        metadata: {
          ...(authors ? { author: authors } : {}),
          ...(doc.first_publish_year ? { year: doc.first_publish_year } : {}),
        },
      });
    }

    return passages;
  },
};
