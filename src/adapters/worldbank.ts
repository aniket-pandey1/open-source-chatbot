import { fetchJson } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

interface WorldBankIndicatorRow {
  readonly indicator?: { readonly id?: string; readonly value?: string };
  readonly country?: { readonly id?: string; readonly value?: string };
  readonly countryiso3code?: string;
  readonly date?: string;
  readonly value?: number | null;
}

interface WorldBankCountryEntry {
  readonly id: string;
  readonly iso2Code: string;
  readonly name: string;
}

interface IndicatorConfig {
  readonly id: string;
  readonly label: string;
  readonly format: 'currency' | 'count' | 'percent' | 'years';
  readonly keywords: readonly RegExp[];
}

const INDICATORS: readonly IndicatorConfig[] = [
  {
    id: 'NY.GDP.PCAP.CD',
    label: 'GDP per capita (current US$)',
    format: 'currency',
    keywords: [/\bgdp\s+per\s+capita\b/i, /\bper\s+capita\s+income\b/i],
  },
  {
    id: 'NY.GDP.MKTP.CD',
    label: 'GDP (current US$)',
    format: 'currency',
    keywords: [/\bgdp\b/i, /\beconomy\b/i, /\bgross\s+domestic\b/i],
  },
  {
    id: 'SP.POP.TOTL',
    label: 'Population, total',
    format: 'count',
    keywords: [/\bpopulation\b/i, /\bpeople\b/i, /\binhabitants\b/i],
  },
  {
    id: 'FP.CPI.TOTL.ZG',
    label: 'Inflation, consumer prices (annual %)',
    format: 'percent',
    keywords: [/\binflation\b/i, /\bcpi\b/i],
  },
  {
    id: 'SL.UEM.TOTL.ZS',
    label: 'Unemployment (% of total labor force)',
    format: 'percent',
    keywords: [/\bunemployment\b/i, /\bjobless\b/i],
  },
  {
    id: 'SP.DYN.LE00.IN',
    label: 'Life expectancy at birth (years)',
    format: 'years',
    keywords: [/\blife\s+expectancy\b/i],
  },
  {
    id: 'EG.FEC.RNEW.ZS',
    label: 'Renewable energy consumption (% of total)',
    format: 'percent',
    keywords: [/\brenewable\b/i, /\bclean\s+energy\b/i],
  },
  {
    id: 'SE.ADT.LITR.ZS',
    label: 'Literacy rate, adult total (%)',
    format: 'percent',
    keywords: [/\bliteracy\b/i],
  },
];

const COMMON_COUNTRY_CODES: Readonly<Record<string, string>> = {
  world: 'WLD',
  global: 'WLD',
  usa: 'USA',
  'united states': 'USA',
  us: 'USA',
  america: 'USA',
  india: 'IND',
  china: 'CHN',
  japan: 'JPN',
  germany: 'DEU',
  uk: 'GBR',
  'united kingdom': 'GBR',
  britain: 'GBR',
  england: 'GBR',
  france: 'FRA',
  italy: 'ITA',
  canada: 'CAN',
  brazil: 'BRA',
  australia: 'AUS',
  russia: 'RUS',
  'south korea': 'KOR',
  korea: 'KOR',
  spain: 'ESP',
  mexico: 'MEX',
  indonesia: 'IDN',
  netherlands: 'NLD',
  saudi: 'SAU',
  'saudi arabia': 'SAU',
  turkey: 'TUR',
  switzerland: 'CHE',
  poland: 'POL',
  sweden: 'SWE',
  norway: 'NOR',
  singapore: 'SGP',
  vietnam: 'VNM',
  thailand: 'THA',
  nigeria: 'NGA',
  egypt: 'EGY',
  'south africa': 'ZAF',
  argentina: 'ARG',
  pakistan: 'PAK',
  bangladesh: 'BGD',
  philippines: 'PHL',
  europe: 'ECS',
  'european union': 'EUU',
  eu: 'EUU',
};

let cachedCountryList: readonly WorldBankCountryEntry[] | null = null;

