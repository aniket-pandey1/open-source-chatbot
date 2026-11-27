import type { SourceId } from '../types/knowledge';
import { arxivAdapter } from './arxiv';
import { dictionaryAdapter } from './dictionary';
import { openalexAdapter } from './openalex';
import { openmeteoAdapter } from './openmeteo';
import { stackexchangeAdapter } from './stackexchange';
import type { KnowledgeAdapter } from './types';
import { wikidataAdapter } from './wikidata';
import { wikipediaAdapter } from './wikipedia';
import { wikisourceAdapter } from './wikisource';
import { wikivoyageAdapter } from './wikivoyage';

export const ADAPTERS: Readonly<Record<SourceId, KnowledgeAdapter>> = {
  wikipedia: wikipediaAdapter,
  wikidata: wikidataAdapter,
  wikivoyage: wikivoyageAdapter,
  wikisource: wikisourceAdapter,
  openalex: openalexAdapter,
  stackexchange: stackexchangeAdapter,
  dictionary: dictionaryAdapter,
  openmeteo: openmeteoAdapter,
  arxiv: arxivAdapter,
};
