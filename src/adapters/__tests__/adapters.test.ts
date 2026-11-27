import { afterEach, describe, expect, it, vi } from 'vitest';
import { arxivAdapter, clearArxivMemoryCache } from '../arxiv';
import { crossrefAdapter } from '../crossref';
import { dictionaryAdapter } from '../dictionary';
import { gutendexAdapter } from '../gutendex';
import { hackernewsAdapter } from '../hackernews';
import { RateLimitError } from '../http';
import { openalexAdapter, reconstructOpenAlexAbstract } from '../openalex';
import { openlibraryAdapter } from '../openlibrary';
import { openmeteoAdapter } from '../openmeteo';
import { spaceflightAdapter } from '../spaceflight';
import { buildStackExchangeQuery, stackexchangeAdapter } from '../stackexchange';
import { wikipediaAdapter } from '../wikipedia';
import { worldbankAdapter } from '../worldbank';
import { parseArxivAtomXml } from '../../engine/arxivParser';
import { executeChatTurn } from '../../engine/pipeline';
import { DEFAULT_SETTINGS, clearAllCache } from '../../storage/db';
import type { AdapterContext } from '../types';

const baseContext: AdapterContext = {
  timeoutMs: 3000,
  parseArxivXml: async (xml) => parseArxivAtomXml(xml),
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Knowledge Adapters', () => {
  it('parses Wikipedia generator search responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          query: {
            pages: {
              '123': {
                pageid: 123,
                title: 'Rust (programming language)',
                extract: 'Rust is a general-purpose systems programming language.',
                fullurl: 'https://en.wikipedia.org/wiki/Rust_(programming_language)',
                index: 1,
              },
            },
          },
        }),
        { status: 200 },
      ),
    );

    const results = await wikipediaAdapter.search('Rust programming', baseContext);
    expect(results).toHaveLength(1);
    expect(results[0]?.title).toBe('Rust (programming language)');
    expect(results[0]?.url).toContain('wikipedia.org');
  });

  it('reconstructs OpenAlex inverted abstracts cleanly', () => {
    const abstract = reconstructOpenAlexAbstract({
      Retrieval: [0],
      augmented: [1],
      generation: [2],
      works: [3],
    });
    expect(abstract).toBe('Retrieval augmented generation works');
  });

  it('parses OpenAlex works and handles missing abstracts', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          results: [
            {
              id: 'https://openalex.org/W42',
              title: 'Attention Is All You Need',
              publication_year: 2017,
              cited_by_count: 90000,
              doi: 'https://doi.org/10.5555/3295222.3295349',
              authorships: [{ author: { display_name: 'Ashish Vaswani' } }],
              abstract_inverted_index: { Transformers: [0], replace: [1], recurrence: [2] },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const results = await openalexAdapter.search('attention transformer', baseContext);
    expect(results).toHaveLength(1);
    expect(results[0]?.snippet).toContain('Ashish Vaswani');
    expect(results[0]?.snippet).toContain('Transformers replace recurrence');
  });

  it('handles Free Dictionary 404 gracefully as empty array', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ title: 'No Definitions Found' }), { status: 404 }),
    );

    const results = await dictionaryAdapter.search('define zzznonexistent', baseContext);
    expect(results).toEqual([]);
  });

  it('geocodes and fetches Open-Meteo current conditions and forecast', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [{ name: 'Tokyo', latitude: 35.6895, longitude: 139.6917, country: 'Japan' }],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            current: {
              temperature_2m: 19.4,
              relative_humidity_2m: 58,
              apparent_temperature: 18.9,
              weather_code: 1,
              wind_speed_10m: 12.2,
            },
            daily: {
              time: ['2026-11-27'],
              temperature_2m_max: [21],
              temperature_2m_min: [12],
              precipitation_probability_max: [10],
            },
          }),
          { status: 200 },
        ),
      );

    const results = await openmeteoAdapter.search('weather in Tokyo', baseContext);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(results).toHaveLength(1);
    expect(results[0]?.title).toContain('Tokyo');
    expect(results[0]?.snippet).toContain('19.4°C');
    expect(results[0]?.snippet).toContain('Mainly clear');
  });

  it('raises RateLimitError on HTTP 429 with Retry-After header', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Too Many Requests', {
        status: 429,
        headers: { 'Retry-After': '45' },
      }),
    );

    await expect(stackexchangeAdapter.search('react hooks', baseContext)).rejects.toBeInstanceOf(
      RateLimitError,
    );
  });

  it('builds focused Stack Exchange keywords from natural-language questions', () => {
    expect(buildStackExchangeQuery('How to handle AbortController timeouts in TypeScript')).toBe(
      'abortcontroller timeout typescript',
    );
  });

  it('loads and filters pre-indexed arXiv Atom XML snapshot', async () => {
    clearArxivMemoryCache();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        `<?xml version="1.0" encoding="UTF-8"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry>
            <id>https://arxiv.org/abs/2005.11401</id>
            <published>2020-05-22T00:00:00Z</published>
            <title>Retrieval-Augmented Generation for Knowledge-Intensive NLP</title>
            <summary>Combining parametric and non-parametric memory for NLP.</summary>
            <author><name>Patrick Lewis</name></author>
          </entry>
          <entry>
            <id>https://arxiv.org/abs/2401.00001</id>
            <published>2024-01-01T00:00:00Z</published>
            <title>Superconducting Qubit Calibration</title>
            <summary>Cryogenic microwave control techniques.</summary>
            <author><name>Jane Doe</name></author>
          </entry>
        </feed>`,
        { status: 200 },
      ),
    );

    const results = await arxivAdapter.search('retrieval augmented generation', baseContext);
    expect(results).toHaveLength(1);
    expect(results[0]?.title).toContain('Retrieval-Augmented Generation');
  });

  it('parses Crossref, Open Library, Gutendex, Hacker News, Spaceflight, and World Bank responses', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: {
            items: [
              {
                DOI: '10.1000/rag',
                title: ['Grounded Synthesis'],
                author: [{ given: 'Ada', family: 'Lovelace' }],
                'is-referenced-by-count': 25,
                'published-print': { 'date-parts': [[2024]] },
              },
            ],
          },
        }),
        { status: 200 },
      ),
    );
    const cr = await crossrefAdapter.search('grounded synthesis', baseContext);
    expect(cr[0]?.url).toContain('doi.org');
    expect(cr[0]?.metadata?.citations).toBe(25);

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          docs: [
            {
              key: '/works/OL123W',
              title: 'The Innovators',
              author_name: ['Walter Isaacson'],
              first_publish_year: 2014,
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const ol = await openlibraryAdapter.search('The Innovators', baseContext);
    expect(ol[0]?.url).toBe('https://openlibrary.org/works/OL123W');

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          results: [
            {
              id: 84,
              title: 'Frankenstein',
              authors: [{ name: 'Mary Shelley' }],
              download_count: 50000,
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const gd = await gutendexAdapter.search('Frankenstein', baseContext);
    expect(gd[0]?.title).toBe('Frankenstein');

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          hits: [
            {
              objectID: '12345',
              title: 'Show HN: Browser RAG',
              url: 'https://example.com/rag',
              points: 180,
              num_comments: 42,
              author: 'devuser',
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const hn = await hackernewsAdapter.search('Browser RAG', baseContext);
    expect(hn[0]?.metadata?.points).toBe(180);

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          results: [
            {
              id: 99,
              title: 'Artemis Mission Update',
              url: 'https://example.com/artemis',
              news_site: 'SpaceNews',
              summary: 'NASA prepares lunar flight test.',
              published_at: '2026-11-01T12:00:00Z',
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const sf = await spaceflightAdapter.search('Artemis', baseContext);
    expect(sf[0]?.title).toBe('Artemis Mission Update');

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          { page: 1 },
          [
            {
              indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
              country: { id: 'IN', value: 'India' },
              date: '2024',
              value: 3910000000000,
            },
          ],
        ]),
        { status: 200 },
      ),
    );
    const wb = await worldbankAdapter.search('India GDP', baseContext);
    expect(wb[0]?.snippet).toContain('$3.91T');

    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            { page: 1 },
            [
              {
                indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' },
                country: { id: 'IN', value: 'India' },
                date: '2024',
                value: 3910000000000,
              },
            ],
          ]),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            { page: 1 },
            [
              {
                indicator: { id: 'SP.POP.TOTL', value: 'Population, total' },
                country: { id: 'IN', value: 'India' },
                date: '2024',
                value: 1440000000,
              },
            ],
          ]),
          { status: 200 },
        ),
      );
    const wbMulti = await worldbankAdapter.search(
      'What is the GDP and population of India?',
      baseContext,
    );
    expect(wbMulti).toHaveLength(2);
    expect(wbMulti[0]?.snippet).toContain('$3.91T');
    expect(wbMulti[1]?.snippet).toContain('1.440B');
  });
});