function formatMetricValue(val: number, kind: IndicatorConfig['format']): string {
  if (kind === 'currency') {
    if (Math.abs(val) >= 1e12) return `$${(val / 1e12).toFixed(2)}T`;
    if (Math.abs(val) >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
    if (Math.abs(val) >= 1e6) return `$${(val / 1e6).toFixed(2)}M`;
    return `$${val.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  }
  if (kind === 'count') {
    if (Math.abs(val) >= 1e9) return `${(val / 1e9).toFixed(3)}B`;
    if (Math.abs(val) >= 1e6) return `${(val / 1e6).toFixed(2)}M`;
    return val.toLocaleString('en-US', { maximumFractionDigits: 0 });
  }
  if (kind === 'percent') {
    return `${val.toFixed(2)}%`;
  }
  return `${val.toFixed(1)} years`;
}

export function detectWorldBankIndicators(query: string): IndicatorConfig[] {
  const matched: IndicatorConfig[] = [];
  for (const ind of INDICATORS) {
    if (ind.keywords.some((rx) => rx.test(query))) {
      // Avoid matching both GDP per capita and generic GDP unless only generic GDP matched
      if (
        ind.id === 'NY.GDP.MKTP.CD' &&
        matched.some((m) => m.id === 'NY.GDP.PCAP.CD')
      ) {
        continue;
      }
      matched.push(ind);
      if (matched.length >= 3) break;
    }
  }
  return matched.length > 0 ? matched : [INDICATORS[1]!];
}

async function resolveCountryCode(
  query: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<string | null> {
  const lower = query.toLowerCase();
  const sortedNames = Object.keys(COMMON_COUNTRY_CODES).sort(
    (a, b) => b.length - a.length,
  );
  for (const name of sortedNames) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      return COMMON_COUNTRY_CODES[name] ?? null;
    }
  }

  if (!cachedCountryList) {
    const raw = await fetchJson<readonly [unknown, readonly WorldBankCountryEntry[]]>(
      'https://api.worldbank.org/v2/country?format=json&per_page=300',
      { timeoutMs, signal },
    ).catch(() => null);
    cachedCountryList = raw?.[1] ?? [];
  }

  for (const entry of cachedCountryList) {
    if (entry.name && lower.includes(entry.name.toLowerCase())) {
      return entry.id;
    }
  }

  // If the query asks an economic indicator globally without naming a country, return World
  if (INDICATORS.some((ind) => ind.keywords.some((rx) => rx.test(query)))) {
    return 'WLD';
  }
  return null;
}

export const worldbankAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.worldbank,
  async search(query, context) {
    const countryCode = await resolveCountryCode(
      query,
      context.timeoutMs,
      context.signal,
    );
    if (!countryCode) return [];

    const indicators = detectWorldBankIndicators(query);
    const indicatorResults = await Promise.all(
      indicators.map(async (indicator) => {
        const data = await fetchJson<readonly [unknown, readonly WorldBankIndicatorRow[]]>(
          `https://api.worldbank.org/v2/country/${encodeURIComponent(countryCode)}/indicator/${indicator.id}?format=json&per_page=8`,
          { timeoutMs: context.timeoutMs, signal: context.signal },
        ).catch(() => null);

        const rows = (data?.[1] ?? []).filter(
          (r): r is WorldBankIndicatorRow & { value: number; date: string } =>
            typeof r.value === 'number' && Boolean(r.date),
        );
        if (rows.length === 0) return null;

        const latest = rows[0]!;
        const countryName = latest.country?.value ?? countryCode;
        const indicatorName = latest.indicator?.value ?? indicator.label;
        const formattedLatest = formatMetricValue(latest.value, indicator.format);

        const trend = rows
          .slice(0, 4)
          .map((r) => `${r.date}: ${formatMetricValue(r.value, indicator.format)}`)
          .join(' | ');

        const snippet = `${countryName} — ${indicatorName}: ${formattedLatest} (${latest.date}). Recent annual series: ${trend}.`;

        return {
          id: `worldbank:${countryCode}:${indicator.id}`,
          sourceId: 'worldbank' as const,
          sourceName: SOURCE_CATALOG.worldbank.name,
          title: `${countryName} — ${indicatorName}`,
          snippet,
          url: `https://data.worldbank.org/indicator/${indicator.id}?locations=${countryCode}`,
          license: SOURCE_CATALOG.worldbank.license,
          publishedAt: latest.date,
          metadata: {
            country: countryName,
            indicator: indicatorName,
            value: formattedLatest,
            year: latest.date,
          },
        };
      }),
    );

    return indicatorResults.filter(
      (item): item is NonNullable<typeof item> => item !== null,
    );
  },
};
