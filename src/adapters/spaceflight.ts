import { tokenize } from '../engine/bm25';
import type { RetrievedPassage } from '../types/knowledge';
import { fetchJson } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

interface SpaceflightArticle {
  readonly id: number;
  readonly title: string;
  readonly url: string;
  readonly news_site?: string;
  readonly summary?: string;
  readonly published_at?: string;
}

interface SpaceflightResponse {
  readonly results?: readonly SpaceflightArticle[];
}

const NEWS_FILLER = new Set(['latest', 'recent', 'breaking', 'news', 'update', 'updates', 'launch']);

export const spaceflightAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.spaceflight,
  async search(query, context) {
    const tokens = tokenize(query).filter((t) => !NEWS_FILLER.has(t));
    const focused = tokens.slice(0, 3).join(' ') || query;

    let data = await fetchJson<SpaceflightResponse>(
      `https://api.spaceflightnewsapi.net/v4/articles/?${new URLSearchParams({
        search: focused,
        limit: '4',
      }).toString()}`,
      { timeoutMs: context.timeoutMs, signal: context.signal },
    );

    if ((!data?.results || data.results.length === 0) && tokens.length > 1) {
      data = await fetchJson<SpaceflightResponse>(
        `https://api.spaceflightnewsapi.net/v4/articles/?${new URLSearchParams({
          search: tokens[0]!,
          limit: '4',
        }).toString()}`,
        { timeoutMs: context.timeoutMs, signal: context.signal },
      );
    }

    const passages: RetrievedPassage[] = [];
    for (const article of data?.results ?? []) {
      if (!article.title || !article.url) continue;
      const date = article.published_at ? article.published_at.slice(0, 10) : '';
      const prefix = [article.news_site, date].filter(Boolean).join(' • ');
      const body = article.summary?.trim() ?? '';
      const snippet = prefix && body ? `${prefix} — ${body}` : body || prefix;

      passages.push({
        id: `spaceflight:${article.id}`,
        sourceId: 'spaceflight',
        sourceName: SOURCE_CATALOG.spaceflight.name,
        title: article.title,
        snippet,
        url: article.url,
        license: SOURCE_CATALOG.spaceflight.license,
        publishedAt: date || undefined,
        metadata: {
          ...(article.news_site ? { publisher: article.news_site } : {}),
          ...(date ? { date } : {}),
        },
      });
    }

    return passages;
  },
};
