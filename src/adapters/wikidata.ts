import type { RetrievedPassage } from '../types/knowledge';
import { fetchJson } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

interface WikidataSearchResponse {
  readonly search?: ReadonlyArray<{
    readonly id: string;
    readonly label?: string;
    readonly description?: string;
    readonly concepturi?: string;
  }>;
}

interface WikidataSnakValue {
  readonly type: string;
  readonly value: unknown;
}

interface WikidataClaim {
  readonly mainsnak?: {
    readonly datavalue?: WikidataSnakValue;
  };
}

interface WikidataEntity {
  readonly id: string;
  readonly labels?: Readonly<Record<string, { readonly value: string }>>;
  readonly descriptions?: Readonly<Record<string, { readonly value: string }>>;
  readonly claims?: Readonly<Record<string, readonly WikidataClaim[]>>;
  readonly sitelinks?: Readonly<Record<string, { readonly url?: string; readonly title?: string }>>;
}

interface WikidataEntitiesResponse {
  readonly entities?: Readonly<Record<string, WikidataEntity>>;
}

const TRACKED_PROPERTIES: ReadonlyArray<{ readonly pid: string; readonly label: string }> = [
  { pid: 'P31', label: 'Instance of' },
  { pid: 'P17', label: 'Country' },
  { pid: 'P36', label: 'Capital' },
  { pid: 'P571', label: 'Inception' },
  { pid: 'P569', label: 'Date of birth' },
  { pid: 'P570', label: 'Date of death' },
  { pid: 'P1082', label: 'Population' },
  { pid: 'P856', label: 'Official website' },
];

function formatWikibaseTime(rawTime: string): string {
  const match = /^[+-]?(\d{4})-(\d{2})-(\d{2})/.exec(rawTime);
  if (!match) return rawTime;
  const [, year, month, day] = match;
  if (month === '00' || day === '00') return year ?? rawTime;
  return `${year}-${month}-${day}`;
}

function collectReferencedQids(entities: readonly WikidataEntity[]): string[] {
  const qids = new Set<string>();
  for (const entity of entities) {
    for (const { pid } of TRACKED_PROPERTIES) {
      const claims = entity.claims?.[pid];
      const dv = claims?.[0]?.mainsnak?.datavalue;
      if (dv?.type === 'wikibase-entityid' && typeof dv.value === 'object' && dv.value !== null) {
        const id = (dv.value as { id?: string }).id;
        if (id) qids.add(id);
      }
    }
  }
  return Array.from(qids).slice(0, 20);
}

function formatDatavalue(
  dv: WikidataSnakValue | undefined,
  labelLookup: ReadonlyMap<string, string>,
): string | null {
  if (!dv) return null;
  if (dv.type === 'string' && typeof dv.value === 'string') {
    return dv.value;
  }
  if (dv.type === 'time' && typeof dv.value === 'object' && dv.value !== null) {
    const timeVal = (dv.value as { time?: string }).time;
    return timeVal ? formatWikibaseTime(timeVal) : null;
  }
  if (dv.type === 'quantity' && typeof dv.value === 'object' && dv.value !== null) {
    const amount = Number((dv.value as { amount?: string }).amount);
    if (Number.isFinite(amount)) {
      return new Intl.NumberFormat('en-US').format(amount);
    }
  }
  if (dv.type === 'wikibase-entityid' && typeof dv.value === 'object' && dv.value !== null) {
    const id = (dv.value as { id?: string }).id;
    if (!id) return null;
    return labelLookup.get(id) ?? id;
  }
  return null;
}

export const wikidataAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.wikidata,
  async search(query, context) {
    const searchParams = new URLSearchParams({
      action: 'wbsearchentities',
      search: query,
      language: 'en',
      limit: '3',
      format: 'json',
      origin: '*',
    });

    const searchData = await fetchJson<WikidataSearchResponse>(
      `https://www.wikidata.org/w/api.php?${searchParams.toString()}`,
      { timeoutMs: context.timeoutMs, signal: context.signal },
    );

    const hits = searchData?.search ?? [];
    if (hits.length === 0) return [];

    const ids = hits.map((h) => h.id).join('|');
    const entityParams = new URLSearchParams({
      action: 'wbgetentities',
      ids,
      languages: 'en',
      props: 'labels|descriptions|claims|sitelinks',
      format: 'json',
      origin: '*',
    });

    const entityData = await fetchJson<WikidataEntitiesResponse>(
      `https://www.wikidata.org/w/api.php?${entityParams.toString()}`,
      { timeoutMs: context.timeoutMs, signal: context.signal },
    );

    const entities = hits
      .map((h) => entityData?.entities?.[h.id])
      .filter((e): e is WikidataEntity => Boolean(e));

    const labelLookup = new Map<string, string>();
    const refQids = collectReferencedQids(entities);
    if (refQids.length > 0) {
      const refParams = new URLSearchParams({
        action: 'wbgetentities',
        ids: refQids.join('|'),
        languages: 'en',
        props: 'labels',
        format: 'json',
        origin: '*',
      });
      const refData = await fetchJson<WikidataEntitiesResponse>(
        `https://www.wikidata.org/w/api.php?${refParams.toString()}`,
        { timeoutMs: context.timeoutMs, signal: context.signal },
      ).catch(() => null);

      for (const [qid, refEntity] of Object.entries(refData?.entities ?? {})) {
        const label = refEntity.labels?.en?.value;
        if (label) labelLookup.set(qid, label);
      }
    }

    const passages: RetrievedPassage[] = [];
    for (const entity of entities) {
      const title = entity.labels?.en?.value ?? entity.id;
      const description = entity.descriptions?.en?.value ?? '';
      const facts: string[] = [];

      for (const prop of TRACKED_PROPERTIES) {
        const val = formatDatavalue(entity.claims?.[prop.pid]?.[0]?.mainsnak?.datavalue, labelLookup);
        if (val) {
          facts.push(`${prop.label}: ${val}`);
        }
      }

      const snippetParts = [
        description ? `${description}.` : '',
        facts.length > 0 ? facts.join(' | ') : '',
      ].filter(Boolean);

      if (snippetParts.length === 0) continue;

      const enwikiUrl = entity.sitelinks?.enwiki?.url;
      const url = enwikiUrl ?? `https://www.wikidata.org/wiki/${entity.id}`;

      passages.push({
        id: `wikidata:${entity.id}`,
        sourceId: 'wikidata',
        sourceName: SOURCE_CATALOG.wikidata.name,
        title: `${title} (${entity.id})`,
        snippet: snippetParts.join(' '),
        url,
        license: SOURCE_CATALOG.wikidata.license,
        metadata: {
          qid: entity.id,
        },
      });
    }

    return passages;
  },
};
