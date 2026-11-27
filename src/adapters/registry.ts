import type { SourceId, SourceMetadata } from '../types/knowledge';

export const SOURCE_CATALOG: Readonly<Record<SourceId, SourceMetadata>> = {
  wikipedia: {
    id: 'wikipedia',
    name: 'Wikipedia',
    shortLabel: 'Wiki',
    description: 'General knowledge, biographies, history, science, and encyclopedic concepts.',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    homepageUrl: 'https://en.wikipedia.org',
    category: 'encyclopedia',
  },
  wikidata: {
    id: 'wikidata',
    name: 'Wikidata',
    shortLabel: 'Data',
    description: 'Structured entity facts including dates, capitals, populations, and identifiers.',
    license: 'CC0 1.0 Public Domain',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    homepageUrl: 'https://www.wikidata.org',
    category: 'reference',
  },
  wikivoyage: {
    id: 'wikivoyage',
    name: 'Wikivoyage',
    shortLabel: 'Travel',
    description: 'Free travel guides, destination highlights, neighborhoods, and local transit.',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    homepageUrl: 'https://en.wikivoyage.org',
    category: 'encyclopedia',
  },
  wikisource: {
    id: 'wikisource',
    name: 'Wikisource',
    shortLabel: 'Texts',
    description: 'Public-domain primary texts, historical speeches, treaties, and literature.',
    license: 'CC BY-SA / Public Domain',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    homepageUrl: 'https://en.wikisource.org',
    category: 'reference',
  },
  openalex: {
    id: 'openalex',
    name: 'OpenAlex',
    shortLabel: 'Papers',
    description: 'Scholarly papers, authors, citations, venues, and open-access research abstracts.',
    license: 'CC0 1.0 Public Domain',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    homepageUrl: 'https://openalex.org',
    category: 'academic',
  },
  stackexchange: {
    id: 'stackexchange',
    name: 'Stack Exchange',
    shortLabel: 'Stack',
    description: 'Programming, debugging, software engineering, and technical community Q&A.',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    homepageUrl: 'https://stackoverflow.com',
    category: 'developer',
  },
  dictionary: {
    id: 'dictionary',
    name: 'Free Dictionary',
    shortLabel: 'Dict',
    description: 'English word definitions, phonetics, parts of speech, synonyms, and examples.',
    license: 'CC BY-SA 3.0 / Wiktionary',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
    homepageUrl: 'https://dictionaryapi.dev',
    category: 'reference',
  },
  openmeteo: {
    id: 'openmeteo',
    name: 'Open-Meteo',
    shortLabel: 'Weather',
    description: 'Live global weather conditions, temperature, humidity, wind, and 3-day forecasts.',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    homepageUrl: 'https://open-meteo.com',
    category: 'live_data',
  },
  arxiv: {
    id: 'arxiv',
    name: 'arXiv',
    shortLabel: 'arXiv',
    description: 'Physics, computer science, math, and quantitative research preprints.',
    license: 'arXiv Non-Exclusive License',
    licenseUrl: 'https://info.arxiv.org/help/license/index.html',
    homepageUrl: 'https://arxiv.org',
    category: 'academic',
  },
};

export const SOURCE_PRESETS: ReadonlyArray<{
  readonly id: string;
  readonly label: string;
  readonly sources: readonly SourceId[];
}> = [
  {
    id: 'all',
    label: 'All Sources',
    sources: Object.keys(SOURCE_CATALOG) as SourceId[],
  },
  {
    id: 'wikipedia_only',
    label: 'Wikipedia Only',
    sources: ['wikipedia'],
  },
  {
    id: 'academic',
    label: 'Academic',
    sources: ['openalex', 'arxiv', 'wikipedia'],
  },
  {
    id: 'developer',
    label: 'Developer',
    sources: ['stackexchange', 'wikipedia', 'dictionary'],
  },
  {
    id: 'travel_weather',
    label: 'Travel & Weather',
    sources: ['wikivoyage', 'openmeteo', 'wikipedia'],
  },
];
