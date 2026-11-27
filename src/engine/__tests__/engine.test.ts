import { describe, expect, it } from 'vitest';
import { parseArxivAtomXml } from '../arxivParser';
import { rankAndDeduplicatePassages } from '../bm25';
import { buildFollowUpSuggestions } from '../followups';
import {
  buildComparisonTable,
  extractSentencesWithNlp,
  formatStructuredAiJsonToMarkdown,
  StructuredAiOutputSchema,
} from '../structurer';
import {
  exportThreadAsJson,
  exportThreadAsMarkdown,
  formatAnswerAsPlainText,
  renderSafeMarkdown,
} from '../markdown';
import { normalizeQuery } from '../normalizer';
import { classifyAndRoute } from '../router';
import {
  formatAiSynthesizedAnswer,
  synthesizeExtractiveAnswer,
} from '../synthesizer';
import type { ChatMessage, ChatThread, RetrievedPassage } from '../../types/knowledge';

describe('normalizeQuery', () => {
  it('strips conversational filler while keeping core terms', () => {
    const res = normalizeQuery('Can you please tell me about quantum entanglement?');
    expect(res.normalized).toBe('quantum entanglement');
    expect(res.keywords).toEqual(['quantum', 'entanglement']);
    expect(res.isFollowUp).toBe(false);

    const howTo = normalizeQuery('How to handle AbortController timeouts in TypeScript');
    expect(howTo.normalized).toBe('AbortController timeouts in TypeScript');
  });

  it('enriches short referential follow-ups from conversation history', () => {
    const history: ChatMessage[] = [
      {
        id: '1',
        role: 'user',
        content: 'Tell me about Kyoto Japan',
        createdAt: 1000,
      },
    ];
    const res = normalizeQuery('What is its weather?', history);
    expect(res.isFollowUp).toBe(true);
    expect(res.searchQuery).toContain('kyoto');
    expect(res.searchQuery).toContain('weather');
  });
});

describe('classifyAndRoute', () => {
  const allSources = [
    'wikipedia',
    'wikidata',
    'wikivoyage',
    'wikisource',
    'openalex',
    'stackexchange',
    'dictionary',
    'openmeteo',
    'arxiv',
  ] as const;

  it('routes weather queries to openmeteo and wikipedia', () => {
    const decision = classifyAndRoute('What is the weather forecast in Tokyo?', [...allSources], 'auto');
    expect(decision.intent).toBe('weather');
    expect(decision.selectedSources[0]).toBe('openmeteo');
    expect(decision.selectedSources.length).toBeLessThanOrEqual(3);
  });

  it('routes programming questions to stackexchange', () => {
    const decision = classifyAndRoute('How to debug TypeScript async promise error', [...allSources], 'auto');
    expect(decision.intent).toBe('developer');
    expect(decision.selectedSources).toContain('stackexchange');
  });

  it('routes academic queries to openalex and arxiv', () => {
    const decision = classifyAndRoute('Research papers on neural network transformers', [...allSources], 'auto');
    expect(decision.intent).toBe('academic');
    expect(decision.selectedSources).toEqual(['openalex', 'arxiv', 'wikipedia']);
  });

  it('respects Wikipedia-only source toggle even for weather queries', () => {
    const decision = classifyAndRoute('Weather in Paris', ['wikipedia'], 'auto');
    expect(decision.selectedSources).toEqual(['wikipedia']);
  });

  it('returns all enabled sources in all_enabled mode', () => {
    const decision = classifyAndRoute('Define ephemeral', ['dictionary', 'wikipedia', 'wikidata'], 'all_enabled');
    expect(decision.selectedSources).toHaveLength(3);
    expect(decision.selectedSources[0]).toBe('dictionary');

    const allNine = classifyAndRoute('Ada Lovelace', [...allSources], 'all_enabled');
    expect(allNine.selectedSources).toHaveLength(9);

    const singleOnly = classifyAndRoute('Ada Lovelace', ['arxiv'], 'all_enabled');
    expect(singleOnly.selectedSources).toEqual(['arxiv']);
  });
});