describe('executeChatTurn pipeline', () => {
  it('fans out concurrently, caches responses, and falls back when one source errors', async () => {
    await clearAllCache();

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('api.stackexchange.com')) {
        return new Response('Too Many Requests', { status: 429, headers: { 'Retry-After': '20' } });
      }
      if (url.includes('en.wikipedia.org')) {
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '99': {
                  pageid: 99,
                  title: 'Vitest',
                  extract: 'Vitest is a blazing fast unit test framework powered by Vite.',
                  fullurl: 'https://en.wikipedia.org/wiki/Vitest',
                },
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });

    const firstTurn = await executeChatTurn(
      'How to configure Vitest in TypeScript?',
      [],
      DEFAULT_SETTINGS,
    );

    expect(firstTurn.assistantMessage.modeUsed).toBe('extractive');
    expect(firstTurn.assistantMessage.content).toContain('Vitest');
    expect(
      firstTurn.assistantMessage.sourceStatuses?.find((s) => s.sourceId === 'stackexchange')?.status,
    ).toBe('rate_limited');
    expect(
      firstTurn.assistantMessage.sourceStatuses?.find((s) => s.sourceId === 'wikipedia')?.status,
    ).toBe('success');

    const callCountAfterFirst = fetchMock.mock.calls.length;
    const secondTurn = await executeChatTurn(
      'How to configure Vitest in TypeScript?',
      [],
      DEFAULT_SETTINGS,
    );

    expect(
      secondTurn.assistantMessage.sourceStatuses?.find((s) => s.sourceId === 'wikipedia')?.status,
    ).toBe('cached');
    // Wikipedia was served from cache without hitting fetch again
    expect(fetchMock.mock.calls.length).toBeLessThan(callCountAfterFirst * 2);
  });
});
