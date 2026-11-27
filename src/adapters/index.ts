import type { SourceId } from '../types/knowledge';
import { arxivAdapter } from './arxiv';
import { crossrefAdapter } from './crossref';
import { dictionaryAdapter } from './dictionary';
import { gutendexAdapter } from './gutendex';
import { hackernewsAdapter } from './hackernews';
import { openalexAdapter } from './openalex';
import { openlibraryAdapter } from './openlibrary';
import { openmeteoAdapter } from './openmeteo';
import { spaceflightAdapter } from './spaceflight';
import { stackexchangeAdapter } from './stackexchange';
import type { KnowledgeAdapter } from './types';
import { wikidataAdapter } from './wikidata';
import {
  wikibooksAdapter,
  wikinewsAdapter,
  wikiquoteAdapter,
  wiktionaryAdapter,
} from './wikimediaSisters';
import { wikipediaAdapter } from './wikipedia';
import { wikisourceAdapter } from './wikisource';
import { wikivoyageAdapter } from './wikivoyage';
import { worldbankAdapter } from './worldbank';

export const ADAPTERS: Readonly<Record<SourceId, KnowledgeAdapter>> = {
  wikipedia: wikipediaAdapter,
  wikidata: wikidataAdapter,
  wikivoyage: wikivoyageAdapter,
  wikisource: wikisourceAdapter,
  wiktionary: wiktionaryAdapter,
  wikiquote: wikiquoteAdapter,
  wikibooks: wikibooksAdapter,
  wikinews: wikinewsAdapter,
  openalex: openalexAdapter,
  crossref: crossrefAdapter,
  arxiv: arxivAdapter,
  openlibrary: openlibraryAdapter,
  gutendex: gutendexAdapter,
  stackexchange: stackexchangeAdapter,
  hackernews: hackernewsAdapter,
  dictionary: dictionaryAdapter,
  openmeteo: openmeteoAdapter,
  worldbank: worldbankAdapter,
  spaceflight: spaceflightAdapter,
};
