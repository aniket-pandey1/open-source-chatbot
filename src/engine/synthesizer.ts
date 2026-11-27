import type {
  Citation,
  IntentType,
  RetrievedPassage,
  SourceFetchStatus,
} from '../types/knowledge';
import {
  buildComparisonTable,
  extractClusteredHighlights,
  extractKeyTopics,
  formatStructuredAiJsonToMarkdown,
  type StructuredAiOutput,
} from './structurer';

export function buildCitations(passages: readonly RetrievedPassage[]): Citation[] {
  return passages.map((passage, idx) => ({
    index: idx + 1,
    passageId: passage.id,
    sourceId: passage.sourceId,
    sourceName: passage.sourceName,
    title: passage.title,
    url: passage.url,
    license: passage.license,
  }));
}

function formatInlineCite(citation: Citation): string {
  return `[[${citation.index}]](${citation.url} "${citation.sourceName}: ${citation.title.replace(/"/g, "'")}")`;
}

function formatCiteNumbers(
  indices: readonly number[],
  citeByIdx: ReadonlyMap<number, Citation>,
): string {
  return indices
    .map((n) => citeByIdx.get(n))
    .filter((c): c is Citation => Boolean(c))
    .map(formatInlineCite)
    .join(' ');
}

function summarizeDiagnostics(statuses: readonly SourceFetchStatus[]): string {
  const issues = statuses.filter(
    (s) => s.status === 'timeout' || s.status === 'rate_limited' || s.status === 'error',
  );
  if (issues.length === 0) {
    return 'All queried open-knowledge sources responded without matching records for this query.';
  }
  const details = issues.map((s) => {
    if (s.status === 'rate_limited') {
      return `**${s.sourceName}** hit a rate limit${s.retryAfterSeconds ? ` (retry in ~${s.retryAfterSeconds}s)` : ''}`;
    }
    if (s.status === 'timeout') {
      return `**${s.sourceName}** timed out after ${s.latencyMs}ms`;
    }
    return `**${s.sourceName}** failed (${s.errorMessage ?? 'network error'})`;
  });
  return `Source issues encountered: ${details.join('; ')}.`;
}

/**
 * Tier 1: Structured NLP Extractive Synthesis.
 * Uses compromise sentence clustering, cross-source deduplication, and
 * intent-aware Markdown tables to produce cohesive, well-structured cited answers.
 */
