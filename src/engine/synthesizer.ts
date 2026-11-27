import type {
  Citation,
  IntentType,
  RetrievedPassage,
  SourceFetchStatus,
} from '../types/knowledge';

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
 * Tier 1: Fast Extractive Synthesis.
 * Produces a structured, multi-source cited Markdown summary instantaneously.
 */
export function synthesizeExtractiveAnswer(
  query: string,
  intent: IntentType,
  rankedPassages: readonly RetrievedPassage[],
  statuses: readonly SourceFetchStatus[],
): { content: string; citations: Citation[] } {
  const topPassages = rankedPassages.slice(0, 6);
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
        'Try rephrasing with clearer keywords, switching to **All Sources** in Source Controls, or increasing the per-source timeout.',
      ].join('\n'),
    };
  }

  const lead = topPassages[0]!;
  const leadCite = citations[0]!;
  const lines: string[] = [];

  if (intent === 'weather' && lead.sourceId === 'openmeteo') {
    lines.push(`### ${lead.title}`);
    lines.push(`${lead.snippet} ${formatInlineCite(leadCite)}`);
  } else if (intent === 'definition' && lead.sourceId === 'dictionary') {
    lines.push(`### Definition: ${lead.title}`);
    lines.push(`${lead.snippet} ${formatInlineCite(leadCite)}`);
  } else {
    lines.push(
      `**${lead.title}** — ${lead.snippet} ${formatInlineCite(leadCite)}`,
    );
  }

  const supporting = topPassages.slice(1, 5);
  if (supporting.length > 0) {
    lines.push('', '### Additional Cited Evidence');
    supporting.forEach((passage, idx) => {
      const citation = citations[idx + 1]!;
      lines.push(
        `- **${passage.sourceName} · [${passage.title}](${passage.url})**: ${passage.snippet} ${formatInlineCite(citation)}`,
      );
    });
  }

  const licenses = Array.from(new Set(citations.map((c) => `${c.sourceName} (${c.license})`)));
  lines.push('', `> **Open-Data Attribution:** ${licenses.join(' · ')}`);

  return {
    content: lines.join('\n'),
    citations,
  };
}

/**
 * Wraps Tier 2 In-Browser AI generated prose with guaranteed clickable citations
 * and open-data attribution.
 */
export function formatAiSynthesizedAnswer(
  aiText: string,
  rankedPassages: readonly RetrievedPassage[],
  device: 'webgpu' | 'wasm',
): { content: string; citations: Citation[] } {
  const topPassages = rankedPassages.slice(0, 5);
  const citations = buildCitations(topPassages);

  // Convert bare [1] markers into clickable Markdown links when not already linked
  const linkedBody = aiText.replace(/\[(\d+)\](?!\()/g, (full, numStr: string) => {
    const idx = Number(numStr) - 1;
    const cite = citations[idx];
    return cite ? formatInlineCite(cite) : full;
  });

  const licenses = Array.from(new Set(citations.map((c) => `${c.sourceName} (${c.license})`)));
  const content = [
    linkedBody.trim(),
    '',
    `> **Local In-Browser Synthesis (${device.toUpperCase()})** · **Open-Data Attribution:** ${licenses.join(' · ')}`,
  ].join('\n');

  return { content, citations };
}