describe('rankAndDeduplicatePassages', () => {
  it('ranks exact title matches above derivative articles and removes near-duplicates', () => {
    const passages: RetrievedPassage[] = [
      {
        id: 'day',
        sourceId: 'wikipedia',
        sourceName: 'Wikipedia',
        title: 'Ada Lovelace Day',
        snippet: 'Ada Lovelace Day is an annual event honoring Ada Lovelace and women in STEM.',
        url: 'https://en.wikipedia.org/wiki/Ada_Lovelace_Day',
        license: 'CC BY-SA 4.0',
      },
      {
        id: 'a',
        sourceId: 'wikipedia',
        sourceName: 'Wikipedia',
        title: 'Ada Lovelace',
        snippet: 'Augusta Ada King, Countess of Lovelace was an English mathematician and writer known for work on Babbage Analytical Engine.',
        url: 'https://en.wikipedia.org/wiki/Ada_Lovelace',
        license: 'CC BY-SA 4.0',
      },
      {
        id: 'b',
        sourceId: 'wikidata',
        sourceName: 'Wikidata',
        title: 'Ada Lovelace',
        snippet: 'Augusta Ada King, Countess of Lovelace was an English mathematician and writer known for work on Babbage Analytical Engine.',
        url: 'https://www.wikidata.org/wiki/Q7259',
        license: 'CC0',
      },
      {
        id: 'c',
        sourceId: 'openalex',
        sourceName: 'OpenAlex',
        title: 'Unrelated Gardening Techniques',
        snippet: 'Soil composition and seasonal pruning practices for backyard rose gardens.',
        url: 'https://openalex.org/W123',
        license: 'CC0',
      },
    ];

    const ranked = rankAndDeduplicatePassages('Ada Lovelace', passages);
    expect(ranked).toHaveLength(3);
    expect(ranked[0]?.id).toBe('a');
    expect((ranked[0]?.score ?? 0)).toBeGreaterThan(ranked[1]?.score ?? 0);
  });
});

