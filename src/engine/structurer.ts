import nlp from 'compromise';
import { z } from 'zod';
import type {
  Citation,
  IntentType,
  RetrievedPassage,
} from '../types/knowledge';
import { tokenize } from './bm25';

export const StructuredAiOutputSchema = z.object({
  summary: z.string().min(10),
  key_points: z
    .array(
      z.object({
        claim: z.string().min(4),
        citation_indices: z.array(z.number().int().positive()).default([]),
      }),
    )
    .min(1)
    .max(6),
  comparison_rows: z
    .array(
      z.object({
        label: z.string().min(1),
        detail: z.string().min(1),
        citation_index: z.number().int().positive().optional(),
      }),
    )
    .optional(),
});

export type StructuredAiOutput = z.infer<typeof StructuredAiOutputSchema>;

export const STRUCTURED_AI_JSON_SCHEMA = JSON.stringify({
  type: 'object',
  properties: {
    summary: { type: 'string' },
    key_points: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          claim: { type: 'string' },
          citation_indices: {
            type: 'array',
            items: { type: 'integer' },
          },
        },
        required: ['claim', 'citation_indices'],
      },
    },
    comparison_rows: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          detail: { type: 'string' },
          citation_index: { type: 'integer' },
        },
        required: ['label', 'detail'],
      },
    },
  },
  required: ['summary', 'key_points'],
});

export function extractSentencesWithNlp(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const doc = nlp(cleaned);
  const rawSentences = doc.sentences().out('array') as string[];
  return rawSentences
    .map((s) => s.trim())
    .filter((s) => s.length >= 18);
}

export function extractKeyTopics(text: string): string[] {
  const doc = nlp(text);
  const entities = [
    ...(doc.people().out('array') as string[]),
    ...(doc.organizations().out('array') as string[]),
    ...(doc.places().out('array') as string[]),
  ]
    .map((item) => item.replace(/[.,;:!?]+$/g, '').trim())
    .filter((item) => item.length >= 3 && item.length <= 36);
  return Array.from(new Set(entities)).slice(0, 6);
}

interface ScoredSentence {
  readonly text: string;
  readonly tokens: readonly string[];
  readonly citationIndices: number[];
  readonly sourceName: string;
  readonly score: number;
}

function tokenJaccard(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let shared = 0;
  for (const t of setA) {
    if (setB.has(t)) shared += 1;
  }
  const union = setA.size + setB.size - shared;
  return union === 0 ? 0 : shared / union;
}

function escapeTableCell(raw: string): string {
  return raw.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
}

function formatCiteLink(cite: Citation): string {
  return `[[${cite.index}]](${cite.url} "${cite.sourceName}: ${cite.title.replace(/"/g, "'")}")`;
}

export function extractClusteredHighlights(
  query: string,
  passages: readonly RetrievedPassage[],
  citations: readonly Citation[],
  maxSentences = 6,
): ScoredSentence[] {
  const queryTokens = new Set(tokenize(query));
  const candidates: ScoredSentence[] = [];

  passages.forEach((passage, idx) => {
    const citation = citations[idx];
    if (!citation) return;
    const sentences = extractSentencesWithNlp(passage.snippet);
    const passageScore = passage.score ?? 1;

    sentences.slice(0, 4).forEach((sentence, sIdx) => {
      const tokens = tokenize(sentence);
      if (tokens.length < 3) return;
      let overlap = 0;
      for (const tok of tokens) {
        if (queryTokens.has(tok)) overlap += 1;
      }
      const positionBonus = sIdx === 0 ? 0.6 : 0;
      const score = passageScore * 0.6 + overlap * 1.4 + positionBonus;
      candidates.push({
        text: sentence,
        tokens,
        citationIndices: [citation.index],
        sourceName: passage.sourceName,
        score,
      });
    });
  });

  candidates.sort((a, b) => b.score - a.score);

  const selected: ScoredSentence[] = [];
  for (const item of candidates) {
    const duplicate = selected.find(
      (existing) => tokenJaccard(existing.tokens, item.tokens) >= 0.65,
    );
    if (duplicate) {
      for (const cIdx of item.citationIndices) {
        if (!duplicate.citationIndices.includes(cIdx)) {
          duplicate.citationIndices.push(cIdx);
        }
      }
      continue;
    }
    selected.push({
      ...item,
      citationIndices: [...item.citationIndices],
    });
    if (selected.length >= maxSentences) break;
  }

  return selected;
}