export function synthesizeExtractiveAnswer(
  query: string,
  intent: IntentType,
  rankedPassages: readonly RetrievedPassage[],
  statuses: readonly SourceFetchStatus[],
): { content: string; citations: Citation[] } {
  const topPassages = rankedPassages.slice(0, 8);
  const citations = buildCitations(topPassages);

  if (topPassages.length === 0) {
    const diag = summarizeDiagnostics(statuses);
    return {
      citations: [],
      content: [
        `I could not retrieve matching open-source records for **"${query}"**.`,
        '',
        diag,
        '',
        'Try rephrasing with clearer keywords, selecting **Use All 19 Sources**, or adjusting the per-source timeout.',
      ].join('\n'),
    };
  }

  const citeByIdx = new Map<number, Citation>();
  for (const c of citations) citeByIdx.set(c.index, c);

  const lead = topPassages[0]!;
  const leadCite = citations[0]!;
  const lines: string[] = [];

  if (intent === 'weather' && lead.sourceId === 'openmeteo') {
    lines.push(`### ${lead.title}`);
    lines.push(`${lead.snippet} ${formatInlineCite(leadCite)}`);
    if (typeof lead.metadata?.dailyOutlook === 'string' && lead.metadata.dailyOutlook) {
      const rows = lead.metadata.dailyOutlook
        .split(';')
        .map((row) => row.trim())
        .filter(Boolean)
        .map((row) => {
          const [date, rest] = row.split('|').map((s) => s.trim());
          return `| ${date ?? '—'} | ${rest ?? '—'} |`;
        });
      if (rows.length > 0) {
        lines.push('', '### 3-Day Forecast', '| Date | Outlook |', '| :--- | :--- |', ...rows);
      }
    }
  } else if (
    intent === 'definition' &&
    (lead.sourceId === 'dictionary' || lead.sourceId === 'wiktionary')
  ) {
    lines.push(`### Definition: ${lead.title}`);
    lines.push(`${lead.snippet} ${formatInlineCite(leadCite)}`);
  } else if (intent === 'quotes' && lead.sourceId === 'wikiquote') {
    lines.push(`### ${lead.title}`);
    lines.push(`> ${lead.snippet} ${formatInlineCite(leadCite)}`);
  } else {
    const highlights = extractClusteredHighlights(query, topPassages, citations, 6);
    if (highlights.length > 0) {
      const leadSummary = highlights
        .slice(0, 2)
        .map((h) => `${h.text} ${formatCiteNumbers(h.citationIndices, citeByIdx)}`)
        .join(' ');
      lines.push(`### Overview`, leadSummary);

      const table = buildComparisonTable(intent, topPassages, citations);
      if (table) {
        lines.push('', table);
      }

      const remainingHighlights = highlights.slice(2);
      if (remainingHighlights.length > 0) {
        lines.push('', '### Key Findings Across Sources');
        for (const h of remainingHighlights) {
          lines.push(
            `- ${h.text} ${formatCiteNumbers(h.citationIndices, citeByIdx)}`,
          );
        }
      }
    } else {
      lines.push(`**${lead.title}** — ${lead.snippet} ${formatInlineCite(leadCite)}`);
    }
  }

  // Ensure any remaining high-ranked distinct source passages without sentence overlap are represented
  const usedUrls = new Set<string>();
  const renderedText = lines.join('\n');
  for (const cite of citations) {
    if (renderedText.includes(cite.url)) {
      usedUrls.add(cite.url);
    }
  }

  const unrepresented = topPassages
    .map((p, idx) => ({ passage: p, cite: citations[idx]! }))
    .filter(({ passage }) => !usedUrls.has(passage.url))
    .slice(0, 4);

  if (unrepresented.length > 0) {
    lines.push('', '### Additional Cited Sources');
    for (const { passage, cite } of unrepresented) {
      lines.push(
        `- **${passage.sourceName} · [${passage.title}](${passage.url})**: ${passage.snippet} ${formatInlineCite(cite)}`,
      );
    }
  }

  const topics = extractKeyTopics(topPassages.map((p) => p.snippet).join(' '));
  const licenses = Array.from(
    new Set(citations.map((c) => `${c.sourceName} (${c.license})`)),
  );
  const metaFooter: string[] = [];
  if (topics.length > 0) {
    metaFooter.push(`**Related Entities:** ${topics.join(', ')}`);
  }
  metaFooter.push(`**Open-Data Attribution:** ${licenses.join(' · ')}`);
  lines.push('', `> ${metaFooter.join('  \n> ')}`);

  return {
    content: lines.join('\n'),
    citations,
  };
}

/**
 * Wraps Tier 2 In-Browser AI generated text or validated structured JSON
 * with guaranteed clickable citations and open-data attribution.
 */
export function formatAiSynthesizedAnswer(
  aiText: string,
  rankedPassages: readonly RetrievedPassage[],
  deviceLabel: string,
  structuredJson?: StructuredAiOutput,
): { content: string; citations: Citation[] } {
  const topPassages = rankedPassages.slice(0, 6);
  const citations = buildCitations(topPassages);

  const body = structuredJson
    ? formatStructuredAiJsonToMarkdown(structuredJson, citations)
    : aiText.replace(/\[(\d+)\](?!\()/g, (full, numStr: string) => {
        const idx = Number(numStr) - 1;
        const cite = citations[idx];
        return cite ? formatInlineCite(cite) : full;
      });

  const normalizedLabel =
    deviceLabel === 'wasm'
      ? 'WASM'
      : deviceLabel === 'webgpu'
        ? 'WebGPU'
        : deviceLabel;

  const licenses = Array.from(
    new Set(citations.map((c) => `${c.sourceName} (${c.license})`)),
  );
  const content = [
    body.trim(),
    '',
    `> **Local In-Browser Synthesis (${normalizedLabel})** · **Open-Data Attribution:** ${licenses.join(' · ')}`,
  ].join('\n');

  return { content, citations };
}