describe('parseArxivAtomXml', () => {
  it('parses arXiv Atom XML entries cleanly without DOMParser', () => {
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">
      <entry>
        <id>http://arxiv.org/abs/2005.11401v4</id>
        <published>2020-05-22T17:58:00Z</published>
        <title>Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks</title>
        <summary>Large pre-trained language models store factual knowledge &amp; benefit from non-parametric memory.</summary>
        <author><name>Patrick Lewis</name></author>
        <author><name>Ethan Perez</name></author>
        <arxiv:primary_category term="cs.CL" />
      </entry>
    </feed>`;

    const entries = parseArxivAtomXml(sampleXml);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.url).toBe('https://arxiv.org/abs/2005.11401v4');
    expect(entries[0]?.title).toContain('Retrieval-Augmented Generation');
    expect(entries[0]?.snippet).toContain('Patrick Lewis, Ethan Perez');
    expect(entries[0]?.snippet).toContain('& benefit');
    expect(entries[0]?.metadata?.category).toBe('cs.CL');
  });
});

describe('markdown sanitization & export', () => {
  it('strips dangerous script tags and javascript: URIs while preserving safe links', () => {
    const html = renderSafeMarkdown(
      'Safe [link](https://en.wikipedia.org) and [bad](javascript:alert(1)) <script>alert(1)</script>',
    );
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('href="https://en.wikipedia.org"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('formats plain text and thread exports cleanly', () => {
    const thread: ChatThread = {
      id: 't1',
      title: 'Test Thread',
      createdAt: 1000,
      updatedAt: 2000,
      messages: [
        { id: 'u1', role: 'user', content: 'Hello?', createdAt: 1000 },
        {
          id: 'a1',
          role: 'assistant',
          content: '**Answer** [[1]](https://example.com)',
          createdAt: 1500,
          citations: [
            {
              index: 1,
              passageId: 'p1',
              sourceId: 'wikipedia',
              sourceName: 'Wikipedia',
              title: 'Example',
              url: 'https://example.com',
              license: 'CC BY-SA 4.0',
            },
          ],
        },
      ],
    };

    const plain = formatAnswerAsPlainText(thread.messages[1]!);
    expect(plain).toContain('Answer');
    expect(plain).toContain('https://example.com');

    const md = exportThreadAsMarkdown(thread);
    expect(md).toContain('# Test Thread');
    expect(md).toContain('### Sources');

    const json = JSON.parse(exportThreadAsJson(thread)) as { thread: ChatThread };
    expect(json.thread.id).toBe('t1');
  });
});

describe('synthesizer', () => {
  it('builds cited extractive answers and formats AI citations', () => {
    const passages: RetrievedPassage[] = [
      {
        id: 'wiki:1',
        sourceId: 'wikipedia',
        sourceName: 'Wikipedia',
        title: 'TypeScript',
        snippet: 'TypeScript is a strongly typed programming language that builds on JavaScript.',
        url: 'https://en.wikipedia.org/wiki/TypeScript',
        license: 'CC BY-SA 4.0',
      },
    ];

    const extractive = synthesizeExtractiveAnswer('TypeScript', 'developer', passages, []);
    expect(extractive.citations).toHaveLength(1);
    expect(extractive.content).toContain('[[1]]');
    expect(extractive.content).toContain('CC BY-SA 4.0');

    const aiFormatted = formatAiSynthesizedAnswer('TypeScript adds static types [1].', passages, 'wasm');
    expect(aiFormatted.content).toContain('[[1]](https://en.wikipedia.org/wiki/TypeScript');
    expect(aiFormatted.content).toContain('WASM');
  });

  it('produces diagnostic notice when all sources fail or rate limit', () => {
    const res = synthesizeExtractiveAnswer('test', 'general', [], [
      {
        sourceId: 'stackexchange',
        sourceName: 'Stack Exchange',
        status: 'rate_limited',
        latencyMs: 120,
        resultCount: 0,
        retryAfterSeconds: 30,
      },
      {
        sourceId: 'arxiv',
        sourceName: 'arXiv',
        status: 'timeout',
        latencyMs: 5000,
        resultCount: 0,
      },
    ]);

    expect(res.citations).toHaveLength(0);
    expect(res.content).toContain('rate limit');
    expect(res.content).toContain('timed out');
  });

  it('generates contextual follow-up chips from intent and passages', () => {
    const chips = buildFollowUpSuggestions('Tell me about Ada Lovelace', 'general', [
      {
        id: 'w1',
        sourceId: 'wikipedia',
        sourceName: 'Wikipedia',
        title: 'Ada Lovelace',
        snippet: 'Mathematician',
        url: 'https://en.wikipedia.org/wiki/Ada_Lovelace',
        license: 'CC BY-SA 4.0',
      },
      {
        id: 'w2',
        sourceId: 'wikipedia',
        sourceName: 'Wikipedia',
        title: 'Analytical Engine',
        snippet: 'Mechanical computer',
        url: 'https://en.wikipedia.org/wiki/Analytical_Engine',
        license: 'CC BY-SA 4.0',
      },
    ]);
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.length).toBeLessThanOrEqual(3);
    expect(chips.some((c) => c.includes('Analytical Engine'))).toBe(true);
  });

  it('extracts clean NLP sentences, builds academic tables, and validates structured AI JSON', () => {
    const sentences = extractSentencesWithNlp(
      'Dr. Lovelace collaborated with Mr. Babbage in London. She wrote the first algorithm for a machine.',
    );
    expect(sentences).toHaveLength(2);

    const passages: RetrievedPassage[] = [
      {
        id: 'oa:1',
        sourceId: 'openalex',
        sourceName: 'OpenAlex',
        title: 'RAG Survey',
        snippet: 'Retrieval augmented generation improves factual accuracy across benchmarks.',
        url: 'https://openalex.org/W1',
        license: 'CC0',
        metadata: { year: 2024, citations: 150 },
      },
      {
        id: 'cr:1',
        sourceId: 'crossref',
        sourceName: 'Crossref',
        title: 'Grounded LLMs',
        snippet: 'Citation grounding reduces hallucination rates in enterprise QA.',
        url: 'https://doi.org/10.1000/test',
        license: 'CC0',
        metadata: { year: 2025, citations: 42 },
      },
    ];

    const table = buildComparisonTable('academic', passages, [
      {
        index: 1,
        passageId: 'oa:1',
        sourceId: 'openalex',
        sourceName: 'OpenAlex',
        title: 'RAG Survey',
        url: 'https://openalex.org/W1',
        license: 'CC0',
      },
      {
        index: 2,
        passageId: 'cr:1',
        sourceId: 'crossref',
        sourceName: 'Crossref',
        title: 'Grounded LLMs',
        url: 'https://doi.org/10.1000/test',
        license: 'CC0',
      },
    ]);
    expect(table).toContain('| Paper | Year | Citations | Source |');
    expect(table).toContain('RAG Survey');

    const parsed = StructuredAiOutputSchema.parse({
      summary: 'Retrieval-augmented generation grounds responses in verifiable external evidence.',
      key_points: [{ claim: 'Reduces hallucinations cleanly.', citation_indices: [1, 2] }],
    });
    const rendered = formatStructuredAiJsonToMarkdown(parsed, [
      {
        index: 1,
        passageId: 'oa:1',
        sourceId: 'openalex',
        sourceName: 'OpenAlex',
        title: 'RAG Survey',
        url: 'https://openalex.org/W1',
        license: 'CC0',
      },
    ]);
    expect(rendered).toContain('### Summary');
    expect(rendered).toContain('[[1]]');
  });

  it('renders KaTeX math and syntax-highlighted code blocks while keeping currency intact', () => {
    const html = renderSafeMarkdown(
      'Price is $100 and energy is $E = mc^2$.\n\n```ts\nconst x: number = 42;\n```',
    );
    expect(html).toContain('$100');
    expect(html).toContain('katex');
    expect(html).toContain('hljs');
  });
});