export function buildComparisonTable(
  intent: IntentType,
  passages: readonly RetrievedPassage[],
  citations: readonly Citation[],
): string | null {
  const academicPassages = passages
    .map((p, i) => ({ passage: p, cite: citations[i] }))
    .filter(
      ({ passage }) =>
        passage.sourceId === 'openalex' ||
        passage.sourceId === 'crossref' ||
        passage.sourceId === 'arxiv',
    );

  if (
    (intent === 'academic' || academicPassages.length >= 2) &&
    academicPassages.length >= 2
  ) {
    const rows = academicPassages.slice(0, 5).map(({ passage, cite }) => {
      const year = passage.metadata?.year ?? passage.publishedAt?.slice(0, 4) ?? '—';
      const cites =
        typeof passage.metadata?.citations === 'number'
          ? passage.metadata.citations.toLocaleString('en-US')
          : 'Preprint';
      const titleLink = `[${escapeTableCell(passage.title.slice(0, 68))}](${passage.url})`;
      return `| ${titleLink} | ${year} | ${cites} | ${passage.sourceName} ${cite ? formatCiteLink(cite) : ''} |`;
    });

    return [
      '### Research Comparison',
      '| Paper | Year | Citations | Source |',
      '| :--- | :---: | :---: | :--- |',
      ...rows,
    ].join('\n');
  }

  const bookPassages = passages
    .map((p, i) => ({ passage: p, cite: citations[i] }))
    .filter(
      ({ passage }) =>
        passage.sourceId === 'openlibrary' ||
        passage.sourceId === 'gutendex' ||
        passage.sourceId === 'wikibooks',
    );

  if (bookPassages.length >= 2) {
    const rows = bookPassages.slice(0, 5).map(({ passage, cite }) => {
      const author = String(passage.metadata?.author ?? '—');
      const year = String(passage.metadata?.year ?? passage.publishedAt ?? '—');
      const titleLink = `[${escapeTableCell(passage.title.slice(0, 60))}](${passage.url})`;
      return `| ${titleLink} | ${escapeTableCell(author)} | ${year} | ${passage.sourceName} ${cite ? formatCiteLink(cite) : ''} |`;
    });

    return [
      '### Book & Textbook Index',
      '| Title | Author(s) | Year | Source |',
      '| :--- | :--- | :---: | :--- |',
      ...rows,
    ].join('\n');
  }

  const metricPassages = passages
    .map((p, i) => ({ passage: p, cite: citations[i] }))
    .filter(
      ({ passage }) =>
        passage.sourceId === 'worldbank' || passage.sourceId === 'wikidata',
    );

  if ((intent === 'economics' || intent === 'entity') && metricPassages.length >= 1) {
    const rows = metricPassages.slice(0, 4).map(({ passage, cite }) => {
      const value = passage.metadata?.value
        ? `${passage.metadata.value} (${passage.metadata.year ?? 'latest'})`
        : escapeTableCell(passage.snippet.slice(0, 120));
      return `| ${escapeTableCell(passage.title)} | ${escapeTableCell(String(value))} | ${passage.sourceName} ${cite ? formatCiteLink(cite) : ''} |`;
    });

    return [
      '### Structured Facts & Indicators',
      '| Entity / Indicator | Key Details | Source |',
      '| :--- | :--- | :--- |',
      ...rows,
    ].join('\n');
  }

  const techOrNews = passages
    .map((p, i) => ({ passage: p, cite: citations[i] }))
    .filter(
      ({ passage }) =>
        passage.sourceId === 'stackexchange' ||
        passage.sourceId === 'hackernews' ||
        passage.sourceId === 'spaceflight' ||
        passage.sourceId === 'wikinews',
    );

  if ((intent === 'developer' || intent === 'news') && techOrNews.length >= 2) {
    const rows = techOrNews.slice(0, 5).map(({ passage, cite }) => {
      const signal =
        typeof passage.metadata?.points === 'number'
          ? `${passage.metadata.points} pts · ${passage.metadata.comments ?? 0} comments`
          : typeof passage.metadata?.score === 'number'
            ? `Score ${passage.metadata.score} · ${passage.metadata.answers ?? 0} answers`
            : String(passage.metadata?.date ?? passage.publishedAt ?? 'Recent');
      const titleLink = `[${escapeTableCell(passage.title.slice(0, 66))}](${passage.url})`;
      return `| ${titleLink} | ${signal} | ${passage.sourceName} ${cite ? formatCiteLink(cite) : ''} |`;
    });

    return [
      intent === 'developer' ? '### Community Threads & Articles' : '### Recent Coverage',
      '| Title | Engagement / Date | Source |',
      '| :--- | :--- | :--- |',
      ...rows,
    ].join('\n');
  }

  return null;
}

export function formatStructuredAiJsonToMarkdown(
  data: StructuredAiOutput,
  citations: readonly Citation[],
): string {
  const citeByIdx = new Map<number, Citation>();
  for (const cite of citations) {
    citeByIdx.set(cite.index, cite);
  }

  const renderCiteList = (indices: readonly number[]): string => {
    return indices
      .map((n) => citeByIdx.get(n))
      .filter((c): c is Citation => Boolean(c))
      .map(formatCiteLink)
      .join(' ');
  };

  const lines: string[] = ['### Summary', data.summary.trim(), '', '### Key Findings'];
  for (const pt of data.key_points) {
    const cites = renderCiteList(pt.citation_indices);
    lines.push(`- ${pt.claim.trim()}${cites ? ` ${cites}` : ''}`);
  }

  if (data.comparison_rows && data.comparison_rows.length > 0) {
    lines.push('', '### Comparison Overview', '| Item | Details | Source |', '| :--- | :--- | :--- |');
    for (const row of data.comparison_rows) {
      const cite = row.citation_index ? citeByIdx.get(row.citation_index) : undefined;
      lines.push(
        `| ${escapeTableCell(row.label)} | ${escapeTableCell(row.detail)} | ${cite ? formatCiteLink(cite) : '—'} |`,
      );
    }
  }

  return lines.join('\n');
}
